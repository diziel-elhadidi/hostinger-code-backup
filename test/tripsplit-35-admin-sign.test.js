'use strict';
// ============================================================================
// test/tripsplit-35-admin-sign.test.js — بند ٣٥ TRIPSPLIT-ADMIN-SIGN-AND-MISSING-INSURANCE
//   الجذر: c.base فيه الإداري جوّاه (pricelayer: base = P + admin)، وسطر «سعر النقل» كان بيعرض
//   c.base ثم سطر الإداري بيتضاف فوقه ⇒ المجموع بيزيد بمقدار الإداري.
//   وكمان سطر «تأمين محجوز» (insurance_reserved) ماكانش بيظهر خالص.
//   الفحص: كشف حقيقي من tripsplit.linesFor بأرقام محمد (١٩٢٥٠) + حالة فيها تأمين محجوز.
//   التشغيل: node test/tripsplit-35-admin-sign.test.js
// ============================================================================
const H = require('./_evharness').boot('ts35' + Date.now());
const TS = require('../tripsplit');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const row = (L, k) => (L.lines || []).find((r) => r.k === k) || null;

const PRICE = 19250;
const L0 = TS.linesFor('OP-X', PRICE, 0);
const c0 = L0.calc;

// ١) سطر «سعر النقل» = سعر العميل وحده (مش c.base اللي جواه الإداري)
ok(r2(row(L0, 'base').amount) === r2(c0.price), '١) سطر «سعر النقل» = سعر العميل (price) مش base', row(L0, 'base').amount + ' vs price ' + c0.price);
ok(r2(c0.price) + r2(c0.admin_fee) === r2(c0.client_account), '٢) price + admin = client_account بالحرف', c0.price + ' + ' + c0.admin_fee + ' ≠ ' + c0.client_account);
ok(r2(row(L0, 'base').amount) + r2(row(L0, 'admin_fee').amount) === r2(row(L0, 'client_account').amount), '٣) مجموع سطري السعر + الإداري = سطر حساب العميل', row(L0, 'base').amount + ' + ' + row(L0, 'admin_fee').amount);
ok(r2(row(L0, 'admin_fee').amount) === r2(c0.admin_fee) && row(L0, 'admin_fee').sign === 1, '٤) الإداري بيتضاف مرة واحدة بإشارة +1', JSON.stringify({ amt: row(L0, 'admin_fee').amount, sign: row(L0, 'admin_fee').sign }));
ok(r2(c0.admin_fee) === r2(r2(PRICE * 0.03)), '٥) الإداري = ٣٪ من السعر (٥٧٧٫٥)', c0.admin_fee);
ok(c0.check === true, '٦) قفل الحساب (check) لسه ناجح', JSON.stringify(c0.check));

// ٢) تأمين محجوز ⇒ السطر بيظهر بإشارة صفر (محجوز من نصيب ديزل، مش خصم على العميل)
const L1 = TS.linesFor('OP-X', PRICE, 500);
const c1 = L1.calc;
const resRow = row(L1, 'insurance_reserved');
ok(!!resRow, '٧) سطر «تأمين محجوز» ظاهر لما فيه تأمين محجوز', (L1.lines || []).map((r) => r.k).join(','));
ok(!!resRow && r2(resRow.amount) === r2(c1.insurance_reserved) && resRow.sign === 0, '٨) مبلغ السطر = insurance_reserved والإشارة صفر', resRow ? JSON.stringify({ a: resRow.amount, s: resRow.sign }) : 'مفيش سطر');
ok(!!resRow && /تأمين محجوز/.test(resRow.label.ar) && /Reserved insurance/i.test(resRow.label.en), '٩) التسمية عربي وإنجليزي', resRow ? JSON.stringify(resRow.label) : '—');
ok(r2(c1.price) + r2(c1.admin_fee) === r2(c1.client_account), '١٠) price + admin = client_account كمان مع التأمين', c1.price + ' + ' + c1.admin_fee);
ok(c1.check === true, '١١) check ناجح مع التأمين المحجوز', JSON.stringify(c1.check));
ok(r2(row(L1, 'base').amount) === r2(c1.price), '١٢) سطر السعر فضل سعر العميل مع التأمين', row(L1, 'base').amount);

// ٣) الحالة اللي كانت بتكسر: base + admin كانوا بيدّوا client + admin مرتين
ok(r2(c0.base) !== r2(c0.price), '١٣) c.base فعلًا فيه الإداري جوّاه (سبب العيب)', c0.base + ' vs ' + c0.price);

console.log('\nTRIPSPLIT-35: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
