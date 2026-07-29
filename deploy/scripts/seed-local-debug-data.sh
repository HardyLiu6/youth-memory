#!/usr/bin/env bash

set -euo pipefail
umask 077

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
project_root="$(cd -- "${script_dir}/../.." && pwd)"
env_file="${project_root}/.env"
credentials_file="${project_root}/.local/local-debug-accounts.env"
sql_file="${project_root}/deploy/postgres/dev-data/2026-07-29_seed_local_debug_accounts.sql"
generator_file="${script_dir}/generate-local-debug-seed-material.mjs"
temporary_sql=""

usage() {
    cat <<'USAGE'
用法：deploy/scripts/seed-local-debug-data.sh [选项]

将固定的本地调试账号和业务场景幂等写入已运行的 PostgreSQL 容器。

选项：
  --env-file PATH          Compose 环境文件，默认项目根目录 .env
  --credentials-file PATH  本地调试凭据文件，默认 .local/local-debug-accounts.env
  -h, --help               显示帮助
USAGE
}

fail() {
    printf '错误：%s\n' "$1" >&2
    exit 1
}

cleanup() {
    if [[ -n "${temporary_sql}" && -f "${temporary_sql}" ]]; then
        rm -f -- "${temporary_sql}"
    fi
}
trap cleanup EXIT

while [[ $# -gt 0 ]]; do
    case "$1" in
        --env-file)
            [[ $# -ge 2 ]] || fail "--env-file 缺少路径"
            env_file="$2"
            shift 2
            ;;
        --credentials-file)
            [[ $# -ge 2 ]] || fail "--credentials-file 缺少路径"
            credentials_file="$2"
            shift 2
            ;;
        -h|--help)
            usage
            exit 0
            ;;
        *)
            fail "未知参数：$1"
            ;;
    esac
done

command -v docker >/dev/null 2>&1 || fail "未找到 docker 命令"
command -v node >/dev/null 2>&1 || fail "未找到 node 命令"
command -v openssl >/dev/null 2>&1 || fail "未找到 openssl 命令"
[[ -f "${env_file}" && ! -L "${env_file}" ]] || fail "环境文件不存在或是符号链接：${env_file}"
[[ -f "${sql_file}" ]] || fail "种子 SQL 不存在：${sql_file}"
[[ -f "${generator_file}" ]] || fail "加密材料生成器不存在：${generator_file}"

# Compose 与材料生成器需要读取服务端开发密钥；禁止把这些值打印到终端。
set -a
# shellcheck disable=SC1090
source "${env_file}"
set +a

current_key_id="${CONTACT_ENCRYPTION_CURRENT_KEY_ID:-}"
encoded_key=""
if [[ -n "${current_key_id}" ]]; then
    key_variable="CONTACT_ENCRYPTION_KEYS_${current_key_id}"
    encoded_key="${!key_variable:-}"
fi

[[ -n "${current_key_id}" ]] || fail "缺少 CONTACT_ENCRYPTION_CURRENT_KEY_ID"
[[ "${current_key_id}" =~ ^[A-Za-z0-9_-]{1,32}$ ]] || fail "联系人加密 key id 格式不合法"
[[ "${current_key_id}" == "V1" ]] || fail "当前 Compose 仅配置 CONTACT_ENCRYPTION_KEYS_V1"
[[ -n "${encoded_key}" ]] || fail "缺少当前联系人加密密钥 CONTACT_ENCRYPTION_KEYS_${current_key_id}"
[[ -n "${INVITE_CODE_PEPPER:-}" ]] || fail "缺少 INVITE_CODE_PEPPER"

credentials_dir="$(dirname -- "${credentials_file}")"
mkdir -p -- "${credentials_dir}"
[[ ! -L "${credentials_file}" ]] || fail "凭据文件不得是符号链接：${credentials_file}"

local_debug_password=""
local_debug_invite_code=""
if [[ -f "${credentials_file}" ]]; then
    while IFS='=' read -r key value; do
        case "${key}" in
            LOCAL_DEBUG_PASSWORD) local_debug_password="${value}" ;;
            LOCAL_DEBUG_INVITE_CODE) local_debug_invite_code="${value}" ;;
            ''|\#*) ;;
            *) fail "凭据文件包含未知配置项：${key}" ;;
        esac
    done < "${credentials_file}"
else
    local_debug_password="Dev-$(openssl rand -hex 12)-Aa9!"
    local_debug_invite_code="YM-LOCAL-$(openssl rand -hex 8)"
    {
        printf '# 自动生成的本地调试凭据；不要提交或发送给他人。\n'
        printf 'LOCAL_DEBUG_PASSWORD=%s\n' "${local_debug_password}"
        printf 'LOCAL_DEBUG_INVITE_CODE=%s\n' "${local_debug_invite_code}"
    } > "${credentials_file}"
fi
chmod 600 "${credentials_file}"

[[ "${local_debug_password}" =~ ^[A-Za-z0-9_.!-]{12,128}$ ]] || fail "本地调试密码格式不合法"
[[ "${local_debug_invite_code}" =~ ^[A-Za-z0-9_-]{8,128}$ ]] || fail "本地调试邀请码格式不合法"

mapfile -t running_services < <(
    docker compose --project-directory "${project_root}" --env-file "${env_file}" \
        ps --status running --services
)
postgres_running=false
for service in "${running_services[@]}"; do
    if [[ "${service}" == "postgres" ]]; then
        postgres_running=true
        break
    fi
done
[[ "${postgres_running}" == true ]] || fail "PostgreSQL Compose 服务未运行，请先启动本地容器"

schema_ready="$(
    docker compose --project-directory "${project_root}" --env-file "${env_file}" \
        exec -T postgres psql \
        --username "${POSTGRES_USER:-youth_memory}" \
        --dbname "${POSTGRES_DB:-youth_memory}" \
        --no-psqlrc --tuples-only --no-align \
        --command "SELECT to_regclass('public.users') IS NOT NULL"
)"
[[ "${schema_ready}" == "t" ]] || fail "数据库结构尚未迁移，请先启动 backend 并等待健康检查通过"

temporary_sql="$(mktemp "${TMPDIR:-/tmp}/youth-memory-seed.XXXXXX.sql")"
chmod 600 "${temporary_sql}"
{
    printf "\\set seed_password '%s'\n" "${local_debug_password}"
    LOCAL_DEBUG_INVITE_CODE="${local_debug_invite_code}" \
        CONTACT_ENCRYPTION_CURRENT_KEY_ID="${current_key_id}" \
        CONTACT_ENCRYPTION_KEY_CURRENT="${encoded_key}" \
        node "${generator_file}"
    cat "${sql_file}"
} > "${temporary_sql}"

docker compose --project-directory "${project_root}" --env-file "${env_file}" exec -T postgres \
    psql \
    --username "${POSTGRES_USER:-youth_memory}" \
    --dbname "${POSTGRES_DB:-youth_memory}" \
    --no-psqlrc \
    --file=- < "${temporary_sql}"

printf '\n本地调试数据已导入。共享密码和邀请码仅保存在：%s\n' "${credentials_file}"
printf '可登录账号：\n'
printf '  管理员：admin.debug@example.test\n'
printf '  正常成员：linqing.debug@example.test（另有 chenyu/suwan/zhouan/jianghe/tangke/gaoyuan/luoning）\n'
printf '  隐私场景：private.debug@example.test、hiddenmap.debug@example.test\n'
printf '  状态场景：pending.debug@example.test、rejected.debug@example.test、disabled.debug@example.test\n'
