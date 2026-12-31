'use strict';
// test/money-path-no-cancel-filter.test.js — MONEY-PATH-NO-CANCEL-FILTER
// تقارير الفلوس (تحليل الأسعار والأرباح) كانت بتجمع client_price للنقلات الملغاة،
// فالإيراد والربح متضخّمين. النقلة الملغاة مش شغل منفذ ومش إيراد.
const A = require('../analysis');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const trip = (code, status, cp) => ({ code, status, client_price: cp, supplier_price: cp / 2, _due: true, _fx: false });
const rows = [trip('OP-1', 'تم التسليم', 10000), trip('OP-2', 'ملغاة', 50000), trip('OP-3', 'مقفلة مالياً', 20000)];
const live = A.liveTrips(rows);
ok(live.length === 2, '١) النقلة الملغاة اتشالت من الإيراد', live.length);
ok(!live.some((o) => o.code === 'OP-2'), '٢) OP-2 الملغاة مش موجودة');
const rev = live.reduce((a, o) => a + o.client_price, 0);
ok(rev === 30000, '٣) الإيراد ٣٠٬٠٠٠ مش ٨٠٬٠٠٠ (الفرق ٥٠٬٠٠٠ = النقلة الملغاة)', rev);
ok(A.liveTrips([{ code: 'X', status: 'تم التسليم', client_price: null, supplier_price: 1, _due: true }]).length === 0, '٤) من غير سعر عميل مش بيدخل');
ok(A.liveTrips([]).length === 0 && A.liveTrips(null).length === 0, '٥) مدخلات فاضية مابتكسرش');
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'analysis.js'), 'utf8');
ok(/const live = liveTrips\(R\.operations\)/.test(src), '٦) build() بيستخدم الفلتر');
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 6/6');
