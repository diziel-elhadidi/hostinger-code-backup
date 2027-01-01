#!/bin/sh
# ops/mig-verify-1226.sh <db> — فحص إلزامي بعد ترحيل ٢٠٢٦١٢٢٦ وقبل أي إقلاع (خطوة في أمر-٤٢٦).
#   بيقرا القاعدة نفسها mode=ro (صفر نسخ)، ولو أي أوبجكت ناقص بيطبع MIGRATION_VERIFY_FAILED <object> ويخرج 1.
#   الفحص = ٣١ أوبجكت: ١٨ جدول + ٤ indexes + ٩ أعمدة.
#   ٢٦ ديسمبر ٢٠٢٦ (أمر main): docs_gate_approved وlicense_alert_log اتضافوا (كانوا بيتعملوا وقت التشغيل بس).
DB="$1"; [ -z "$DB" ] && { echo "USAGE: mig-verify-1226.sh <db>"; exit 2; }
U="file:${DB}?mode=ro"
q() { sqlite3 "$U" "$1" 2>/dev/null; }
FAIL=0
chk() { v=$(q "$3"); if [ "$v" = "1" ]; then echo "OK $1 $2"; else echo "MIGRATION_VERIFY_FAILED $1:$2"; FAIL=1; fi; }
for t in payment_receipts payment_receipt_counters share_links client_employees docs_gate_approved license_alert_log comp_approvers comp_caps comp_policy conflict_declarations dash_stall_alerts gov_meetings gov_meeting_decisions inv_prospects investor_access partner_share_history profit_distributions quote_price_approvals; do
  chk table "$t" "SELECT COUNT(*)=1 FROM sqlite_master WHERE type='table' AND name='$t';"
done
for i in payment_receipts_client payment_receipts_status ix_share_links_op ix_client_employees_client; do
  chk index "$i" "SELECT COUNT(*)=1 FROM sqlite_master WHERE type='index' AND name='$i';"
done
for c in operations.dwell_system operations.dwell_fee_review operations.dwell_fee_approved_egp operations.dwell_fee_approved_by operations.dwell_fee_approved_at supplier_change_requests.decision_note trucks.trailer_plate trucks.trailer_exp owner_pay_accounts.approved_by2; do
  tb=${c%%.*}; co=${c#*.}
  chk column "$c" "SELECT COUNT(*)=1 FROM pragma_table_info('$tb') WHERE name='$co';"
done
[ $FAIL -eq 0 ] && echo "MIGRATION_VERIFY_OK"
exit $FAIL
