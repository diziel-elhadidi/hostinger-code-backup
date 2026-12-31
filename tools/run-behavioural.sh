#!/usr/bin/env bash
# run-behavioural.sh — يشغّل الـ١٣٣ تيست السلوكي، كل واحد في DATA_DIR معزول
# الاستخدام:  bash tools/run-behavioural.sh [ملف-النتائج.tsv]
# بيتطلّب نسخة كاملة من الريبو (git archive أو clone) + node 20+
# المصدر: verdicts-FINAL-992 (الحزم كلها) — التيستات اللي دليلها سلوكي مش نصي
set -u
OUT="${1:-behavioural-results.tsv}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
printf 'file\tstatus\texit_code\tok\tfail\tduration_s\tsha\n' > "$OUT"
SHA="$(git -C "$ROOT" rev-parse --short=10 HEAD 2>/dev/null || echo unknown)"
pass=0; failed=0; errored=0
run_one() {
  t="$1"; f="$ROOT/$t"
  if [ ! -f "$f" ]; then printf '%s\tMISSING\t-\t-\t-\t-\t%s\n' "$t" "$SHA" >> "$OUT"; errored=$((errored+1)); return; fi
  D="$(mktemp -d /tmp/dz-beh-XXXXXX)"; start=$(date +%s)
  out="$(cd "$ROOT" && DATA_DIR="$D" NODE_ENV=test COOKIE_SECURE=0 DIZIEL_BREAKGLASS=1 \
        BOOTFP_STORE="$D/bootfp.json" timeout 120 node "$t" 2>&1)"; rc=$?
  dur=$(( $(date +%s) - start ))
  okn=$(printf '%s\n' "$out" | grep -cE '✓|(^| )ok |PASS ')
  badn=$(printf '%s\n' "$out" | grep -cE '✗|(^| )x |FAIL ')
  if [ $rc -eq 0 ]; then st=PASS; pass=$((pass+1))
  elif [ $rc -eq 124 ]; then st=TIMEOUT; errored=$((errored+1))
  else st=FAIL; failed=$((failed+1)); fi
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$t" "$st" "$rc" "$okn" "$badn" "$dur" "$SHA" >> "$OUT"
  if [ "$st" != PASS ]; then echo "---- $t ($st rc=$rc)" >> "${OUT%.tsv}.log"; printf '%s\n' "$out" | tail -40 >> "${OUT%.tsv}.log"; fi
  rm -rf "$D"
}
while IFS= read -r t; do [ -z "$t" ] && continue; run_one "$t"; done <<'LIST'
test/uj-score-01-3-sharp.test.js
test/uj-core-02-archive-1229.test.js
test/uj-ar-01-sharp.test.js
test/uj-ar-04.test.cjs
test/orgteam-rolekeys-sharp.test.js
test/health-fresh-sharp.test.js
test/ujv-health-false-down.test.cjs
test/ujv-health-orphans-details.test.cjs
test/uj-it-3.test.cjs
test/manifest-404.test.js
test/uj-err-01-client-errors-portal.test.js
test/paylink-wallet-gate-409.test.js
test/ui-018-agent-drivers-sql.test.js
test/uj-install-invoice.test.js
test/uj-docs-02-delete-locked.test.cjs
test/sec-reviewer-gate-bypass-code.test.js
test/uj-gate-query-fail.test.js
test/alert-throttle-hourly.test.js
test/health-orphans-ignores-disabled.test.js
test/test-env-dir-naming.test.cjs
test/dept-plan-alert.test.js
test/price-mode-branch-on-label.test.js
test/uj-claim-01.test.cjs
test/prod-home-canonical.test.js
test/uj-ct-09-sharp.test.js
test/prod-static-legal-bypass-sharp.test.js
test/uj-drill-cleanup.test.js
test/migrations-unguarded-alter-28.test.js
test/vaultgate-raw-token.test.js
test/prod-trailing-slash.test.js
test/uj-chat-orphans.test.js
test/backup-silent-source-skip.test.cjs
test/uj-notif-sos.test.js
test/uj-fin-audit-schema.test.js
test/account-delete-audit-scrub.test.js
test/claims-500-staging.test.js
test/trip-split-875.test.js
test/notiftypes.test.cjs
test/g4-UI-145.test.js
test/uj-i18n-8-sharp.test.js
test/uj-i18n-5-sharp.test.js
test/g4-UJ-PRV-2.test.js
test/uj-sc-08-lockouts.test.cjs
test/price-reason-not-saved.test.js
test/infra-migrate-notif-audit-wired.test.js
test/wb-05-client-phones.test.cjs
test/radar-returning-empty.test.js
test/radar-stale-as-old.test.js
test/radar-stale-not-available.test.js
test/guards-fail-closed.test.js
test/daily-plan.test.js
test/uj-close-05-2-settle-gate.test.js
test/collect-guard-fail-closed.named.test.cjs
test/BOL-PRINT-OVERLAP.test.js
test/uj-cp-3.test.js
test/uj-cp-1.test.js
test/uj-cp11-claims-monthly.test.js
test/uj-cp-2.test.js
test/uj-rp-11.test.cjs
test/wb-07-agent-phones.test.js
test/11b-def-radar-01.test.js
test/uj-exp-01-3.test.cjs
test/uj-score-03-2-sharp.test.js
test/uj-score-03-1-sharp.test.js
test/uj-close-03-1-print-gate.test.cjs
test/uj-disp-10-1.test.cjs
test/uj-disp-11-2.test.js
test/uj-disp-11-6.test.cjs
test/ujv-split-below-supplier.test.cjs
test/uj-price-11-sharp.test.js
test/uj-rf-1-1-sharp.test.js
test/uj-seo-5-sharp.test.js
test/g4-UI-198.test.js
test/uj-rp-2-deficit-ratio.test.cjs
test/uj-rp-9-monthly-report.test.cjs
test/uj-exp-04-1-sharp.test.js
test/uj-exp-04-3-sharp.test.js
test/uj-exp-04-2-sharp.test.js
test/split-order-1228.test.js
test/uj-sls-10-sharp.test.js
test/TERMS-ACCEPT-RECORD-V1.test.js
test/radar-animated.test.js
test/cargo-free-text.test.js
test/uj-haz-01-hazardous-behavior.test.js
test/g3a-SIGNUP-500-ACTIVATION.test.js
test/g4-UI-302.test.js
test/PORTAL-ACCOUNT-NOT-LINKED-DEADEND.test.js
test/CLIENT-SUSPENDED-MSG-WRONG-AUDIENCE.test.js
test/CLIENT-NEW-ACCOUNT-AUTOSUSPENDED.test.js
test/entry-04.test.js
test/uj-gv-2-sharp.test.js
test/uj-gv-8-sharp.test.js
test/uj-gv-1-sharp.test.js
test/uj-ptn-7-sharp.test.js
test/uj-ptn-8-sharp.test.js
test/uj-ptn-3-sharp.test.js
test/uj-mgr-2.test.js
test/uj-mgr-8.test.js
test/uj-mgr-6.test.js
test/uj-inv-3.test.js
test/uj-hr-4.test.js
test/uj-org-5-2.test.js
test/client-docs-gate-partial-code.test.js
test/old-client-terms-first-login.test.js
test/paysched-one-base.behavior.test.js
test/trip-diversion-price-review.test.cjs
test/partial-payment-rejected.test.cjs
test/vat-no-hidden-anywhere.test.js
test/paygate-exempt-list-sharp.test.js
test/11b-owner-lock-zero-amount.test.js
test/journal-inv-of-silent.test.js
test/gate-1225-offerpayterms.test.js
test/BOL-VAT-SWITCH.test.js
test/vat-per-bol-question.test.js
test/uj-pay07-3-provider-statement.test.js
test/uj-dep-26-move-gate.test.js
test/CLIENT-BELL-NOTIFS.test.js
test/client-notif-prefs.test.js
test/agent-daily-cap-not-enforced.test.js
test/ujv-rc-price.test.cjs
test/uj-ref-tariff-store.test.cjs
test/uj-commission-base.test.js
test/perms17-agentwa-agent-log.test.js
test/perms17-doc-approval-single-source.test.js
test/perms17-insure-renewals-owner.test.js
test/perms17-maint-orders-owner.test.js
test/perms17-roadexp-driver-trip.test.js
test/perms17-truckmaint-session.test.js
test/perms17-truckmoney-freight-side.test.js
test/perms17-workorder-owner.test.js
test/perms17-workshop-quotes-owner.test.js
test/TRIP-MULTIPLE-ACTIVE-PER-TRUCK.test.cjs
test/OFFER-ONE-TRIP-ONLY.test.cjs
LIST
echo "PASS=$pass FAIL=$failed ERROR/TIMEOUT=$errored  ⇒ $OUT"
