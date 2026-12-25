'use strict';
// test/paysched-total-base-1225.test.js — قرار محمد ٢٥ ديسمبر ١١:٠٠م:
// جدول السداد (١٠/٥٠/٤٠) بيتحسب على إجمالي اللي العميل بيدفعه = السعر + الخدمة + الإداري، مش على الأطنان × السعر.
// المرجع: pricetemplate (٧٢/٧٢) — سعر ١٠٬٠٠٠ + خدمة ٢٬٢٠٠ + إداري ٣٦٦ = ١٢٬٥٦٦.
// الفحص كان أحمر على faf21856 (الأساس = tons × price) وأخضر بعد الإصلاح.
const fs2 = require('node:fs'); const path2 = require('node:path'); const os2 = require('node:os');
const DIR = fs2.mkdtempSync(path2.join(os2.tmpdir(), 'dz-test-pstot-'));
fs2.writeFileSync(path2.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const PS = require('../paysched');

const sch = PS.schedule({ price: 10000, service_fee: 2200, tons: 10 });
ok(!!sch, 'الجدول اتولد', sch);
if (sch) {
  ok(sch.total === 12566, 'الأساس = ١٢٬٥٦٦ (السعر + الخدمة + الإداري)', sch.total);
  const [p1, p2, p3] = sch.parts.map((x) => x.amount);
  ok(p1 === 1257, 'الدفعة ١ = ١٬٢٥٧ (١٠٪)', p1);
  ok(p2 === 6283, 'الدفعة ٢ = ٦٬٢٨٣ (٥٠٪)', p2);
  ok(p3 === 5026, 'الدفعة ٣ = ٥٬٠٢٦ (٤٠٪)', p3);
  ok(Math.round((p1 + p2 + p3) * 100) / 100 === sch.total, 'مجموع الدفعات = الإجمالي بالقرش', [p1, p2, p3]);
}
console.log((fail ? 'FAIL ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
