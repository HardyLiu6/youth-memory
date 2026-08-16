#!/bin/sh
set -eu

: "${MINIO_ACCESS_KEY:?MINIO_ACCESS_KEY is required}"
: "${MINIO_SECRET_KEY:?MINIO_SECRET_KEY is required}"

export MC_HOST_acceptance="http://${MINIO_ACCESS_KEY}:${MINIO_SECRET_KEY}@minio:9000"

if [ "${1:-init}" = "verify" ]; then
  bucket="${2:-}"
  case "${bucket}" in
    youth-memory-avatar|youth-memory-card-background|youth-memory-memories|youth-memory-site|youth-memory-temp) ;;
    *) printf '%s\n' 'Invalid acceptance bucket.' >&2; exit 2 ;;
  esac
  mc stat "acceptance/${bucket}" >/dev/null
  policy="$(mc anonymous get "acceptance/${bucket}")"
  case "${policy}" in
    *private*|*none*) ;;
    *) printf '%s\n' 'Acceptance bucket is not private.' >&2; exit 1 ;;
  esac
  unset MC_HOST_acceptance MINIO_ACCESS_KEY MINIO_SECRET_KEY policy
  printf '%s\n' 'Acceptance bucket exists and is private.'
  exit 0
fi

for bucket in youth-memory-avatar youth-memory-card-background youth-memory-memories youth-memory-site youth-memory-temp; do
  mc mb --quiet --ignore-existing "acceptance/${bucket}"
  mc anonymous set none "acceptance/${bucket}" >/dev/null
done

unset MC_HOST_acceptance MINIO_ACCESS_KEY MINIO_SECRET_KEY
printf '%s\n' 'Acceptance MinIO buckets are ready and private.'
