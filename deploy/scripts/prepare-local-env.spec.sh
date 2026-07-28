#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
temporary_directory="$(mktemp -d)"
target_file="${temporary_directory}/local.env"
second_target_file="${temporary_directory}/second-local.env"
stdout_file="${temporary_directory}/stdout.log"
migration_target_file="${temporary_directory}/migration.env"
migration_stdout_file="${temporary_directory}/migration-stdout.log"

cleanup() {
  rm -rf "${temporary_directory}"
}
trap cleanup EXIT

grep -Fqx 'ADMIN_BOOTSTRAP_ENABLED=false' "${project_root}/.env.example"
grep -Fqx 'ADMIN_BOOTSTRAP_PASSWORD=' "${project_root}/.env.example"
if grep -Fq 'COMPOSE_FILE' "${project_root}/.env.example"; then
  printf '%s\n' 'The environment example must not select or describe Compose overlays.' >&2
  exit 1
fi
if grep -Fq 'admin123456' "${project_root}/.env.example"; then
  printf '%s\n' 'The environment example must not contain the legacy administrator password.' >&2
  exit 1
fi
grep -Fq 'enabled: ${ADMIN_BOOTSTRAP_ENABLED:false}' \
  "${project_root}/backend/src/main/resources/application.yml"
grep -Fq 'ADMIN_BOOTSTRAP_ENABLED: ${ADMIN_BOOTSTRAP_ENABLED:-false}' \
  "${project_root}/docker-compose.yml"
grep -Fq 'ADMIN_BOOTSTRAP_EMAIL: ${ADMIN_BOOTSTRAP_EMAIL:-}' \
  "${project_root}/docker-compose.yml"
grep -Fq 'ADMIN_BOOTSTRAP_PASSWORD: ${ADMIN_BOOTSTRAP_PASSWORD:-}' \
  "${project_root}/docker-compose.yml"
grep -Fqx 'ADMIN_BOOTSTRAP_PASSWORD=' "${project_root}/docs/requirements.md"

"${project_root}/deploy/scripts/prepare-local-env.sh" --output "${target_file}" > "${stdout_file}"
"${project_root}/deploy/scripts/prepare-local-env.sh" --output "${second_target_file}" >> "${stdout_file}"

test -f "${target_file}"
if [ "$(uname)" = "Darwin" ]; then
  test "$(stat -f '%Lp' "${target_file}")" = "600"
else
  test "$(stat -c '%a' "${target_file}")" = "600"
fi
grep -qx 'POSTGRES_HOST=localhost' "${target_file}"
if grep -q '^COMPOSE_FILE=' "${target_file}"; then
  printf '%s\n' 'The generated environment must not select Compose files.' >&2
  exit 1
fi
grep -qx 'ADMIN_BOOTSTRAP_ENABLED=true' "${target_file}"
grep -qx 'CONTACT_ENCRYPTION_CURRENT_KEY_ID=V1' "${target_file}"

admin_bootstrap_password="$(sed -n 's/^ADMIN_BOOTSTRAP_PASSWORD=//p' "${target_file}")"
second_admin_bootstrap_password="$(sed -n 's/^ADMIN_BOOTSTRAP_PASSWORD=//p' "${second_target_file}")"

test -n "${admin_bootstrap_password}"
test "${admin_bootstrap_password}" != 'admin123456'
test "${admin_bootstrap_password}" != 'change_me'
test "${#admin_bootstrap_password}" -ge 20
test "$(printf '%s' "${admin_bootstrap_password}" | openssl base64 -d -A | wc -c | tr -d ' ')" -ge 24
test "${admin_bootstrap_password}" != "${second_admin_bootstrap_password}"

if grep -Fq -- "${admin_bootstrap_password}" "${stdout_file}" || \
  grep -Fq -- "${second_admin_bootstrap_password}" "${stdout_file}"; then
  printf '%s\n' 'The script output must not reveal the generated administrator password.' >&2
  exit 1
fi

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

cp "${project_root}/.env.example" "${migration_target_file}"
sed -i \
  -e 's/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=preserve-postgres/' \
  -e 's/^MINIO_SECRET_KEY=.*/MINIO_SECRET_KEY=preserve-minio/' \
  -e '/^INVITE_CODE_PEPPER=/d' \
  -e '/^CONTACT_ENCRYPTION_CURRENT_KEY_ID=/d' \
  -e '/^CONTACT_ENCRYPTION_KEYS_V1=/d' \
  "${migration_target_file}"
printf '%s\n' 'COMPOSE_FILE=docker-compose.yml:docker-compose.dev.yml' >> "${migration_target_file}"
chmod 644 "${migration_target_file}"

"${project_root}/deploy/scripts/prepare-local-env.sh" \
  --output "${migration_target_file}" \
  --migrate-existing > "${migration_stdout_file}"

grep -qx 'POSTGRES_PASSWORD=preserve-postgres' "${migration_target_file}"
grep -qx 'MINIO_SECRET_KEY=preserve-minio' "${migration_target_file}"
grep -qx 'CONTACT_ENCRYPTION_CURRENT_KEY_ID=V1' "${migration_target_file}"
if grep -q '^COMPOSE_FILE=' "${migration_target_file}"; then
  printf '%s\n' 'Migration must remove the obsolete COMPOSE_FILE selection.' >&2
  exit 1
fi

migrated_contact_key="$(sed -n 's/^CONTACT_ENCRYPTION_KEYS_V1=//p' "${migration_target_file}")"
migrated_invite_pepper="$(sed -n 's/^INVITE_CODE_PEPPER=//p' "${migration_target_file}")"
test -n "${migrated_contact_key}"
test -n "${migrated_invite_pepper}"
test "$(printf '%s' "${migrated_contact_key}" | openssl base64 -d -A | wc -c | tr -d ' ')" = "32"
test "$(printf '%s' "${migrated_invite_pepper}" | openssl base64 -d -A | wc -c | tr -d ' ')" = "48"

if grep -Fq -- "${migrated_contact_key}" "${migration_stdout_file}" || \
  grep -Fq -- "${migrated_invite_pepper}" "${migration_stdout_file}"; then
  printf '%s\n' 'Migration output must not reveal generated application secrets.' >&2
  exit 1
fi

if [ "$(uname)" = "Darwin" ]; then
  test "$(stat -f '%Lp' "${migration_target_file}")" = "600"
else
  test "$(stat -c '%a' "${migration_target_file}")" = "600"
fi

first_migration_hash="$(openssl dgst -sha256 "${migration_target_file}")"
"${project_root}/deploy/scripts/prepare-local-env.sh" \
  --output "${migration_target_file}" \
  --migrate-existing >> "${migration_stdout_file}"
second_migration_hash="$(openssl dgst -sha256 "${migration_target_file}")"
test "${first_migration_hash}" = "${second_migration_hash}"
