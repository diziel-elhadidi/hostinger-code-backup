'use strict';
// CREDIT-COMMITMENT-ALL-OPS (المرحلة ٥ — العربون): الالتزام الائتماني بيعدّ **كل النقلات غير الملغاة**،
// معتمدة أو لأ (قرار main ٢٢ ديسمبر ٢٠٢٦). السبب: compute بيصفّر cinv لحد الموافقة الإدارية،
// فسقف ائتمان مش بيعدّ الالتزام = سقف مش موجود.
// وحاجة مهمة: العرض اللي عليه wo_quote مايتعدّش مرتين (open_wo_value بيعدّه أصلًا)،
// والنقلة المستحقة (_due) مايتعدّش التزام.
const N = require('./_named')('CREDIT-COMMITMENT-ALL-OPS');
N.boot();
const CG = N.req('credit-gate');
const R = {
  offers: [{ code: 'OF-WQ', client: 'C1', wo_quote: 3000 }],
  operations: [
    { code: 'OP-ACTIVE', client: 'C1', status: 'تحت التشغيل', c_rate: 1000, offer: 'OF-X' },
    { code: 'OP-CANCEL', client: 'C1', status: 'ملغاة', c_rate: 5000, offer: 'OF-X' },
    { code: 'OP-WQ', client: 'C1', status: 'تحت التشغيل', c_rate: 3000, offer: 'OF-WQ' },
    { code: 'OP-DUE', client: 'C1', status: 'تحت التشغيل', c_rate: 7000, offer: 'OF-X', _due: true },
    { code: 'OP-OTHER', client: 'C2', status: 'تحت التشغيل', c_rate: 9000, offer: 'OF-X' },
  ],
};
const h = CG.holdValue(R, 'C1');
N.ok(h === 1000, 'الالتزام = ١٠٠٠ (النقلة الشغالة بس)', h);
N.ok(CG.holdValue(R, 'C1') === CG.holdValue(R, 'C1'), 'الدالة نقية (نفس النتيجة كل مرة)');
N.ok(CG.holdValue({ operations: [] }, 'C1') === 0, 'مفيش نقلات ⇒ صفر (مش NaN)', CG.holdValue({ operations: [] }, 'C1'));
N.ok(CG.holdValue({ operations: [{ code: 'X', client: 'C1', status: 'ملغاة', c_rate: 5000 }] }, 'C1') === 0, 'النقلة الملغاة لوحدها = صفر', 'canceled counted');
N.ok(CG.holdValue({ operations: [{ code: 'Y', client: 'C1', status: 'تحت التشغيل', c_rate: 2500 }] }, 'C1') === 2500, 'النقلة الشغالة لوحدها = قيمتها', 'active not counted');
// المصدر: الدالة بتتجمّع في open جوه evaluate — الفحص ده بيثبت إن الصف اللي بيقراه evaluate هو نفس الدالة
const src = N.read('credit-gate.js');
N.ok(/const open = r2\(N\(p\.balance\) \+ N\(p\.open_wo_value\) \+ holdValue\(R, clientCode\)\)/.test(src), 'evaluate بيجمع holdValue في الالتزام', 'holdValue not in open');
N.ok(/isCanceled\(o\.status\)/.test(src), 'الملغاة بتتستثنى بمفتاح الحالة الموحد (مش نص عربي)', 'canceled not keyed');
N.done();
