'use strict';
// ============================================================================
// DEPRECIATION-MONTHLY-TICK-0102 — ٢ يناير ٢٠٢٧
//   الإهلاك كان بيترحّل بزرار يدوي بس (assets.js:64). القاعدة الجديدة:
//   أول كل شهر يرحّل الشهر اللي قبله، ويعوّض الشهور الناقصة (قيد لكل شهر)،
//   idempotent، ويتخطى المقفول ماليًا، وفشل شهر مايوقفش الباقي.
// ============================================================================
const H = require('./_evharness').boot('deptick0102');
const D = H.D;
const DEP = require('../depreciation');
const DT = require('../depreciationtick');
const PL = require('../periodlock');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const now = D.now();
const entriesOf = (period) => { try { return D.db.prepare("SELECT id, ref FROM gl_entries WHERE source='depreciation' AND period=? AND coalesce(status,'')<>'void'").all(period); } catch (e) { return []; } };
const postedOf = (period) => { try { return D.db.prepare('SELECT * FROM dep_posted WHERE period=?').all(period); } catch (e) { return []; } };

// أصل واحد: ١٢٬٠٠٠ على ١٢ شهر من 2027-01 ⇒ ١٠٠٠ شهريًا
DEP.ensure();
DEP.addAsset({ code: 'FA-T1', name: 'عربية إهلاك', cost: 12000, months: 12, start_month: '2027-01', currency: 'EGP', created_at: now }, { username: 'qa' });

(async () => {
  // ---------- ١) الشهر المستهدف = مارس، والأصل بدأ يناير ⇒ ٣ قيود (واحد لكل شهر) ----------
  const r1 = DT.runOnce({ now: Date.UTC(2027, 3, 1, 12), user: { username: 'system' } });   // أبريل ⇒ مارس
  ok(r1.target === '2027-03', '١) الشهر المستهدف = الشهر اللي فات (٢٠٢٧-٠٣)', r1.target);
  ok(r1.posted === 3, '١ب) ٣ قيود مرحلة (يناير · فبراير · مارس)', { posted: r1.posted, periods: r1.periods });
  ok(entriesOf('2027-01').length === 1 && entriesOf('2027-02').length === 1 && entriesOf('2027-03').length === 1,
    '١ج) قيد لكل شهر لوحده (مش قيد مجمّع)', { j: entriesOf('2027-01').length, f: entriesOf('2027-02').length, m: entriesOf('2027-03').length });

  // ---------- ٢) نفس التشغيل تاني ⇒ صفر قيود جديدة ----------
  const r2 = DT.runOnce({ now: Date.UTC(2027, 3, 1, 12), user: { username: 'system' } });
  ok(r2.posted === 0, '٢) إعادة التشغيل ⇒ صفر قيود جديدة (idempotent)', r2.posted);
  ok(entriesOf('2027-03').length === 1, '٢ب) مفيش قيد مكرر لشهر مارس', entriesOf('2027-03').length);

  // ---------- ٣) شهر مقفول ماليًا ⇒ متخطّى ----------
  DEP.addAsset({ code: 'FA-T2', name: 'أصل قديم', cost: 6000, months: 12, start_month: '2026-12', currency: 'EGP', created_at: now }, { username: 'qa' });
  let lockOk = false;
  try { PL.ensure(); D.db.prepare("INSERT INTO period_locks(month,locked_by,locked_at) VALUES('2026-12','qa',?) ON CONFLICT(month) DO NOTHING").run(now); lockOk = true; } catch (e) { console.log('LOCK-ERR ' + e.message); }
  const r3 = DT.runOnce({ now: Date.UTC(2027, 1, 1, 12), user: { username: 'system' } });   // فبراير ⇒ يناير
  const sk = (r3.skipped || []).map((x) => x.period);
  ok(sk.indexOf('2026-12') >= 0 || !lockOk, '٣) الشهر المقفول ماليًا اتخطّى بسببه', { skipped: sk, lockOk });
  ok(entriesOf('2026-12').length === 0, '٣ب) مفيش قيد في الشهر المقفول', entriesOf('2026-12').length);

  // ---------- ٤) فشل شهر مايوقفش الباقي ----------
  const realPost = DEP.postMonth;
  let calls = 0;
  try {
    DEP.postMonth = function (period, u) { calls++; if (period === '2027-04') throw new Error('فشل مقصود للاختبار'); return realPost.call(DEP, period, u); };
    const r4 = DT.runOnce({ now: Date.UTC(2027, 5, 1, 12), user: { username: 'system' } });   // يونيو ⇒ مايو
    ok((r4.failed || []).some((x) => x.period === '2027-04'), '٤) فشل شهر بيتسجل في التقرير', r4.failed);
    const mayT1 = D.db.prepare("SELECT id FROM gl_entries WHERE source='depreciation' AND period='2027-05' AND ref LIKE 'DEP-FA-T1-%'").all();
    ok(mayT1.length === 1, '٤ب) الشهر اللي بعده اترحّل عادي للأصل (ماوقفش الباقي)', mayT1.length);
  } finally { DEP.postMonth = realPost; }

  // ---------- ٥) الشهر الحالي مش بيترحّل ----------
  const r5 = DT.runOnce({ now: Date.UTC(2027, 5, 15, 12), user: { username: 'system' } });   // يونيو ⇒ مايو، مش يونيو
  ok(r5.target === '2027-05', '٥) الشهر الجاري مش مستهدف (مايو مش يونيو)', r5.target);

  console.log('\nDEPRECIATION-MONTHLY-TICK-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
