#!/bin/sh
set -eu

: "${MINIO_ACCESS_KEY:?MINIO_ACCESS_KEY is required}"
: "${MINIO_SECRET_KEY:?MINIO_SECRET_KEY is required}"
MEDIA_CARD_BACKGROUND_BUCKET="${MEDIA_CARD_BACKGROUND_BUCKET:-youth-memory-card-background}"
case "${MEDIA_CARD_BACKGROUND_BUCKET}" in
  *[!a-z0-9-]*|-*|*-|youth-memory-avatar|youth-memory-memories|youth-memory-site|youth-memory-temp) exit 2 ;;
esac
if [ "${#MEDIA_CARD_BACKGROUND_BUCKET}" -lt 3 ] || [ "${#MEDIA_CARD_BACKGROUND_BUCKET}" -gt 63 ]; then
  exit 2
fi

action="${1:-}"
backup_root="${2:-/backup}"
label="${3:-}"
case "${action}" in backup|restore|inventory|marker-put|marker-exists) ;;
  *) printf '%s\n' 'Usage: recovery-transfer.sh backup|restore|inventory|marker-put|marker-exists /backup [safe-label]' >&2; exit 2 ;;
esac
case "${backup_root}" in /backup|/backup/*) ;;
  *) printf '%s\n' 'Recovery backup path must be under /backup.' >&2; exit 2 ;;
esac

umask 077
export MC_HOST_recovery="http://${MINIO_ACCESS_KEY}:${MINIO_SECRET_KEY}@minio:9000"
buckets="youth-memory-avatar ${MEDIA_CARD_BACKGROUND_BUCKET} youth-memory-memories youth-memory-site youth-memory-temp"
metadata_file="${backup_root}/metadata.jsonl"

if [ "${action}" = 'backup' ]; then
  mkdir -p "${backup_root}/objects"
  : > "${metadata_file}"
  chmod 600 "${metadata_file}"
  for bucket in ${buckets}; do
    mkdir -p "${backup_root}/objects/${bucket}"
    # --preserve carries content type and user metadata; the private stat
    # manifest independently records object key, size and contentType for the
    # restore verifier without placing any of them in the public report.
    mc mirror --quiet --overwrite --preserve "recovery/${bucket}" "${backup_root}/objects/${bucket}"
    mc find "recovery/${bucket}" --exec "mc stat --json {}" >> "${metadata_file}"
  done
  # umask keeps the container-created tree private; the host orchestrator
  # recursively normalizes backup file modes after this transfer succeeds.
elif [ "${action}" = 'restore' ]; then
  test -f "${metadata_file}"
  for bucket in ${buckets}; do
    mc mb --quiet --ignore-existing "recovery/${bucket}"
    mc anonymous set none "recovery/${bucket}" >/dev/null
    mc mirror --quiet --overwrite --preserve "${backup_root}/objects/${bucket}" "recovery/${bucket}"
  done
elif [ "${action}" = 'inventory' ]; then
  case "${label}" in [a-z0-9][a-z0-9-]*) ;;
    *) exit 2 ;;
  esac
  diagnostics="${backup_root}/diagnostics"
  mkdir -p "${diagnostics}"
  inventory_file="${diagnostics}/${label}-inventory.jsonl"
  metadata_snapshot="${diagnostics}/${label}-metadata.jsonl"
  : > "${inventory_file}"
  : > "${metadata_snapshot}"
  chmod 600 "${inventory_file}" "${metadata_snapshot}"
  for bucket in ${buckets}; do
    mc ls --recursive --json "recovery/${bucket}" >> "${inventory_file}"
    mc find "recovery/${bucket}" --exec "mc stat --json {}" >> "${metadata_snapshot}"
  done
elif [ "${action}" = 'marker-put' ]; then
  marker='/tmp/recovery-post-backup-marker'
  : > "${marker}"
  chmod 600 "${marker}"
  mc cp --quiet --attr 'Content-Type=text/plain' "${marker}" 'recovery/youth-memory-temp/recovery-post-backup-marker'
  rm -f "${marker}"
else
  marker_target='recovery/youth-memory-temp/recovery-post-backup-marker'
  marker_capture_end='__YM_RECOVERY_MC_CAPTURE_END__'
  marker_missing_record='{"status":"error","error":{"message":"Unable to stat `recovery/youth-memory-temp/recovery-post-backup-marker`.","cause":{"message":"Object does not exist","error":{}},"type":"fatal"}}'
  marker_output=''
  if marker_output="$(
    marker_status=0
    mc stat --json "${marker_target}" 2>&1 || marker_status=$?
    printf '%s' "${marker_capture_end}"
    exit "${marker_status}"
  )"; then
    printf '%s\n' 'PRESENT'
  else
    marker_expected_output="${marker_missing_record}
${marker_capture_end}"
    if [ "${marker_output}" = "${marker_expected_output}" ]; then
      printf '%s\n' 'ABSENT'
    else
      unset marker_target marker_capture_end marker_missing_record marker_output marker_expected_output
      exit 1
    fi
  fi
  unset marker_target marker_capture_end marker_missing_record marker_output
  unset marker_expected_output 2>/dev/null || true
fi

unset MC_HOST_recovery MINIO_ACCESS_KEY MINIO_SECRET_KEY
