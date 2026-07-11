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
grep -qx 'CONTACT_ENCRYPTION_CURRENT_KEY_ID=V1' "${target_file}"

for variable_name in \
  POSTGRES_PASSWORD \
  MINIO_ACCESS_KEY \
  MINIO_SECRET_KEY \
  JWT_SECRET \
  INVITE_CODE_PEPPER \
  CONTACT_ENCRYPTION_KEYS_V1 \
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

contact_encryption_key_v1="$(sed -n 's/^CONTACT_ENCRYPTION_KEYS_V1=//p' "${target_file}")"
if [ -z "${contact_encryption_key_v1}" ]; then
  printf '%s\n' 'The generated V1 contact encryption key is empty.' >&2
  exit 1
fi

decoded_key_bytes="$(printf '%s' "${contact_encryption_key_v1}" | openssl base64 -d -A | wc -c | tr -d ' ')"
if [ "${decoded_key_bytes}" != "32" ]; then
  printf '%s\n' 'The generated V1 contact encryption key must decode to 32 bytes.' >&2
  exit 1
fi
