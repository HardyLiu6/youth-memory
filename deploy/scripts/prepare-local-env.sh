#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: prepare-local-env.sh [--output <path>] [--force]

Creates a local environment file from .env.example with randomly generated
development-only secrets. Existing output files are preserved unless --force
is supplied.
EOF
}

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
template_file="${project_root}/.env.example"
output_file="${project_root}/.env"
overwrite=false

while (($# > 0)); do
  case "$1" in
    --output)
      if (($# < 2)); then
        printf '%s\n' 'Missing path after --output.' >&2
        exit 2
      fi
      output_file="$2"
      shift 2
      ;;
    --force)
      overwrite=true
      shift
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

if [[ ! -f "${template_file}" ]]; then
  printf 'Environment template does not exist: %s\n' "${template_file}" >&2
  exit 1
fi

if [[ -e "${output_file}" && "${overwrite}" != true ]]; then
  printf 'Environment file already exists: %s (use --force to replace it)\n' "${output_file}" >&2
  exit 1
fi

if ! command -v openssl >/dev/null 2>&1; then
  printf '%s\n' 'openssl is required to generate local secrets.' >&2
  exit 1
fi

output_directory="$(dirname -- "${output_file}")"
if [[ ! -d "${output_directory}" ]]; then
  printf 'Output directory does not exist: %s\n' "${output_directory}" >&2
  exit 1
fi

random_base64() {
  openssl rand -base64 "$1" | tr -d '\n'
}

random_hex() {
  openssl rand -hex "$1"
}

postgres_password="$(random_base64 36)"
minio_access_key="local-$(random_hex 12)"
minio_secret_key="$(random_base64 36)"
jwt_secret="$(random_base64 48)"
invite_code_pepper="$(random_base64 48)"
contact_encryption_current_key_id="V1"
contact_encryption_key_v1="$(random_base64 32)"
admin_bootstrap_enabled="true"
admin_bootstrap_password="$(random_base64 24)"
pgadmin_default_password="$(random_base64 24)"
local_postgres_host="localhost"
local_compose_file="docker-compose.yml:docker-compose.dev.yml"

umask 077
temporary_file="$(mktemp "${output_file}.tmp.XXXXXX")"

cleanup() {
  rm -f "${temporary_file}"
}
trap cleanup EXIT

awk \
  -v local_postgres_host="${local_postgres_host}" \
  -v local_compose_file="${local_compose_file}" \
  -v postgres_password="${postgres_password}" \
  -v minio_access_key="${minio_access_key}" \
  -v minio_secret_key="${minio_secret_key}" \
  -v jwt_secret="${jwt_secret}" \
  -v invite_code_pepper="${invite_code_pepper}" \
  -v contact_encryption_current_key_id="${contact_encryption_current_key_id}" \
  -v contact_encryption_key_v1="${contact_encryption_key_v1}" \
  -v admin_bootstrap_enabled="${admin_bootstrap_enabled}" \
  -v admin_bootstrap_password="${admin_bootstrap_password}" \
  -v pgadmin_default_password="${pgadmin_default_password}" '
  /^# ===== 运行 Profile =====/ { print; print "COMPOSE_FILE=" local_compose_file; next }
  /^COMPOSE_FILE=/ { next }
  /^POSTGRES_HOST=/ { print "POSTGRES_HOST=" local_postgres_host; next }
  /^POSTGRES_PASSWORD=/ { print "POSTGRES_PASSWORD=" postgres_password; next }
  /^MINIO_ACCESS_KEY=/ { print "MINIO_ACCESS_KEY=" minio_access_key; next }
  /^MINIO_SECRET_KEY=/ { print "MINIO_SECRET_KEY=" minio_secret_key; next }
  /^JWT_SECRET=/ { print "JWT_SECRET=" jwt_secret; next }
  /^INVITE_CODE_PEPPER=/ { print "INVITE_CODE_PEPPER=" invite_code_pepper; next }
  /^CONTACT_ENCRYPTION_CURRENT_KEY_ID=/ {
    print "CONTACT_ENCRYPTION_CURRENT_KEY_ID=" contact_encryption_current_key_id; next
  }
  /^CONTACT_ENCRYPTION_KEYS_V1=/ { print "CONTACT_ENCRYPTION_KEYS_V1=" contact_encryption_key_v1; next }
  /^ADMIN_BOOTSTRAP_ENABLED=/ { print "ADMIN_BOOTSTRAP_ENABLED=" admin_bootstrap_enabled; next }
  /^ADMIN_BOOTSTRAP_PASSWORD=/ { print "ADMIN_BOOTSTRAP_PASSWORD=" admin_bootstrap_password; next }
  /^PGADMIN_DEFAULT_PASSWORD=/ { print "PGADMIN_DEFAULT_PASSWORD=" pgadmin_default_password; next }
  { print }
' "${template_file}" > "${temporary_file}"

chmod 600 "${temporary_file}"
mv -f "${temporary_file}" "${output_file}"
trap - EXIT

printf 'Created local environment file: %s\n' "${output_file}"
