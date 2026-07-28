#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: sync-postgres-credentials.sh [--env-file <path>] [--compose-file <path>]

Synchronizes the running local PostgreSQL container with POSTGRES_DB,
POSTGRES_USER, and POSTGRES_PASSWORD from the environment file without printing
secret values. This is intended for local development after changing .env.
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

POSTGRES_DB="${POSTGRES_DB:?POSTGRES_DB is required}"
POSTGRES_USER="${POSTGRES_USER:?POSTGRES_USER is required}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"

compose_args=("-f" "${project_root}/docker-compose.yml")
if [[ "${compose_file_overridden}" == true ]]; then
  compose_args=("-f" "${compose_file}")
fi

compose() {
  docker compose --project-directory "${project_root}" --env-file "${env_file}" "${compose_args[@]}" "$@"
}

compose up -d postgres >/dev/null

until compose exec -T postgres pg_isready >/dev/null 2>&1; do
  sleep 1
done

run_postgres_sync() {
  compose exec -T \
    -e PGPASSWORD="${POSTGRES_PASSWORD}" \
    postgres \
    psql --dbname postgres \
    --username "${POSTGRES_USER}" \
    --set=app_db="${POSTGRES_DB}" \
    --set=app_user="${POSTGRES_USER}" \
    --set=app_password="${POSTGRES_PASSWORD}" \
    --set=ON_ERROR_STOP=1 <<'SQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'app_user', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user') \gexec
ALTER ROLE :"app_user" WITH LOGIN SUPERUSER PASSWORD :'app_password';
SELECT format('CREATE DATABASE %I OWNER %I', :'app_db', :'app_user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'app_db') \gexec
ALTER DATABASE :"app_db" OWNER TO :"app_user";
GRANT ALL PRIVILEGES ON DATABASE :"app_db" TO :"app_user";
SQL
}

repair_configured_role() {
  printf '%s\n' 'Configured PostgreSQL role is not ready; repairing the local role catalog.'

  compose stop postgres >/dev/null

  compose run --rm --no-deps \
    --user postgres \
    --entrypoint sh \
    -e APP_USER="${POSTGRES_USER}" \
    -e APP_PASSWORD="${POSTGRES_PASSWORD}" \
    postgres -c '
set -eu

sql_literal() {
  printf "%s" "$1" | sed "s/'\''/'\'''\''/g"
}

sql_identifier() {
  printf "%s" "$1" | sed "s/\"/\"\"/g"
}

app_password_literal="$(sql_literal "${APP_PASSWORD}")"
app_user_identifier="$(sql_identifier "${APP_USER}")"
sql_file="$(mktemp)"
cleanup() {
  rm -f "${sql_file}"
}
trap cleanup EXIT

cat > "${sql_file}" <<SQL
CREATE ROLE "${app_user_identifier}" LOGIN SUPERUSER PASSWORD '\''${app_password_literal}'\'';
SQL

postgres --single -D "${PGDATA}" postgres < "${sql_file}" >/dev/null 2>&1 || true

cat > "${sql_file}" <<SQL
ALTER ROLE "${app_user_identifier}" WITH LOGIN SUPERUSER PASSWORD '\''${app_password_literal}'\'';
SQL

postgres --single -D "${PGDATA}" postgres < "${sql_file}" >/dev/null
' >/dev/null

  compose up -d postgres >/dev/null
  until compose exec -T postgres pg_isready >/dev/null 2>&1; do
    sleep 1
  done
}

if ! run_postgres_sync >/dev/null 2>&1; then
  repair_configured_role
  run_postgres_sync >/dev/null
fi

compose exec -T \
  -e PGPASSWORD="${POSTGRES_PASSWORD}" \
  postgres \
  psql --dbname "${POSTGRES_DB}" \
  --username "${POSTGRES_USER}" \
  --set=app_user="${POSTGRES_USER}" \
  --set=ON_ERROR_STOP=1 <<'SQL' >/dev/null
GRANT USAGE, CREATE ON SCHEMA public TO :"app_user";
ALTER SCHEMA public OWNER TO :"app_user";
SQL

printf '%s\n' 'PostgreSQL credentials synchronized with the configured local environment.'
