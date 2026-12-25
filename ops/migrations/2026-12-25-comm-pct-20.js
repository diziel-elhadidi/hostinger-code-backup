'use strict';
// ops/migrations/2026-12-25-comm-pct-20.js — ترحيل عمولة ديزل ٢٠٪ والوكيل ٢٪ على الإعدادات المخزّنة.
//   ليه: الكود بقى DEFAULT_COMM_PCT=0.20 وDEFAULT_AGENT_PCT=0.02، بس الإعدادات المخزّنة على برود
//   (settings.pricing.sales_layer.cases) فيها القيم القديمة 12/5/3 — والـpricelayer بيقرا المخزّن
//   قبل الافتراضي، فالـ٢٠٪ مش هتشتغل من غير الترحيل ده.
//   الاستخدام:  node ops/migrations/2026-12-25-comm-pct-20.js            (معاينة فقط — مفيش كتابة)
//               node ops/migrations/2026-12-25-comm-pct-20.js --apply     (يكتب)
//   آمن: بيحتفظ بنسخة من القيمة القديمة في settings.__backup_pricing_before_comm20 ويسجل في التدقيق.
const D = require('../../db');
// قرار محمد ٢٥ ديسمبر ٢٥٦٢٧١٧٦٧: الإداري ٣٪ على السعر + الخدمة، والعمولة ٢٠٪، والوكيل ٢٪.
// الإداري داخل الترحيل عن قصد: برود مخزّن ١٢٪، ومن غيره العميل بيدفع ١٣٬٦٦٤ بدل ١٢٬٥٦٦ (فرق ١٬٠٩٨ على كل نقلة).
const WANT = { admin_pct: 0.03, comm_pct: 0.20, agent_pct: 0.02 };

function plan(cur) {
  const sl = (cur && cur.sales_layer) || {};
  const cases = sl.cases || {};
  const changes = [];
  for (const k of Object.keys(cases)) {
    const c = cases[k] || {};
    for (const f of Object.keys(WANT)) {
      if (Number(c[f]) !== WANT[f]) changes.push({ case: k, field: f, from: c[f] == null ? null : Number(c[f]), to: WANT[f] });
    }
  }
  return changes;
}

function apply(cur, changes) {
  const next = JSON.parse(JSON.stringify(cur || {}));
  next.sales_layer = next.sales_layer || {};
  next.sales_layer.cases = next.sales_layer.cases || {};
  for (const ch of changes) { next.sales_layer.cases[ch.case] = next.sales_layer.cases[ch.case] || {}; next.sales_layer.cases[ch.case][ch.field] = ch.to; }
  return next;
}

function run(opts) {
  const apply_ = !!(opts && opts.apply);
  let raw = null;
  try { raw = D.db.prepare("SELECT v FROM settings WHERE k='pricing'").get(); } catch (e) { raw = null; }
  if (!raw || !raw.v) return { ok: false, reason: 'مفيش إعداد pricing مخزّن', changes: [] };
  let cur; try { cur = JSON.parse(raw.v); } catch (e) { return { ok: false, reason: 'إعداد pricing مش JSON صالح', changes: [] }; }
  const changes = plan(cur);
  if (!changes.length) return { ok: true, applied: false, changes: [], note: 'القيم مطابقة — مفيش ترحيل مطلوب' };
  if (!apply_) return { ok: true, applied: false, dry_run: true, changes };
  const next = apply(cur, changes);
  try { D.setSetting('__backup_pricing_before_comm20', cur); } catch (e) {}
  D.setSetting('pricing', next);
  try { D.audit('migration', 'pricing_comm_pct_20', 'settings', 'pricing', { changes, decision: 'قرار محمد ٢٥ ديسمبر ٢٠٢٦ — عمولة ديزل ٢٠٪ والوكيل ٢٪' }); } catch (e) {}
  return { ok: true, applied: true, changes };
}

module.exports = { run, plan, apply, WANT };

if (require.main === module) {
  const r = run({ apply: process.argv.includes('--apply') });
  console.log(JSON.stringify(r, null, 2));
  process.exit(r.ok ? 0 : 1);
}
