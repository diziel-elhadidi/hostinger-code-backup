#!/bin/bash
# scripts/stamp-deploy.sh — ٢٠٢٦-١٢-٣٠ (أمر main): دليل النسخة لازم يبقى حقيقي.
#   المشكلة: /api/health بياخد الـsha من `git rev-parse HEAD` جوه شجرة النشر. النسخ اليدوي
#   (زي نقل شجرة فرع على التيست) مابيحركش HEAD، فالصحة بتفضل تقول sha قديم — دليل كاذب.
#   الحل: النشر بيكتب sha المصدر في hbuilds/.deployed_commit، والصحة بتقراه الأول.
# الاستخدام (من جوه شجرة النشر الحية):
#   bash scripts/stamp-deploy.sh /path/to/source-worktree
set -u
SRC=${1:-}
[ -n "$SRC" ] || { echo "لازم مسار شجرة المصدر: scripts/stamp-deploy.sh <worktree>"; exit 2; }
SHA=$(git -C "$SRC" rev-parse HEAD 2>/dev/null) || { echo "مش قادر أقرا HEAD من $SRC"; exit 2; }
[ ${#SHA} -eq 40 ] || { echo "sha غير صالح: $SHA"; exit 2; }
HERE=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$HERE/hbuilds"
printf '%s\n' "$SHA" > "$HERE/hbuilds/.deployed_commit"
printf '%s\n' "$SHA" > "$HERE/hbuilds/.deployed-commit"
printf '%s\n' "$SHA" > "$HERE/hbuilds/.deployed_sha"
echo "stamped $HERE/hbuilds with $SHA"
