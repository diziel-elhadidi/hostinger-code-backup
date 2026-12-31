'use strict';
// CANCELLED-TRIP-NOT-FILTERED · dbol: تصدير العميل (اللي بيتحسب عليه البوليصة والعمولة) كان بياخد
//   النقلات الملغاة معاه. قرار محمد ٣١/١٢/٢٠٢٦: «الملغاة ما تدخلش أي حساب فلوس، وتفضل ظاهرة في
//   أي شاشة عرض». التيست بينادي الكود الحقيقي (dbol.apiExport) على قاعدة حقيقية.
//   node test/cancelled-dbol-export-excludes.test.cjs
const N = require('./_named')('CANCELLED-TRIP-NOT-FILTERED');
const H = require('./_evharness').boot('cancelled-dbol');
const DB = require('../dbol');
const C = 'CL-DBOLX';
H.ins('parties', { code: C, name: 'عميل تصدير', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
for (const [code, status] of [['OP-DBOK', 'تم التسليم'], ['OP-DBCX', 'ملغاة']]) {
  H.ins('offers', { code: 'OF-' + code, client: C, status: 'تم الاتفاق', approval: 'معتمد', cargo: 'بضاعة' });
  H.ins('operations', { code: code, offer: 'OF-' + code, client: C, status: status, start_date: '2026-12-01', created_at: H.D.now() });
}
const out = DB.apiExport(C, {});
const codes = (out.shipments || []).map((x) => x.op_code);
N.ok(codes.includes('OP-DBOK'), 'النقلة السليمة ظاهرة في تصدير العميل', JSON.stringify(codes));
N.ok(!codes.includes('OP-DBCX'), 'النقلة الملغاة مش داخلة تصدير العميل (بوليصة/عمولة)', JSON.stringify(codes));
N.ok(Number(out.count) === (out.shipments || []).length && out.count === 1, 'العدّاد بيعدّ السليمة بس', out.count);
N.done(null, { pass: 3 });
