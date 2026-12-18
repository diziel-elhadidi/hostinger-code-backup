#!/usr/bin/env bash
# 2026-12-18: سجل الرفع يبقى في الشجرة كمان. append-only. فشل الـcommit مايفشّلش الرفعة.
set -u
SHA="${1:-}"; TARGET="${2:-prod}"; REASON="${3:-}"
[ -z "$SHA" ] && exit 2
LOG=/home/u203575446/private-backups-diziel/deploy.log
REPO="$(cd "$(dirname "$0")/.." && pwd)"
F="$REPO/ops/reports/deploy-log.md"
mkdir -p "$(dirname "$F")"
[ -f "$F" ] || printf '# سجل الرفع (append-only)\n\n| UTC | target | sha | reason |\n|---|---|---|---|\n' > "$F"
NOW=$(date -u +%Y-%m-%dT%H:%M:%SZ)
printf '| %s | %s | %s | %s |\n' "$NOW" "$TARGET" "$SHA" "$(printf '%s' "$REASON" | tr '\n|' '  ')" >> "$F"
cd "$REPO" || exit 0
if git add ops/reports/deploy-log.md >/dev/null 2>&1 && git commit -q -m "deploy log: $SHA" >/dev/null 2>&1; then
  if git push -q origin HEAD:colloquial-v3 >/dev/null 2>&1; then echo "$NOW LOG_IN_TREE $SHA" >> "$LOG"; else echo "$NOW LOG_COMMIT_FAILED $SHA push" >> "$LOG"; fi
else
  echo "$NOW LOG_COMMIT_FAILED $SHA commit" >> "$LOG"
fi
exit 0
