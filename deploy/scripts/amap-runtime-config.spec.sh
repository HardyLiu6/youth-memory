#!/usr/bin/env bash
set -euo pipefail

project_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
renderer="${project_root}/deploy/nginx/render-amap-runtime.sh"
temporary_directory="$(mktemp -d)"

cleanup() {
  rm -rf "${temporary_directory}"
}
trap cleanup EXIT

test -x "${renderer}"

runtime_config="${temporary_directory}/runtime-config.js"
nginx_include="${temporary_directory}/amap-location.conf"
stderr_file="${temporary_directory}/stderr"
public_key="publicWebKey1234567890"
security_code="serverSecurityCode1234567890"
secret_file="${temporary_directory}/amap-security-code"

AMAP_ENABLED=false \
YM_AMAP_RUNTIME_CONFIG_PATH="${runtime_config}" \
YM_AMAP_NGINX_INCLUDE_PATH="${nginx_include}" \
"${renderer}"

grep -Fq 'amapEnabled: false' "${runtime_config}"
grep -Fq "amapWebKey: ''" "${runtime_config}"
grep -Fq "amapServiceHost: '/_AMapService'" "${runtime_config}"
grep -Fq 'return 503;' "${nginx_include}"

if AMAP_ENABLED=true \
  AMAP_WEB_KEY="${public_key}" \
  AMAP_SECURITY_CODE_FILE="${temporary_directory}/missing-secret" \
  YM_AMAP_RUNTIME_CONFIG_PATH="${runtime_config}" \
  YM_AMAP_NGINX_INCLUDE_PATH="${nginx_include}" \
  "${renderer}" 2>"${stderr_file}"; then
  printf '%s\n' 'Enabled AMap startup must reject a missing secret file.' >&2
  exit 1
fi
if grep -Fq "${public_key}" "${stderr_file}"; then
  printf '%s\n' 'Startup errors must not disclose the public key value.' >&2
  exit 1
fi

printf '%s\n' "${security_code}" >"${secret_file}"
AMAP_ENABLED=true \
AMAP_WEB_KEY="${public_key}" \
AMAP_SECURITY_CODE_FILE="${secret_file}" \
YM_AMAP_RUNTIME_CONFIG_PATH="${runtime_config}" \
YM_AMAP_NGINX_INCLUDE_PATH="${nginx_include}" \
"${renderer}" >"${temporary_directory}/stdout" 2>"${stderr_file}"

grep -Fq 'amapEnabled: true' "${runtime_config}"
grep -Fq "amapWebKey: '${public_key}'" "${runtime_config}"
grep -Fq "amapServiceHost: '/_AMapService'" "${runtime_config}"
test "$(stat -c '%a' "${runtime_config}")" = "644"
test "$(stat -c '%a' "${nginx_include}")" = "600"
if grep -Fq "${security_code}" "${runtime_config}"; then
  printf '%s\n' 'The public runtime config must not contain the AMap security code.' >&2
  exit 1
fi
grep -Fq 'location = /_AMapService/v4/map/styles' "${nginx_include}"
grep -Fq 'proxy_pass https://webapi.amap.com/v4/map/styles;' "${nginx_include}"
grep -Fq 'location ^~ /_AMapService/' "${nginx_include}"
grep -Fq 'proxy_pass https://restapi.amap.com/;' "${nginx_include}"
grep -Fq "jscode=${security_code}" "${nginx_include}"
grep -Fq 'access_log off;' "${nginx_include}"
grep -Fq 'error_log /dev/null;' "${nginx_include}"
grep -Fq 'if ($arg_jscode != "") { return 400; }' "${nginx_include}"
grep -Fq 'limit_req zone=amap_per_ip burst=20 nodelay;' "${nginx_include}"
grep -Fq 'return 405;' "${nginx_include}"
grep -Fq 'proxy_connect_timeout 5s;' "${nginx_include}"
grep -Fq 'proxy_read_timeout 10s;' "${nginx_include}"
if grep -Fq "${security_code}" "${temporary_directory}/stdout" || grep -Fq "${security_code}" "${stderr_file}"; then
  printf '%s\n' 'The renderer must never print the AMap security code.' >&2
  exit 1
fi

printf '%s\n' 'invalid security code with spaces' >"${secret_file}"
if AMAP_ENABLED=true \
  AMAP_WEB_KEY="${public_key}" \
  AMAP_SECURITY_CODE_FILE="${secret_file}" \
  YM_AMAP_RUNTIME_CONFIG_PATH="${runtime_config}" \
  YM_AMAP_NGINX_INCLUDE_PATH="${nginx_include}" \
  "${renderer}" 2>"${stderr_file}"; then
  printf '%s\n' 'Enabled AMap startup must reject an invalid security code.' >&2
  exit 1
fi
if grep -Fq 'invalid security code with spaces' "${stderr_file}"; then
  printf '%s\n' 'Validation errors must not echo the rejected security code.' >&2
  exit 1
fi
