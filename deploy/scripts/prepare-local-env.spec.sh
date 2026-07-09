#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
temporary_directory="$(mktemp -d)"
target_file="${temporary_directory}/local.env"

cleanup() {
  rm -rf "${temporary_directory}"
}
trap cleanup EXIT

"${project_root}/deploy/scripts/prepare-local-env.sh" --output "${target_file}"

test -f "${target_file}"
if [ "$(uname)" = "Darwin" ]; then
  test "$(stat -f '%Lp' "${target_file}")" = "600"
else
  test "$(stat -c '%a' "${target_file}")" = "600"
fi
grep -qx 'POSTGRES_HOST=localhost' "${target_file}"
grep -qx 'COMPOSE_FILE=docker-compose.yml:docker-compose.dev.yml' "${target_file}"
test "$(grep -c '^COMPOSE_FILE=' "${target_file}")" = "1"
grep -qx 'ADMIN_BOOTSTRAP_PASSWORD=admin123456' "${target_file}"

for variable_name in \
  POSTGRES_PASSWORD \
  MINIO_ACCESS_KEY \
  MINIO_SECRET_KEY \
  JWT_SECRET \
  INVITE_CODE_PEPPER \
  CONTACT_ENCRYPTION_KEY \
  PGADMIN_DEFAULT_PASSWORD; do
  if ! grep -Eq "^${variable_name}=" "${target_file}"; then
    printf 'The generated file is missing %s.\n' "${variable_name}" >&2
    exit 1
  fi

  if grep -Eq "^${variable_name}=change_me" "${target_file}"; then
    printf 'The generated value for %s still uses the sample placeholder.\n' "${variable_name}" >&2
    exit 1
  fi
done
