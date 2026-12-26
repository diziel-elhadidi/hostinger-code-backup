'use strict';
// ============================================================================
// CREDIT-COMMITMENT-ALL-OPS — الالتزام الائتماني بيعد كل النقلات غير الملغاة
//   العيب: compute بيصفّر قيمة النقلة لحد الموافقة الإدارية، فالنقلة اللي اتلتزم بيها
//   فعلًا مش بتظهر في رصيد العميل ⇒ سقف ائتمان مش بيعدّ الالتزام = سقف مش موجود.
//   التيست: عميل حده ١٠٠٠٠٠ وعليه نقلة غير ملغاة بـ٦٠٠٠٠ (مش معتمدة) ونقلة ملغاة بـ٥٠٠٠٠
//   ⇒ المفتوح = ٦٠٠٠٠ (الملغاة مش بتتعد)، والطلب الجديد بيقيس على كده.
//   الأب: 0afbec5a^ · الإصلاح: 0afbec5a
// ============================================================================
const H = require('./_evharness').boot('credit-commit');
const CODE = 'CREDIT-COMMITMENT-ALL-OPS';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const CG = require('../credit-gate');
  H.ins('parties', { code: 'CL-CM', name: 'عميل الالتزام', type: 'عميل مباشر', tax_class: 'شركة', approval: 'معتمد', status: 'نشط', credit_limit: 100000, credit_days: 30 });
  H.ins('offers', { code: 'OF-CM1', client: 'CL-CM', status: 'معروض', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه' });
  H.ins('offers', { code: 'OF-CM2', client: 'CL-CM', status: 'معروض', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه' });
  H.ins('operations', { code: 'OP-CM1', offer: 'OF-CM1', client: 'CL-CM', status: 'مؤكدة', client_price: 60000, c_rate: 60000, start_date: '2026-12-20', is_test: 0 });
  H.ins('operations', { code: 'OP-CM2', offer: 'OF-CM2', client: 'CL-CM', status: 'ملغاة', client_price: 50000, c_rate: 50000, start_date: '2026-12-21', is_test: 0 });
  const D = require('../db'); if (D.bump) D.bump();

  const e = CG.evaluate('CL-CM', 30000, { payTerms: 'آجل' });
  ok(!!e, 'تقييم الائتمان بيرجع نتيجة', e && JSON.stringify(e).slice(0, 120));
  ok(!!e && Number(e.open) === 60000, 'المفتوح = ٦٠٠٠٠ (النقلة غير الملغاة بس)', e && e.open);
  ok(!!e && Number(e.after) === 90000, 'بعد الطلب الجديد = ٩٠٠٠٠', e && e.after);
  ok(!!e && e.ok === true, 'طلب ٣٠٠٠٠ داخل الحد ⇒ مسموح', e && JSON.stringify({ ok: e.ok, open: e.open }));

  const e2 = CG.evaluate('CL-CM', 50000, { payTerms: 'آجل' });
  ok(!!e2 && e2.over === true && Number(e2.after) === 110000, 'طلب ٥٠٠٠٠ فوق الحد ⇒ over والرقم ١١٠٠٠٠', e2 && JSON.stringify({ over: e2.over, after: e2.after }));

  H.done(null, { pass, fail });
})();
