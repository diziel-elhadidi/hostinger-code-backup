'use strict';
// test/COLLECTION-ALLOWED-WITHOUT-POD-BEFORE-CLOSE.test.js
// البند (نصه في الشيت): «التحصيل مسموح بدون POD لحد النسبة المستحقة للمرحلة — والـPOD شرط للقفل النهائي بس».
// التيست بيشغّل البوابات الحقيقية: paygate.clientCollectionDue (تحصيل العميل) وcollect.supplierPayBlock /
// prepodgate.check (صرف المورد قبل POD) — ويثبت إن التحصيل مش مربوط بالـPOD، وإن صرف المورد مربوط بيه.
const N = require('./_named')('COLLECTION-ALLOWED-WITHOUT-POD-BEFORE-CLOSE');
const PG = N.req('paygate');
const CO = N.req('collect');
const PRE = N.req('prepodgate');

const opDelivered = { code: 'OP-C1', status: 'تم التسليم', c_rate: 10000, c_cur: 'جنيه', c_class: 'شركة', admin_fee_pct: 0.03, client_price: 10000 };
const opOnWay = { code: 'OP-C2', status: 'في الطريق', c_rate: 10000, c_cur: 'جنيه', c_class: 'شركة', admin_fee_pct: 0.03, client_price: 10000 };

const c1 = PG.clientCollectionDue(opDelivered, { collected: 0 });
N.ok(c1 && c1.ok === true && c1.due > 0, 'بعد التسليم: التحصيل مسموح والمستحق محسوب (مش مربوط بـPOD)', c1);
N.ok(c1 && c1.code === 'DUE', 'كود القرار DUE', c1 && c1.code);

const c2 = PG.clientCollectionDue(opOnWay, { collected: 0 });
N.ok(c2 && c2.ok === false && c2.code === 'COLLECT_NOT_DELIVERED', 'قبل التسليم: التحصيل ممنوع', c2);

const c3 = PG.clientCollectionDue(opDelivered, { collected: 100000 });
N.ok(c3 && c3.ok === false && c3.code === 'NOTHING_DUE', 'لو مفيش مستحق: مفيش تحصيل', c3);

const b1 = CO.supplierPayBlock({ code: 'OP-C1', _pod: 0 });
N.ok(b1 && b1.blocked === true, 'صرف المورد قبل POD: موقوف', b1);
const b2 = CO.supplierPayBlock({ code: 'OP-C1', _pod: 1 });
N.ok(b2 && b2.blocked === false, 'صرف المورد بعد POD: مسموح', b2);

const boom = { code: 'OP-C3', get _pod() { throw new Error('قراءة وقعت'); } };
const b3 = CO.supplierPayBlock(boom);
N.ok(b3 && b3.blocked === true && b3.fail_closed === true, 'فحص POD لو وقع: الصرف موقوف (fail-closed)', b3);
const p3 = PRE.check(boom, { username: 'qa' });
N.ok(p3 && p3.blocked === true, 'prepodgate.check بيمنع عند العطل', p3);
N.done();
