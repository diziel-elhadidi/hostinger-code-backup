#!/bin/bash
# ops/backup-tick.sh — 2026-12-21 (أمر main): سطر واحد للـCron Job في لوحة الاستضافة.
# بيقرا التوكن من ملف (مش مكتوب في اللوحة)، وبينادي الـendpoint، ومش بيطبع التوكن في أي لوج.
set -u
H=${HOME:-/home/u203575446}
DATA=${DATA_DIR:-$H/domains/dashboard.diziel.app/ops-data}
TOKF="$DATA/keys/tick.token"
LOGD="$H/domains/dashboard.diziel.app/ops/logs"
mkdir -p "$LOGD" 2>/dev/null
LOG="$LOGD/backup-tick.log"
[ -w "$LOGD" ] || LOG="$DATA/backup-tick.log"
note() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$LOG" 2>/dev/null; }
if [ ! -r "$TOKF" ]; then note "ERR token file not readable: $TOKF"; exit 1; fi
TOK=$(tr -d '\r\n' < "$TOKF")
if [ ${#TOK} -lt 32 ]; then note "ERR token too short (len=${#TOK})"; exit 1; fi
CODE=$(curl -s -m 60 -o /dev/null -w '%{http_code}' "https://dashboard.diziel.app/api/backup/tick?token=$TOK" 2>>"$LOG")
if [ "$CODE" != "200" ]; then note "ERR http=$CODE"; exit 1; fi
note "OK tick http=200"
exit 0
