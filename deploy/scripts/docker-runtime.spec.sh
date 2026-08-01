#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
temporary_directory="$(mktemp -d)"

cleanup() {
  rm -rf "${temporary_directory}"
}
trap cleanup EXIT

test -f "${project_root}/backend/Dockerfile"
test -f "${project_root}/backend/.dockerignore"
test -f "${project_root}/.dockerignore"
test -f "${project_root}/frontend/Dockerfile"
test -f "${project_root}/frontend/.dockerignore"
test -f "${project_root}/deploy/nginx/frontend.conf"
test -f "${project_root}/deploy/nginx/amap-disabled.conf"
test -f "${project_root}/deploy/nginx/amap-security-code.disabled"
test -x "${project_root}/deploy/nginx/render-amap-runtime.sh"
test -x "${project_root}/deploy/scripts/amap-runtime-config.spec.sh"
test -x "${project_root}/deploy/scripts/scan-amap-secret-boundary.mjs"
test -x "${project_root}/deploy/scripts/configure-local-amap.mjs"
test -x "${project_root}/deploy/scripts/preview-design.mjs"
test -f "${project_root}/deploy/scripts/preview-design.spec.mjs"
test -x "${project_root}/deploy/scripts/sync-postgres-credentials.sh"
test -x "${project_root}/deploy/scripts/verify-local-infra.sh"
test -x "${project_root}/deploy/scripts/refresh-local-app.sh"
test -x "${project_root}/deploy/scripts/refresh-local-app.spec.sh"

compose_files="$(find "${project_root}" -maxdepth 1 -type f -name 'docker-compose*.yml' -printf '%f\n' | sort)"
test "${compose_files}" = "docker-compose.yml"

grep -Fq 'MANAGEMENT_HEALTH_MAIL_ENABLED: ${MANAGEMENT_HEALTH_MAIL_ENABLED:-false}' \
  "${project_root}/docker-compose.yml"
grep -Fq '127.0.0.1:${ACCEPTANCE_POSTGRES_PORT:-${POSTGRES_PORT:-5432}}:5432' \
  "${project_root}/docker-compose.yml"
grep -Fq 'http://127.0.0.1:${ACCEPTANCE_MINIO_PORT:-9000}' \
  "${project_root}/deploy/scripts/verify-local-infra.sh"
grep -Fq 'APP_REVISION: ${APP_REVISION:-unknown}' "${project_root}/docker-compose.yml"
grep -Fq 'APP_SOURCE_STATE: ${APP_SOURCE_STATE:-unknown}' "${project_root}/docker-compose.yml"
grep -Fq 'org.opencontainers.image.revision="${APP_REVISION}"' "${project_root}/backend/Dockerfile"
grep -Fq 'org.opencontainers.image.revision="${APP_REVISION}"' "${project_root}/frontend/Dockerfile"
grep -Fq 'com.youthmemory.source-state="${APP_SOURCE_STATE}"' "${project_root}/backend/Dockerfile"
grep -Fq 'com.youthmemory.source-state="${APP_SOURCE_STATE}"' "${project_root}/frontend/Dockerfile"
grep -Fxq 'MANAGEMENT_HEALTH_MAIL_ENABLED=false' "${project_root}/.env.example"
test ! -e "${project_root}/frontend/.env.example"
grep -Fxq 'VITE_API_BASE_URL=/api/v1' "${project_root}/.env.example"
grep -Fxq 'API_PROXY_TARGET=http://127.0.0.1:8080' "${project_root}/.env.example"
grep -Fxq 'AMAP_ENABLED=false' "${project_root}/.env.example"
grep -Fxq 'AMAP_WEB_KEY=' "${project_root}/.env.example"
grep -Fxq 'AMAP_SECURITY_CODE_FILE=./.secrets/amap-security-code' "${project_root}/.env.example"
grep -Fxq 'VITE_AMAP_DEBUG=false' "${project_root}/.env.example"

if grep -RInE '(POSTGRES_PASSWORD|MINIO_SECRET_KEY|JWT_SECRET|INVITE_CODE_PEPPER|CONTACT_ENCRYPTION_CURRENT_KEY_ID|CONTACT_ENCRYPTION_KEYS_V1)=.+' \
  "${project_root}/backend/Dockerfile" \
  "${project_root}/frontend/Dockerfile" \
  "${project_root}/deploy/nginx/frontend.conf" \
  "${project_root}/deploy/nginx/amap-disabled.conf" \
  "${project_root}/deploy/nginx/render-amap-runtime.sh" \
  "${project_root}/deploy/scripts/verify-local-infra.sh"; then
  printf '%s\n' 'Docker runtime files must not hardcode secret values.' >&2
  exit 1
fi

if grep -nE 'CONTACT_ENCRYPTION_KEY([^S[:alnum:]_]|$)' \
  "${project_root}/docker-compose.yml" \
  "${project_root}/.env.example" \
  "${project_root}/backend/src/main/resources/application.yml" \
  "${project_root}/backend/src/test/resources/application.yml" \
  "${project_root}/deploy/scripts/prepare-local-env.sh" \
  "${project_root}/deploy/scripts/prepare-local-env.spec.sh"; then
  printf '%s\n' 'Runtime files must not reference the legacy contact encryption variable.' >&2
  exit 1
fi

"${project_root}/deploy/scripts/sync-postgres-credentials.sh" --help >/dev/null
"${project_root}/deploy/scripts/verify-local-infra.sh" --help >/dev/null
"${project_root}/deploy/scripts/refresh-local-app.sh" --help >/dev/null
node "${project_root}/deploy/scripts/configure-local-amap.mjs" --help >/dev/null
node "${project_root}/deploy/scripts/preview-design.mjs" --help >/dev/null
grep -Fq 'node deploy/scripts/preview-design.mjs' "${project_root}/README.md"
grep -Fq 'bash deploy/scripts/refresh-local-app.sh' "${project_root}/README.md"

for script in \
  "${project_root}/deploy/scripts/sync-postgres-credentials.sh" \
  "${project_root}/deploy/scripts/verify-local-infra.sh" \
  "${project_root}/deploy/scripts/refresh-local-app.sh"; do
  grep -Fq 'Usage:' "${script}"
  grep -Fq '[--compose-file <path>]' "${script}"
  if grep -Fq '[--compose-file <path>]...' "${script}"; then
    printf '%s\n' 'Local runtime scripts must accept only one complete Compose override.' >&2
    exit 1
  fi
  grep -Fq 'compose_args=("-f" "${project_root}/docker-compose.yml")' "${script}"
  grep -Fq 'compose_args=("-f" "${compose_file}")' "${script}"
  if grep -Fq 'compose_file_overrides' "${script}"; then
    printf '%s\n' 'Compose overrides must replace the default file instead of forming an overlay list.' >&2
    exit 1
  fi
  grep -Fq 'Only one Compose file may be supplied.' "${script}"

  duplicate_stderr="${temporary_directory}/$(basename "${script}").duplicate-compose.stderr"
  if "${script}" --compose-file first.yml --compose-file second.yml 2>"${duplicate_stderr}"; then
    printf '%s\n' 'A second Compose override must be rejected.' >&2
    exit 1
  fi
  grep -Fq 'Only one Compose file may be supplied.' "${duplicate_stderr}"
done

"${project_root}/deploy/scripts/amap-runtime-config.spec.sh"
"${project_root}/deploy/scripts/refresh-local-app.spec.sh"
node "${project_root}/deploy/scripts/scan-amap-secret-boundary.mjs"
