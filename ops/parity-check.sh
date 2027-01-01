#!/bin/bash
# ops/parity-check.sh — مطابقة برود/تيست بعد النشر (بند محمد ٢٤ ديسمبر).
# يقارن: sha الشجرة · هاش الملفات · المخطط (جداول/أعمدة) · سلوك ٢٠ مسار · حياة الدخول · أعمدة وجداول النشرة.
# الخرج: PARITY: OK أو PARITY: DIFF + جدول الفرق. مفيش «تقريبًا».
set -u
PROD_DIR=${PROD_DIR:-/home/u203575446/domains/dashboard.diziel.app/hbuilds/current/nodejs}
TEST_DIR=${TEST_DIR:-/home/u203575446/domains/test.diziel.app/nodejs}
PROD_DB=${PROD_DB:-/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db}
TEST_DB=${TEST_DB:-/home/u203575446/domains/test.diziel.app/ops-data/app.db}
PROD_URL=${PROD_URL:-https://dashboard.diziel.app}
TEST_URL=${TEST_URL:-https://test.diziel.app}
DIFFS=0; row() { echo "$*"; DIFFS=$((DIFFS+1)); }
echo "== 1) sha =="
PS=$(git -C "$PROD_DIR" rev-parse HEAD 2>/dev/null); TS=$(git -C "$TEST_DIR" rev-parse HEAD 2>/dev/null)
echo "prod=$PS test=$TS"; [ "$PS" = "$TS" ] && echo "sha: match" || row "DIFF sha prod=$PS test=$TS"
echo "== 2) ملفات منشورة (md5) =="
( cd "$PROD_DIR" && git ls-files '*.js' '*.json' '*.css' '*.html' 2>/dev/null | grep -v '^node_modules/' | while read -r f; do [ -f "$f" ] && echo "$(md5sum "$f" | cut -d' ' -f1) $f"; done | sort -k2 ) > /tmp/par-prod.txt
( cd "$TEST_DIR" && git ls-files '*.js' '*.json' '*.css' '*.html' 2>/dev/null | grep -v '^node_modules/' | while read -r f; do [ -f "$f" ] && echo "$(md5sum "$f" | cut -d' ' -f1) $f"; done | sort -k2 ) > /tmp/par-test.txt
FD=$(diff /tmp/par-prod.txt /tmp/par-test.txt | grep -E '^[<>]' | awk '{print $3}' | sort -u)
FC=$(echo "$FD" | sed '/^$/d' | wc -l); echo "files differing: $FC"
[ "$FC" = 0 ] || { echo "$FD" | head -30; row "DIFF files=$FC"; }
echo "== 3) المخطط =="
q() { sqlite3 -readonly "$1" "SELECT m.name||'.'||p.name||'|'||p.type||'|'||ifnull(p.dflt_value,'NULL')||'|'||p.[notnull] FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%';" 2>/dev/null | sort; }
q "$PROD_DB" > /tmp/par-prod-schema.txt; q "$TEST_DB" > /tmp/par-test-schema.txt
SD=$(diff /tmp/par-prod-schema.txt /tmp/par-test-schema.txt | grep -E '^[<>]' | sed 's/^[<>] //' | sort -u)
SC=$(echo "$SD" | sed '/^$/d' | wc -l); echo "schema rows differing: $SC"
[ "$SC" = 0 ] || { echo "$SD" | head -30; row "DIFF schema=$SC"; }
echo "== 4) سلوك المسارات (GET) =="
for path in /api/health /api/meta /api/operations /api/offers /api/parties /api/trucks /api/users /api/expenses /api/invoices /api/settings /api/dashboard /api/kpis /api/documents /api/reports /api/partners /api/portal/home /api/partner/summary /api/tasks /api/drivers /api/attachments; do
  pc=$(curl -s -o /dev/null -m 8 -w '%{http_code}' "$PROD_URL$path"); tc=$(curl -s -o /dev/null -m 8 -w '%{http_code}' "$TEST_URL$path")
  [ "$pc" = "$tc" ] || row "DIFF route $path prod=$pc test=$tc"
done
echo "routes compared: 20"
echo "== 5) الدخول حي =="
pc=$(curl -s -o /dev/null -m 8 -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'x-requested-with: app' -d '{}' "$PROD_URL/api/login")
tc=$(curl -s -o /dev/null -m 8 -w '%{http_code}' -X POST -H 'Content-Type: application/json' -H 'x-requested-with: app' -d '{}' "$TEST_URL/api/login")
echo "login_endpoint prod=$pc test=$tc"; case "$pc" in 4*) ;; *) row "DIFF login endpoint prod=$pc";; esac; case "$tc" in 4*) ;; *) row "DIFF login endpoint test=$tc";; esac
echo "== 6) أعمدة وجداول النشرة =="
check() { local db=$1 label=$2; local miss=""
  for pair in "client_credits created_by" "client_credits refund_state" "client_credits remaining" "client_credits source_ref" "followups escalated_at" "followups reminded_at" "tasks sheet_item_no" "tasks assignee_type" "company_docs attachment_id" "company_docs created_at" "company_docs created_by" "company_docs issue" "company_docs owner_name" "company_docs category" "company_docs note" "company_docs updated_at" "company_docs updated_by"; do
    set -- $pair; n=$(sqlite3 -readonly "$db" "SELECT count(*) FROM pragma_table_info('$1') WHERE name='$2';" 2>/dev/null)
    [ "$n" = "1" ] || miss="$miss $1.$2"; done
  for t in terms_accept credit_acks client_credits company_docs followups tasks; do
    n=$(sqlite3 -readonly "$db" "SELECT count(*) FROM sqlite_master WHERE type='table' AND name='$t';" 2>/dev/null)
    [ "$n" = "1" ] || miss="$miss TABLE:$t"; done
  [ -z "$miss" ] && echo "$label: ok (17 cols + 6 tables)" || row "DIFF $label missing:$miss"; }
check "$PROD_DB" prod; check "$TEST_DB" test
echo
if [ "$DIFFS" = 0 ]; then echo "PARITY: OK"; exit 0; else echo "PARITY: DIFF ($DIFFS)"; exit 1; fi
