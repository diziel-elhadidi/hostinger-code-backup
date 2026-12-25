'use strict';
// EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT — الفئة الفاضية مش إعفاء: عميل من غير client_class بيدفع عربون.
// من غير هارنس: بنشغّل paygate.checkMove على comp مبني بالإيد (الدالة بتقرا comp.maps.ops بس).
//   node test/empty-client-class-skips-deposit-code.test.js
const path = require('node:path');
const PG = require(path.join(__dirname, '..', 'paygate'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ EMPTY-CLIENT-CLASS-SKIPS-DEPOSIT: ' + l); } };

const comp = (cls, price) => ({ maps: { ops: new Map([['OP-ECC', { code: 'OP-ECC', status: 'تحت التشغيل', c_class: cls, client_price: price, c_cur: 'EGP' }]]) }, R: { ledger: [] } });

// ١) فئة فاضية = بيدفع (مش إعفاء)
const r1 = PG.checkMove('OP-ECC', comp('', 1000));
ok(r1.ok === false, 'عميل بفئة فاضية مايتعفيش من العربون (البوابة مقفولة)', r1);
ok(r1.why !== 'CLIENT_EXEMPT', 'السبب مش «إعفاء فئة»', r1.why);
ok(Number(r1.required) > 0, 'العربون المطلوب محسوب أكبر من صفر', r1.required);

// ٢) الفئات المكتوبة بس هي المعفية
for (const cls of ['شركة', 'مقاول', 'مكتب']) {
  const r = PG.checkMove('OP-ECC', comp(cls, 1000));
  ok(r.ok === true && r.why === 'CLIENT_EXEMPT', 'الفئة المكتوبة «' + cls + '» معفية', r);
}
const r3 = PG.checkMove('OP-ECC', comp('فرد', 1000));
ok(r3.ok === false, '«فرد» بيدفع عربون', r3);
const r4 = PG.checkMove('OP-ECC', comp(' ', 1000));
ok(r4.ok === false, 'مسافة واحدة = فاضية = بيدفع', r4);

// ٣) من غير سعر مفيش مبلغ نحاسبه — مش إعفاء
const r5 = PG.checkMove('OP-ECC', comp('', 0));
ok(r5.ok === true && r5.why === 'NO_PRICE', 'سعر صفر = NO_PRICE مش إعفاء', r5);
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
