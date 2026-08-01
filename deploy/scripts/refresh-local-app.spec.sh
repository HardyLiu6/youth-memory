#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
script="${project_root}/deploy/scripts/refresh-local-app.sh"
temporary_directory="$(mktemp -d)"

cleanup() {
  rm -rf "${temporary_directory}"
}
trap cleanup EXIT

test -x "${script}"
"${script}" --help >/dev/null

grep -Fq 'Usage: refresh-local-app.sh' "${script}"
grep -Fq '[--env-file <path>]' "${script}"
grep -Fq '[--compose-file <path>]' "${script}"
grep -Fq '[--wait-timeout <seconds>]' "${script}"
grep -Fq 'Only one Compose file may be supplied.' "${script}"

fake_bin="${temporary_directory}/bin"
docker_log="${temporary_directory}/docker.log"
env_file="${temporary_directory}/local.env"
mkdir -p "${fake_bin}"
: > "${env_file}"

cat > "${fake_bin}/docker" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

printf '%q ' "$@" >> "${DOCKER_LOG}"
printf '\n' >> "${DOCKER_LOG}"

if [[ "$1" == "compose" && " $* " == *" ps -q "* ]]; then
  printf '%s\n' "${*: -1}-container"
  exit 0
fi

if [[ "$1" == "inspect" ]]; then
  case "$3" in
    *org.opencontainers.image.revision*)
      printf '%s\n' "${APP_REVISION}"
      ;;
    *com.youthmemory.source-state*)
      printf '%s\n' "${APP_SOURCE_STATE}"
      ;;
    *)
      printf '%s\n' 'healthy'
      ;;
  esac
fi
EOF
chmod +x "${fake_bin}/docker"

DOCKER_LOG="${docker_log}" PATH="${fake_bin}:${PATH}" \
  "${script}" \
  --env-file "${env_file}" >/dev/null

grep -Eq 'compose .*--profile app up -d --build --wait --wait-timeout 240 --remove-orphans' "${docker_log}"
for service in postgres minio backend frontend; do
  grep -Eq "compose .*ps -q ${service}" "${docker_log}"
done
grep -Fq 'org.opencontainers.image.revision' "${docker_log}"
grep -Fq 'com.youthmemory.source-state' "${docker_log}"

duplicate_stderr="${temporary_directory}/duplicate.stderr"
if "${script}" \
  --compose-file first.yml \
  --compose-file second.yml 2>"${duplicate_stderr}"; then
  printf '%s\n' 'A second Compose override must be rejected.' >&2
  exit 1
fi
grep -Fq 'Only one Compose file may be supplied.' "${duplicate_stderr}"

timeout_stderr="${temporary_directory}/timeout.stderr"
if "${script}" --wait-timeout invalid 2>"${timeout_stderr}"; then
  printf '%s\n' 'A non-numeric wait timeout must be rejected.' >&2
  exit 1
fi
grep -Fq 'Wait timeout must be a positive integer.' "${timeout_stderr}"

env_symlink="${temporary_directory}/env-symlink"
ln -s "${env_file}" "${env_symlink}"
symlink_stderr="${temporary_directory}/symlink.stderr"
if "${script}" --env-file "${env_symlink}" 2>"${symlink_stderr}"; then
  printf '%s\n' 'A symbolic-link environment file must be rejected.' >&2
  exit 1
fi
grep -Fq 'Environment file does not exist or is a symbolic link:' "${symlink_stderr}"

real_git="$(command -v git)"
cat > "${fake_bin}/git" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

if [[ " $* " == *" status "* ]]; then
  exit 1
fi
exec "${REAL_GIT}" "$@"
EOF
chmod +x "${fake_bin}/git"

git_stderr="${temporary_directory}/git.stderr"
if DOCKER_LOG="${docker_log}" REAL_GIT="${real_git}" PATH="${fake_bin}:${PATH}" \
  "${script}" --env-file "${env_file}" 2>"${git_stderr}"; then
  printf '%s\n' 'A failed Git status lookup must stop the refresh.' >&2
  exit 1
fi
grep -Fq 'Unable to determine the Git working tree state.' "${git_stderr}"
