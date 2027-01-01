'use strict';
// ============================================================================
// LEDGER-MONTH-AND-TAX-END-1229 — تلات عيوب فلوس على برود (main ١:١٦ص ٢٩ ديسمبر).
//   ١) `?month=2026-11` في `/api/ledger` كان **بيتجاهَل**: `ledgerexport.rows(q)` مكانش بيقرا
//      `month` خالص، فالفلاتر بترجع كل الصفوف. بقى `substr(date,1,7)=?`.
//   ٢) `?month=2026-13` كان بيرجّع ٢٠٠ لأن محدش بيتحقق. بقى ٤٠٠ `LEDGER_MONTH_INVALID`.
//   ٣) `/api/tax/by-party` كان بيبني تاريخ نهاية مستحيل: `taxclients.js` بيحط `mo + '-31'`
//      ⇒ نوفمبر 2026-11-31 وفبراير 2026-02-31. بقى آخر يوم حقيقي (نوفمبر ٣٠ · فبراير ٢٨ · فبراير كبيسة ٢٩).
//   الأرقام باليد: 2026-11 ⇒ 30 يومًا · 2026-02 ⇒ 28 · 2026-04 ⇒ 30 · 2026-12 ⇒ 31 · 2028-02 ⇒ 29.
//   node test/ledger-month-and-tax-end-1229.test.js
// ============================================================================
const H = require('./_evharness').boot('ledmonth');
const _ok0 = H.ok.bind(H);
const ok = (c, l, x) => _ok0(c, 'LEDGER-MONTH-AND-TAX-END: ' + l, x);
const LE = require('../ledgerexport');
const TC = require('../taxclients');
const q = (s) => new URLSearchParams(s);

// ── ١) فلتر الشهر بقى بيتطبّق فعلًا ─────────────────────────────────────────
const m11 = LE.rows(q('month=2026-11'));
ok(/substr\(date,1,7\)=\?/.test(m11.where), '١) فلتر الشهر داخل الـWHERE (مش متجاهَل)', m11.where);
ok(m11.a.length === 1 && m11.a[0] === '2026-11', '٢) قيمة الشهر ممرّرة كبارامتر (مفيش حقن نصي)', m11.a);
const none = LE.rows(q(''));
ok(none.where === '', '٣) من غير شهر: مفيش فلتر (السلوك القديم زي ما هو)', none.where);
const both = LE.rows(q('month=2026-11&from=2026-11-05'));
ok(/substr\(date,1,7\)=\?/.test(both.where) && /substr\(date,1,10\)>=\?/.test(both.where), '٤) الشهر + from بيتجمعوا (مش واحد بيلغي التاني)', both.where);

// ── ٢) تحقق الشهر: ٤٠٠ مش ٢٠٠ ───────────────────────────────────────────────
for (const bad of ['2026-13', '2026-00', '2026-1', 'abcd', '2026-12-01']) {
  let st = null, code = null;
  try { LE.rows(q('month=' + bad)); } catch (e) { st = e.status; code = e.code; }
  ok(st === 400 && code === 'LEDGER_MONTH_INVALID', '٥) شهر غلط «' + bad + '» ⇒ ٤٠٠ LEDGER_MONTH_INVALID', { st: st, code: code });
}
let okSt = null;
try { LE.rows(q('month=2026-12')); okSt = 200; } catch (e) { okSt = e.status; }
ok(okSt === 200, '٦) شهر صحيح 2026-12 بيعدي', okSt);

// ── ٣) نهاية الشهر في تقرير الضريبة: آخر يوم حقيقي ──────────────────────────
const CASES = [['2026-11', '2026-11-30'], ['2026-02', '2026-02-28'], ['2026-04', '2026-04-30'], ['2026-12', '2026-12-31'], ['2028-02', '2028-02-29']];
for (const [m, want] of CASES) {
  const r = TC.byParty('EGP', m, {});
  ok(r.to === want, '٧) ' + m + ' ⇒ نهاية ' + want + ' (مش -31 مستحيل)', r.to);
  ok(r.from === m + '-01', '٨) ' + m + ' ⇒ البداية ' + m + '-01', r.from);
}
// الضابط: '-31' مش آخر يوم في نوفمبر ولا فبراير — وده اللي كان بيطلع في التقرير.
//   (V8 بيلفّ التاريخ الزايد للشهر اللي بعده، فمينفعش نعتمد على Invalid Date — بنقارن بأيام التقويم.)
const daysIn = (m) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 0)).getUTCDate();
ok(daysIn('2026-11') === 30 && daysIn('2026-02') === 28, '٩) الضابط: نوفمبر ٣٠ يوم وفبراير ٢٨ — مش ٣١', { nov: daysIn('2026-11'), feb: daysIn('2026-02') });
ok('2026-11-31' > '2026-11-' + String(daysIn('2026-11')).padStart(2, '0'), '١٠) الضابط: النص القديم «2026-11-31» بعد آخر يوم حقيقي — تاريخ مستحيل كان بيتكتب في التقرير', null);

H.done();
