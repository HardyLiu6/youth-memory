#!/usr/bin/env bash
# 青春档案馆 · MinIO Bucket 初始化脚本
#
# 用途：创建需求文档 §7.1 定义的私有 bucket，并设置默认私有访问策略。
# 安全：不包含任何访问密钥，凭据从环境变量读取（默认读取根目录 .env）。
#
# 用法：
#   ./deploy/minio/init-buckets.sh
#   MINIO_NETWORK=custom_net ./deploy/minio/init-buckets.sh
#
# 工作原理：让 minio/mc 容器加入 minio 服务所在的 docker 网络，复用 .env 中的
#           MINIO_ENDPOINT（默认 http://minio:9000）通过服务名访问，无需暴露端口。
#
# 依赖：本机可执行 docker（通过 minio/mc 容器执行命令，无需安装 mc）。

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

# 1. 读取根目录 .env（仅取凭据与容器内端点）
if [[ -f "${PROJECT_ROOT}/.env" ]]; then
  # shellcheck disable=SC1091
  set -a
  . "${PROJECT_ROOT}/.env"
  set +a
fi

MINIO_INIT_ENDPOINT="${MINIO_INIT_ENDPOINT:-${MINIO_ENDPOINT:-http://minio:9000}}"
MINIO_ACCESS_KEY="${MINIO_ACCESS_KEY:?MINIO_ACCESS_KEY is required (set in .env or env)}"
MINIO_SECRET_KEY="${MINIO_SECRET_KEY:?MINIO_SECRET_KEY is required (set in .env or env)}"
MEDIA_CARD_BACKGROUND_BUCKET="${MEDIA_CARD_BACKGROUND_BUCKET:-youth-memory-card-background}"
if [[ ${#MEDIA_CARD_BACKGROUND_BUCKET} -lt 3 || ${#MEDIA_CARD_BACKGROUND_BUCKET} -gt 63
  || "${MEDIA_CARD_BACKGROUND_BUCKET}" == *[!a-z0-9-]*
  || ! "${MEDIA_CARD_BACKGROUND_BUCKET}" =~ ^[a-z0-9].*[a-z0-9]$
  || "${MEDIA_CARD_BACKGROUND_BUCKET}" == "youth-memory-avatar"
  || "${MEDIA_CARD_BACKGROUND_BUCKET}" == "youth-memory-memories"
  || "${MEDIA_CARD_BACKGROUND_BUCKET}" == "youth-memory-site"
  || "${MEDIA_CARD_BACKGROUND_BUCKET}" == "youth-memory-temp" ]]; then
  echo '==> 错误：MEDIA_CARD_BACKGROUND_BUCKET 必须是 3-63 位小写字母、数字或连字符，且首尾为字母或数字' >&2
  exit 2
fi

# 2. 自动探测 minio 容器所在的 docker 网络（默认 youth-memory_default）
MINIO_CONTAINER="${MINIO_CONTAINER:-youth-memory-minio-1}"
MINIO_NETWORK="${MINIO_NETWORK:-$(docker inspect "${MINIO_CONTAINER}" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{end}}' 2>/dev/null || echo youth-memory_default)}"

# 需求文档 §7.1：所有业务媒体与临时对象默认均为私有
BUCKETS=(
  "youth-memory-avatar"
  "${MEDIA_CARD_BACKGROUND_BUCKET}"
  "youth-memory-memories"
  "youth-memory-site"
  "youth-memory-temp"
)

# minio/mc 的版本标签与 minio server 不同，使用 latest 避免找不到标签
MC_IMAGE="minio/mc:latest"
ALIAS="youthmemory"

# 从端点提取 host:port（去掉协议前缀）
HOST_PORT="$(echo "${MINIO_INIT_ENDPOINT}" | sed 's#^https\?://##')"
MC_HOST_VALUE="http://${MINIO_ACCESS_KEY}:${MINIO_SECRET_KEY}@${HOST_PORT}"

echo "==> MinIO 端点：${MINIO_INIT_ENDPOINT}"
echo "==> docker 网络：${MINIO_NETWORK}"
echo "==> 使用 mc 镜像：${MC_IMAGE}"
# 安全：凭据通过 MC_HOST 环境变量传递，不在输出中回显（§3 敏感数据不进日志）

# 3. 连通性预检（快速失败，避免对每个 bucket 重复报错）
docker run --rm \
  --network "${MINIO_NETWORK}" \
  --entrypoint sh \
  -e "MC_HOST_${ALIAS}=${MC_HOST_VALUE}" \
  "${MC_IMAGE}" -c "mc admin info ${ALIAS} >/dev/null 2>&1 || { echo '==> 错误：无法连接 MinIO，请确认服务已启动且网络正确'; exit 1; }"

for bucket in "${BUCKETS[@]}"; do
  echo "==> 创建/确认 bucket：${bucket}"
  docker run --rm \
    --network "${MINIO_NETWORK}" \
    --entrypoint sh \
    -e "MC_HOST_${ALIAS}=${MC_HOST_VALUE}" \
    "${MC_IMAGE}" -c "
      mc mb --ignore-existing ${ALIAS}/${bucket}
      mc anonymous set none ${ALIAS}/${bucket}
      echo -n '    访问策略：'
      mc anonymous get ${ALIAS}/${bucket}
    "
done

echo "==> 完成。现有 bucket 列表："
docker run --rm \
  --network "${MINIO_NETWORK}" \
  --entrypoint sh \
  -e "MC_HOST_${ALIAS}=${MC_HOST_VALUE}" \
  "${MC_IMAGE}" -c "mc ls ${ALIAS}"
