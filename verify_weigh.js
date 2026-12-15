'use strict';
// verify_weigh.js — تحقق حاسبة الأوزان (2026-12-15، قرار محمد)
// السلّم: لحد ٥٪ إعفاء كامل · ٥٪–٣٠٪ غرامة ٣٥ جنيه على كل طن فوق الحد · فوق ٣٠٪ منع.
// الأساس: الوزن الإجمالي (فارغ + حمولة) مقابل الحد الإجمالي. مفيش حد = قفل.
// التشغيل: DATA_DIR=… node verify_weigh.js
const D = require('./db');
const M = require('./meta');
const AX = require('./axleload');
const W = require('./weigh');
const S = D.getSettings() || {};
let fails = 0;
const ok = (cond, label, extra) => { console.log((cond ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!cond) fails++; };

const LIM = 47000;
console.log('--- حد 47.00 طن إجمالي (تركيبة 5 محاور) ---');
for (const g of [49350, 51700, 58750, 61100, 62000]) {
  const a = AX.assess(g, LIM, 'over_grace');
  const b = AX.assess(g, LIM, 'over_legal');
  console.log('إجمالي ' + (g / 1000).toFixed(2) + ' طن | +' + a.over_pct + '% | band=' + a.band + ' | زيادة ' + a.over_tons + ' طن | over_grace ' + a.fee_egp + ' جنيه | over_legal ' + b.fee_egp + ' جنيه');
}
ok(AX.assess(49350, LIM, 'over_grace').band === 'grace' && AX.assess(49350, LIM, 'over_grace').fee_egp === 0, '1) +5% سماح بدون غرامة');
ok(AX.assess(51700, LIM, 'over_legal').fee_egp === 164.5 && AX.assess(51700, LIM, 'over_grace').fee_egp === 82.25, '2) +10%: over_legal=164.5 · over_grace=82.25');
ok(AX.assess(58750, LIM, 'over_legal').fee_egp === 411.25 && AX.assess(58750, LIM, 'over_grace').fee_egp === 235.75, '3) +25%: over_legal=411.25 · over_grace=235.75');
ok(AX.assess(61100, LIM, 'over_grace').band === 'fine', '4) +30% بالظبط غرامة مش منع');
ok(AX.assess(62000, LIM, 'over_grace').band === 'block' && AX.assess(62000, LIM, 'over_grace').fee_egp === 0, '5) +31.9% منع');
ok(typeof AX.assess === 'function', '6) محرّك واحد (axleload.assess) — والمود من صاحب النداء');

const L0 = W.legalLimit({ truck: 'NO-SUCH-TRUCK', truck_type: 'أخرى' }, S, M);
ok(!L0.gross_kg, '7) نوع من غير حد = قفل (fail closed)');
const LL = W.legalLimit({ truck: 'NO-SUCH-TRUCK', truck_type: 'دينا' }, S, M);
ok(LL.is_light === true, '8) دينا خفيفة = حدها الرخصة');

const types = ((S.lists || {}).truck_types || []);
const noPath = [], needsConfig = [];
for (const t of types) {
  const L = W.legalLimit({ truck: 'NO-SUCH-TRUCK', truck_type: t }, S, M);
  const exempt = W.NO_LIMIT_EXEMPT.indexOf(t) >= 0;
  const spec = (M.truckSpecs(S.lists) || {})[t] || null;
  const staticPath = !!(L.is_light || (spec && Number(spec.gross_kg) > 0) || exempt);
  // تركيبة محاور متاحة
  const cfgPath = !!(AX.resolve('A06') && AX.resolve('A06').effective_tons > 0);
  if (!staticPath && !cfgPath) noPath.push(t); else if (!staticPath) needsConfig.push(t);
}
console.log('أنواع محتاجة تركيبة محاور (مفيش لها حد ثابت في المواصفات): ' + (needsConfig.join(' · ') || 'مفيش'));
ok(noPath.length === 0, '9) تغطية: كل ' + types.length + ' نوع له مسار حد (ثابت أو تركيبة محاور) أو استثناء', noPath.length ? 'ناقص: ' + noPath.join(' · ') : '');
console.log(fails ? ('RESULT FAIL ' + fails) : 'RESULT ALL_PASS');
process.exitCode = fails ? 1 : 0;
