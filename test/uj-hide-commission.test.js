'use strict';
// test/uj-hide-commission.test.js — 2026-12-22 · UJ-CLIENT-08 (فرع القرار)
// سطر «عمولة» في تفاصيل حساب النقلة بيتشال من العرض — والإجمالي مايتغيّرش مليم:
// العمولة لسه جوّه client_price في compute.js، اللي بيتشال هو عرضها للعميل بس.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const P = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const C = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');

ok(!/\[.عمولة., n\(cl \?/.test(P), 'سطر العمولة اتشال من تفاصيل الحساب');
ok(/\[\x27الإجمالي\x27, cl \? K\.round2\(o\.client_price/.test(P), 'سطر الإجمالي لسه موجود وبـclient_price');
ok(/o\.client_price = hasC \? round2\(nolonC \+ .*commission_amt\)/.test(C), 'العمولة لسه جوّه client_price (الإجمالي ما اتغيّرش)');
ok(/\[\x27النولون\x27, n\(cl \? o\.c_rate/.test(P), 'النولون لسه ظاهر للعميل');
ok(/الإجمالي', cl \? K\.round2\(o\.client_price[\s\S]{0,120}: o\.supplier_price/.test(P), 'الإجمالي: العميل client_price والمورد supplier_price — جانب كل واحد');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
