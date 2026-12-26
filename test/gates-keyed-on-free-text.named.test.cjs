'use strict';
// ============================================================================
// GATES-KEYED-ON-FREE-TEXT — البوابات بتقارن معنى الحالة مش تهجئتها
//   العيب: البوابات كانت بتقارن النص الحرفي «ملغاة»، فأي تهجئة تانية للحالة
//   («ملغي» · «ملغى» · «ملغاه») كانت بتعدّي كأن النقلة شغالة — قرار فلوس على نص.
//   التيست: نفس النقلة بثلاث تهجئات للغاية نفسها ⇒ البوابة تقول CANCELED في التلاتة،
//   والنقلة الشغالة تفضل ماشية (فحص تحكّم).
//   الأب: 73bf51e0^ · الإصلاح: 73bf51e0
// ============================================================================
const H = require('./_evharness').boot('gates-free-text');
const CODE = 'GATES-KEYED-ON-FREE-TEXT';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const DG = require('../delivergate');
  const now = new Date().toISOString();
  H.ins('parties', { code: 'CL-G1', name: 'عميل البوابة', type: 'عميل مباشر', tax_class: 'شركة', approval: 'معتمد', status: 'نشط' });
  H.ins('offers', { code: 'OF-G1', client: 'CL-G1', status: 'معروض', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', pay_terms: 'on_delivery' });
  const variants = [['OP-G1', 'ملغاة'], ['OP-G2', 'ملغي'], ['OP-G3', 'ملغى'], ['OP-G4', 'تم التسليم']];
  for (const [code, st] of variants) H.ins('operations', { code, offer: 'OF-G1', status: st, start_date: '2026-12-01', c_rate: 5000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, is_test: 0 });
  const D = require('../db'); if (D.bump) D.bump();
  const K = require('../compute'); const comp = K.computeAll();

  for (const [code, st] of variants.slice(0, 3)) {
    const r = DG.check(code, comp, {});
    ok(!!r && r.why === 'CANCELED' && r.ok === false, 'النقلة «' + st + '» بتتقري ملغاة في بوابة التسليم', r && (r.why + ' / ' + r.ok));
  }
  const live = DG.check('OP-G4', comp, {});
  ok(!!live && live.why !== 'CANCELED', 'النقلة الشغالة مش ملغاة (فحص تحكّم)', live && live.why);

  H.done(null, { pass, fail });
})();
