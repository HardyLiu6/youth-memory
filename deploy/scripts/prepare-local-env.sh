#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: prepare-local-env.sh [--output <path>] [--force | --migrate-existing]

Creates a local environment file from .env.example with randomly generated
development-only secrets. Existing output files are preserved unless --force
is supplied. --migrate-existing preserves all existing values, removes the
obsolete COMPOSE_FILE entry, and adds missing application-secret variables
introduced after the original file was created.
EOF
}

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
template_file="${project_root}/.env.example"
output_file="${project_root}/.env"
overwrite=false
migrate_existing=false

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
    --migrate-existing)
      migrate_existing=true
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

if [[ "${overwrite}" == true && "${migrate_existing}" == true ]]; then
  printf '%s\n' '--force and --migrate-existing cannot be used together.' >&2
  exit 2
fi

if [[ ! -f "${template_file}" ]]; then
  printf 'Environment template does not exist: %s\n' "${template_file}" >&2
  exit 1
fi

if [[ "${migrate_existing}" == true && ! -e "${output_file}" ]]; then
  printf 'Environment file does not exist: %s\n' "${output_file}" >&2
  exit 1
fi

if [[ -L "${output_file}" ]]; then
  printf 'Environment file must not be a symbolic link: %s\n' "${output_file}" >&2
  exit 1
fi

if [[ -e "${output_file}" && ! -f "${output_file}" ]]; then
  printf 'Environment output must be a regular file: %s\n' "${output_file}" >&2
  exit 1
fi

if [[ -e "${output_file}" && "${overwrite}" != true && "${migrate_existing}" != true ]]; then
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

umask 077

if [[ "${migrate_existing}" == true ]]; then
  invite_code_pepper="$(random_base64 48)"
  contact_encryption_key_v1="$(random_base64 32)"
  temporary_file="$(mktemp "${output_file}.tmp.XXXXXX")"

  cleanup() {
    rm -f "${temporary_file}"
  }
  trap cleanup EXIT

  awk \
    -v invite_code_pepper="${invite_code_pepper}" \
    -v contact_encryption_key_v1="${contact_encryption_key_v1}" '
    /^COMPOSE_FILE=/ { next }
    /^INVITE_CODE_PEPPER=/ {
      if (!seen_invite_code_pepper) {
        value = substr($0, index($0, "=") + 1)
        print "INVITE_CODE_PEPPER=" (value == "" ? invite_code_pepper : value)
        seen_invite_code_pepper = 1
      }
      next
    }
    /^CONTACT_ENCRYPTION_CURRENT_KEY_ID=/ {
      if (!seen_current_key_id) {
        value = substr($0, index($0, "=") + 1)
        print "CONTACT_ENCRYPTION_CURRENT_KEY_ID=" (value == "" ? "V1" : value)
        seen_current_key_id = 1
      }
      next
    }
    /^CONTACT_ENCRYPTION_KEYS_V1=/ {
      if (!seen_key_v1) {
        value = substr($0, index($0, "=") + 1)
        print "CONTACT_ENCRYPTION_KEYS_V1=" (value == "" ? contact_encryption_key_v1 : value)
        seen_key_v1 = 1
      }
      next
    }
    { print }
    END {
      if (!seen_invite_code_pepper) {
        print "INVITE_CODE_PEPPER=" invite_code_pepper
      }
      if (!seen_current_key_id) {
        print "CONTACT_ENCRYPTION_CURRENT_KEY_ID=V1"
      }
      if (!seen_key_v1) {
        print "CONTACT_ENCRYPTION_KEYS_V1=" contact_encryption_key_v1
      }
    }
  ' "${output_file}" > "${temporary_file}"

  chmod 600 "${temporary_file}"
  mv -f "${temporary_file}" "${output_file}"
  trap - EXIT

  printf 'Migrated local environment file without rotating existing values: %s\n' "${output_file}"
  exit 0
fi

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
temporary_file="$(mktemp "${output_file}.tmp.XXXXXX")"

cleanup() {
  rm -f "${temporary_file}"
}
trap cleanup EXIT

awk \
  -v local_postgres_host="${local_postgres_host}" \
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
