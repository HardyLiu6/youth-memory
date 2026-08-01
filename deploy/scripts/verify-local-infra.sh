#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: verify-local-infra.sh [--env-file <path>] [--compose-file <path>]

Verifies the local PostgreSQL and MinIO services against the configured
environment without printing secret values.

Optional environment:
  MINIO_VERIFY_ENDPOINT  MinIO URL reachable from the host. Defaults to
                         http://127.0.0.1:<ACCEPTANCE_MINIO_PORT>, or 9000.
  VERIFY_HEALTH_TIMEOUT_SECONDS
                         Seconds to wait for container health. Defaults to 60.
EOF
}

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
env_file="${project_root}/.env"
compose_file="${project_root}/docker-compose.yml"
compose_file_overridden=false

while (($# > 0)); do
  case "$1" in
    --env-file)
      if (($# < 2)); then
        printf '%s\n' 'Missing path after --env-file.' >&2
        exit 2
      fi
      env_file="$2"
      shift 2
      ;;
    --compose-file|-f)
      if (($# < 2)); then
        printf '%s\n' 'Missing path after --compose-file.' >&2
        exit 2
      fi
      if [[ "${compose_file_overridden}" == true ]]; then
        printf '%s\n' 'Only one Compose file may be supplied.' >&2
        exit 2
      fi
      compose_file="$2"
      compose_file_overridden=true
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      printf 'Unknown argument: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ "${compose_file}" != /* ]]; then
  compose_file="${project_root}/${compose_file}"
fi

if [[ ! -f "${env_file}" ]]; then
  printf 'Environment file does not exist: %s\n' "${env_file}" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
. "${env_file}"
set +a

: "${POSTGRES_DB:?POSTGRES_DB is required}"
: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
: "${MINIO_ACCESS_KEY:?MINIO_ACCESS_KEY is required}"
: "${MINIO_SECRET_KEY:?MINIO_SECRET_KEY is required}"

compose_args=("-f" "${project_root}/docker-compose.yml")
if [[ "${compose_file_overridden}" == true ]]; then
  compose_args=("-f" "${compose_file}")
fi

compose() {
  docker compose --project-directory "${project_root}" --env-file "${env_file}" "${compose_args[@]}" "$@"
}

fail() {
  printf 'ERROR: %s\n' "$1" >&2
  exit 1
}

require_healthy_service() {
  local service_name="$1"
  local container_id
  local health_status
  local started_at
  local timeout_seconds

  container_id="$(compose ps -q "${service_name}")"
  if [[ -z "${container_id}" ]]; then
    fail "${service_name} container is not running."
  fi

  started_at="$(date +%s)"
  timeout_seconds="${VERIFY_HEALTH_TIMEOUT_SECONDS:-60}"
  while true; do
    health_status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${container_id}")"
    if [[ "${health_status}" == "healthy" ]]; then
      break
    fi

    if (( $(date +%s) - started_at >= timeout_seconds )); then
      fail "${service_name} is ${health_status}, expected healthy."
    fi

    sleep 2
  done

  printf 'OK: %s container is healthy.\n' "${service_name}"
}

require_healthy_service postgres
require_healthy_service minio

compose exec -T \
  -e PGPASSWORD="${POSTGRES_PASSWORD}" \
  postgres \
  psql -h 127.0.0.1 \
  --username "${POSTGRES_USER}" \
  --dbname "${POSTGRES_DB}" \
  --set=ON_ERROR_STOP=1 \
  --tuples-only \
  --no-align \
  --command 'select 1' >/dev/null
printf '%s\n' 'OK: PostgreSQL accepts the configured credentials.'

compose exec -T \
  -e EXPECTED_MINIO_ACCESS="${MINIO_ACCESS_KEY}" \
  -e EXPECTED_MINIO_SECRET="${MINIO_SECRET_KEY}" \
  minio \
  sh -c '[ "${MINIO_ROOT_USER}" = "${EXPECTED_MINIO_ACCESS}" ] && [ "${MINIO_ROOT_PASSWORD}" = "${EXPECTED_MINIO_SECRET}" ]' >/dev/null

MINIO_VERIFY_ENDPOINT="${MINIO_VERIFY_ENDPOINT:-http://127.0.0.1:${ACCEPTANCE_MINIO_PORT:-9000}}"
export MINIO_VERIFY_ENDPOINT

python - <<'PY' >/dev/null
import datetime
import hashlib
import hmac
import os
import sys
import urllib.error
import urllib.parse
import urllib.request


def sign(key: bytes, message: str) -> bytes:
    return hmac.new(key, message.encode("utf-8"), hashlib.sha256).digest()


endpoint = os.environ["MINIO_VERIFY_ENDPOINT"].rstrip("/") + "/"
access_key = os.environ["MINIO_ACCESS_KEY"]
secret_key = os.environ["MINIO_SECRET_KEY"]
parsed = urllib.parse.urlparse(endpoint)

if parsed.scheme not in {"http", "https"} or not parsed.netloc:
    print("MinIO verification endpoint must be an absolute HTTP(S) URL.", file=sys.stderr)
    sys.exit(1)

method = "GET"
region = "us-east-1"
service = "s3"
host = parsed.netloc
canonical_uri = urllib.parse.quote(parsed.path or "/", safe="/")
payload_hash = hashlib.sha256(b"").hexdigest()
amz_date = datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
date_stamp = amz_date[:8]
canonical_headers = (
    f"host:{host}\n"
    f"x-amz-content-sha256:{payload_hash}\n"
    f"x-amz-date:{amz_date}\n"
)
signed_headers = "host;x-amz-content-sha256;x-amz-date"
canonical_request = "\n".join(
    [method, canonical_uri, parsed.query, canonical_headers, signed_headers, payload_hash]
)
credential_scope = f"{date_stamp}/{region}/{service}/aws4_request"
string_to_sign = "\n".join(
    [
        "AWS4-HMAC-SHA256",
        amz_date,
        credential_scope,
        hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
    ]
)

signing_key = sign(
    sign(
        sign(
            sign(("AWS4" + secret_key).encode("utf-8"), date_stamp),
            region,
        ),
        service,
    ),
    "aws4_request",
)
signature = hmac.new(signing_key, string_to_sign.encode("utf-8"), hashlib.sha256).hexdigest()
authorization = (
    "AWS4-HMAC-SHA256 "
    f"Credential={access_key}/{credential_scope}, "
    f"SignedHeaders={signed_headers}, "
    f"Signature={signature}"
)
request = urllib.request.Request(
    endpoint,
    method=method,
    headers={
        "Host": host,
        "x-amz-date": amz_date,
        "x-amz-content-sha256": payload_hash,
        "Authorization": authorization,
    },
)

try:
    with urllib.request.urlopen(request, timeout=8) as response:
        if response.status != 200:
            print(f"MinIO returned unexpected status {response.status}.", file=sys.stderr)
            sys.exit(1)
except urllib.error.HTTPError as exc:
    print(f"MinIO credential verification failed with HTTP {exc.code}.", file=sys.stderr)
    sys.exit(1)
except urllib.error.URLError as exc:
    print(f"MinIO credential verification failed: {exc.reason}.", file=sys.stderr)
    sys.exit(1)
PY
printf '%s\n' 'OK: MinIO accepts the configured credentials.'
printf '%s\n' 'Local infrastructure verification completed.'
