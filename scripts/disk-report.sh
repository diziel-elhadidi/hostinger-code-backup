#!/usr/bin/env bash
# scripts/disk-report.sh — قياس يومي: بايتات الهوم + عدد snapshots النشر + أكبر ٣ مجلدات.
# لو عدّى ٨٨ جيجا بيكتب إنذار في ops-data/disk-alert.txt (main بيقراه، مش محمد).
set -u
HOME_DIR="${HOME_DIR:-/home/u203575446}"
OUT="${OUT:-$HOME_DIR/domains/dashboard.diziel.app/ops-data/disk-report.log}"
ALERT="${ALERT:-$HOME_DIR/domains/dashboard.diziel.app/ops-data/disk-alert.txt}"
LIMIT_GB="${LIMIT_GB:-88}"
SNAP="${SNAP:-$HOME_DIR/private-backups-diziel/deploys}"
BYTES=$(du -sb --max-depth=0 "$HOME_DIR" 2>/dev/null | awk '{print $1}')
[ -z "${BYTES:-}" ] && { echo "$(date -u +%FT%TZ) ERROR قياس فشل" >> "$OUT"; exit 1; }
GIB=$(awk -v b="$BYTES" 'BEGIN{printf "%.2f", b/1073741824}')
SNAPS=$(find "$SNAP" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | wc -l)
TOP3=$(du -sh "$HOME_DIR"/* 2>/dev/null | sort -h | tail -3 | awk '{printf "%s=%s ", $2, $1}')
echo "$(date -u +%FT%TZ) home_gib=$GIB snapshots=$SNAPS top3=$TOP3" >> "$OUT"
if awk -v g="$GIB" -v l="$LIMIT_GB" 'BEGIN{exit !(g>l)}'; then
  echo "$(date -u +%FT%TZ) ALERT home_gib=$GIB limit=$LIMIT_GB snapshots=$SNAPS top3=$TOP3" >> "$ALERT"
  echo "ALERT $GIB GiB > $LIMIT_GB GiB"
else
  echo "OK $GIB GiB"
fi
