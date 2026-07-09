#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"

test -f "${project_root}/backend/Dockerfile"
test -f "${project_root}/backend/.dockerignore"
test -f "${project_root}/.dockerignore"
test -f "${project_root}/frontend/Dockerfile"
test -f "${project_root}/frontend/.dockerignore"
test -f "${project_root}/deploy/nginx/frontend.conf"
test -x "${project_root}/deploy/scripts/sync-postgres-credentials.sh"
test -x "${project_root}/deploy/scripts/verify-local-infra.sh"

if grep -RInE '(POSTGRES_PASSWORD|MINIO_SECRET_KEY|JWT_SECRET|INVITE_CODE_PEPPER|CONTACT_ENCRYPTION_KEY)=.+' \
  "${project_root}/backend/Dockerfile" \
  "${project_root}/frontend/Dockerfile" \
  "${project_root}/deploy/nginx/frontend.conf" \
  "${project_root}/deploy/scripts/verify-local-infra.sh"; then
  printf '%s\n' 'Docker runtime files must not hardcode secret values.' >&2
  exit 1
fi

"${project_root}/deploy/scripts/sync-postgres-credentials.sh" --help >/dev/null
"${project_root}/deploy/scripts/verify-local-infra.sh" --help >/dev/null
