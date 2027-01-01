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
  const a = AX.assess(g, LIM);
  console.log('إجمالي ' + (g / 1000).toFixed(2) + ' طن | +' + a.over_pct + '% | band=' + a.band + ' | زيادة ' + a.over_tons + ' طن | غرامة ' + a.fee_egp + ' جنيه');
}
ok(AX.assess(49350, LIM).band === 'grace' && AX.assess(49350, LIM).fee_egp === 0, '1) +5% إعفاء كامل — غرامة صفر');
ok(AX.assess(51700, LIM).fee_egp === 164.5, '2) +10%: كل الزيادة 4.7×35=164.5');
ok(AX.assess(58750, LIM).fee_egp === 411.25, '3) +25%: 11.75×35=411.25');
ok(AX.assess(61100, LIM).band === 'fine' && AX.assess(61100, LIM).fee_egp === 493.5, '4) +30% بالظبط: 14.1×35=493.5 — غرامة مش منع');
ok(AX.assess(62000, LIM).band === 'block' && AX.assess(62000, LIM).fee_egp === 0, '5) +31.9% منع');
ok(AX.fineBaseMode() === 'over_legal', '6) محرّك واحد وأساس واحد: over_legal');

const L0 = W.legalLimit({ truck: 'NO-SUCH-TRUCK', truck_type: 'أخرى' }, S, M);
ok(!L0.gross_kg, '7) نوع من غير حد = قفل (fail closed)');
const LL = W.legalLimit({ truck: 'NO-SUCH-TRUCK', truck_type: 'نقل ربع' }, S, M);
ok(LL.is_light === true, '8) نقل ربع خفيفة = حدها الرخصة');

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

ok(W.typeCovered('تريلا ستارة', S) === true, '10) نوع معروف (تريلا ستارة) = له مسار حد');
ok(W.typeCovered('أخرى', S) === false && W.typeCovered('نوع مجهول', S) === false, '11) نوع مجهول/أخرى = قفل (عيب كود)');
ok(typeof AX.coverage === 'function' && AX.coverage().total >= 0, '12) عدّاد تغطية الأسطول شغال');
console.log(fails ? ('RESULT FAIL ' + fails) : 'RESULT ALL_PASS');
process.exitCode = fails ? 1 : 0;
