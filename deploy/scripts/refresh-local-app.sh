#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: refresh-local-app.sh [--env-file <path>] [--compose-file <path>] [--wait-timeout <seconds>]

Rebuilds the local backend and frontend images from the current working tree,
starts the complete application stack, waits for all services to become healthy,
and verifies the source revision labels on the application containers.

The command preserves the existing PostgreSQL and MinIO named volumes.
EOF
}

fail() {
  printf 'ERROR: %s\n' "$1" >&2
  exit 1
}

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
env_file="${project_root}/.env"
compose_file="${project_root}/docker-compose.yml"
compose_file_overridden=false
wait_timeout=240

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
    --wait-timeout)
      if (($# < 2)); then
        printf '%s\n' 'Missing seconds after --wait-timeout.' >&2
        exit 2
      fi
      wait_timeout="$2"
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

if [[ ! "${wait_timeout}" =~ ^[1-9][0-9]*$ ]]; then
  printf '%s\n' 'Wait timeout must be a positive integer.' >&2
  exit 2
fi

if [[ "${compose_file}" != /* ]]; then
  compose_file="${project_root}/${compose_file}"
fi

if [[ ! -f "${env_file}" || -L "${env_file}" ]]; then
  printf 'Environment file does not exist or is a symbolic link: %s\n' "${env_file}" >&2
  exit 1
fi
if [[ ! -f "${compose_file}" ]]; then
  printf 'Compose file does not exist: %s\n' "${compose_file}" >&2
  exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
  printf '%s\n' 'Docker is required.' >&2
  exit 1
fi
if ! command -v git >/dev/null 2>&1; then
  printf '%s\n' 'Git is required.' >&2
  exit 1
fi

APP_REVISION="$(git -C "${project_root}" rev-parse --verify HEAD)"
APP_SOURCE_STATE=clean
if ! git_status="$(git -C "${project_root}" status --porcelain --untracked-files=normal)"; then
  fail 'Unable to determine the Git working tree state.'
fi
if [[ -n "${git_status}" ]]; then
  APP_SOURCE_STATE=dirty
fi
export APP_REVISION APP_SOURCE_STATE

compose_args=("-f" "${project_root}/docker-compose.yml")
if [[ "${compose_file_overridden}" == true ]]; then
  compose_args=("-f" "${compose_file}")
fi

compose() {
  docker compose \
    --project-directory "${project_root}" \
    --env-file "${env_file}" \
    "${compose_args[@]}" \
    "$@"
}

require_healthy_service() {
  local service_name="$1"
  local container_id
  local health_status

  container_id="$(compose --profile app ps -q "${service_name}")"
  if [[ -z "${container_id}" ]]; then
    fail "${service_name} container is not running."
  fi

  health_status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${container_id}")"
  if [[ "${health_status}" != healthy ]]; then
    fail "${service_name} is ${health_status}, expected healthy."
  fi

  printf 'OK: %s container is healthy.\n' "${service_name}"
}

verify_application_revision() {
  local service_name="$1"
  local container_id
  local image_revision
  local source_state

  container_id="$(compose --profile app ps -q "${service_name}")"
  image_revision="$(docker inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "${container_id}")"
  source_state="$(docker inspect --format '{{ index .Config.Labels "com.youthmemory.source-state" }}' "${container_id}")"

  if [[ "${image_revision}" != "${APP_REVISION}" ]]; then
    fail "${service_name} revision label is ${image_revision:-missing}, expected ${APP_REVISION}."
  fi
  if [[ "${source_state}" != "${APP_SOURCE_STATE}" ]]; then
    fail "${service_name} source-state label is ${source_state:-missing}, expected ${APP_SOURCE_STATE}."
  fi

  printf 'OK: %s uses revision %s (%s).\n' \
    "${service_name}" "${APP_REVISION}" "${APP_SOURCE_STATE}"
}

printf 'Refreshing local application from revision %s (%s).\n' \
  "${APP_REVISION}" "${APP_SOURCE_STATE}"
compose --profile app up -d --build --wait --wait-timeout "${wait_timeout}" --remove-orphans

for service_name in postgres minio backend frontend; do
  require_healthy_service "${service_name}"
done
verify_application_revision backend
verify_application_revision frontend

if [[ "${APP_SOURCE_STATE}" == dirty ]]; then
  printf '%s\n' 'NOTICE: The images include uncommitted changes and are for local development only.'
fi
printf '%s\n' 'Local application refresh completed.'
