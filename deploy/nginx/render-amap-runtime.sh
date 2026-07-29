#!/bin/sh
set -eu

umask 077

runtime_config_path="${YM_AMAP_RUNTIME_CONFIG_PATH:-/usr/share/nginx/html/runtime-config.js}"
nginx_include_path="${YM_AMAP_NGINX_INCLUDE_PATH:-/etc/nginx/amap-location.conf}"
amap_enabled="${AMAP_ENABLED:-false}"

valid_token() {
  token="$1"
  token_length="${#token}"
  case "${token}" in
    ''|*[!A-Za-z0-9_-]*) return 1 ;;
  esac
  [ "${token_length}" -ge 8 ] && [ "${token_length}" -le 128 ]
}

write_disabled_config() {
  printf '%s\n' \
    "window.__YM_RUNTIME_CONFIG__ = Object.freeze({" \
    "  amapEnabled: false," \
    "  amapWebKey: ''," \
    "  amapServiceHost: '/_AMapService'," \
    "});" >"${runtime_config_path}"

  printf '%s\n' \
    "location ^~ /_AMapService/ {" \
    "    access_log off;" \
    "    add_header Cache-Control \"no-store\" always;" \
    "    return 503;" \
    "}" >"${nginx_include_path}"
}

write_enabled_config() {
  amap_web_key="${AMAP_WEB_KEY:-}"
  secret_file="${AMAP_SECURITY_CODE_FILE:-/run/secrets/amap_security_code}"

  if ! valid_token "${amap_web_key}"; then
    printf '%s\n' 'AMap is enabled but AMAP_WEB_KEY is missing or invalid.' >&2
    exit 1
  fi
  if [ ! -f "${secret_file}" ]; then
    printf '%s\n' 'AMap is enabled but its security-code file is unavailable.' >&2
    exit 1
  fi

  security_code="$(cat "${secret_file}")"
  if ! valid_token "${security_code}"; then
    printf '%s\n' 'AMap security-code file contains an invalid token.' >&2
    exit 1
  fi

  printf '%s\n' \
    "window.__YM_RUNTIME_CONFIG__ = Object.freeze({" \
    "  amapEnabled: true," \
    "  amapWebKey: '${amap_web_key}'," \
    "  amapServiceHost: '/_AMapService'," \
    "});" >"${runtime_config_path}"

  {
    printf '%s\n' \
      "location = /_AMapService/v4/map/styles {" \
      "    if (\$request_method !~ ^(GET|HEAD)\$) { return 405; }" \
      "    if (\$arg_jscode != \"\") { return 400; }" \
      "    access_log off;" \
      "    error_log /dev/null;" \
      "    limit_req zone=amap_per_ip burst=20 nodelay;" \
      "    proxy_connect_timeout 5s;" \
      "    proxy_read_timeout 10s;" \
      "    proxy_ssl_server_name on;" \
      "    proxy_ssl_name webapi.amap.com;" \
      "    proxy_set_header Host webapi.amap.com;"
    printf '    set $args "$args&jscode=%s";\n' "${security_code}"
    printf '%s\n' \
      "    proxy_pass https://webapi.amap.com/v4/map/styles;" \
      "}" \
      "" \
      "location ^~ /_AMapService/ {" \
      "    if (\$request_method !~ ^(GET|HEAD)\$) { return 405; }" \
      "    if (\$arg_jscode != \"\") { return 400; }" \
      "    access_log off;" \
      "    error_log /dev/null;" \
      "    limit_req zone=amap_per_ip burst=20 nodelay;" \
      "    proxy_connect_timeout 5s;" \
      "    proxy_read_timeout 10s;" \
      "    proxy_ssl_server_name on;" \
      "    proxy_ssl_name restapi.amap.com;" \
      "    proxy_set_header Host restapi.amap.com;"
    printf '    set $args "$args&jscode=%s";\n' "${security_code}"
    printf '%s\n' \
      "    proxy_pass https://restapi.amap.com/;" \
      "}"
  } >"${nginx_include_path}"
}

mkdir -p "$(dirname -- "${runtime_config_path}")" "$(dirname -- "${nginx_include_path}")"

case "${amap_enabled}" in
  true) write_enabled_config ;;
  false) write_disabled_config ;;
  *)
    printf '%s\n' 'AMAP_ENABLED must be either true or false.' >&2
    exit 1
    ;;
esac

chmod 0644 "${runtime_config_path}"
chmod 0600 "${nginx_include_path}"
