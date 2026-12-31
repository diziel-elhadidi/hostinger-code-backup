'use strict';
// test/supplier-quote-unused.test.cjs — SUPPLIER-QUOTE-UNUSED: «مسار عرض المورد عمره ما اشتغل في الإنتاج».
// الدليل: المسار كامل — طلب عرض لمورد ← رد بسعر ← العميل يشوف سعر العميل ← القبول بيتسجل بتأكيد.
const H = require('./_ujops');
const { D } = H.boot('supquote');
const t = H.harness();
const Q = require('../quotes');

const s = H.seed(D);
D.db.prepare("UPDATE offers SET market='نعم', approval='معتمد', currency='جنيه', s_currency='جنيه', trucks_needed=2, tons=30 WHERE code=?").run(s.offer);
const f = Object.assign({}, D.db.prepare('SELECT * FROM offers WHERE code=?').get(s.offer));
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const c = { maps: { off: new Map([[s.offer, f]]), par: new Map([[s.supplier, { name: 'مورد تجربة' }]]) } };

D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,deadline) VALUES('SQ-A',?,?,'بانتظار الرد',?,?)").run(s.offer, s.supplier, D.now(), '2026-12-26');
const q = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='SQ-A'").get();
t.ok(!!q && q.status === 'بانتظار الرد', 'طلب عرض السعر بيتسجل على المورد بحالة «بانتظار الرد»', q && q.status);
const rep = Q.applyReply(q, { price: 1000, basis: 'للنقلة', trucks: 2 }, c, 'supplier1', 'تطبيق المورد', bad);
t.ok(rep && rep.ok === true, 'رد المورد بالسعر بينفّذ', JSON.stringify(rep));
const q2 = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='SQ-A'").get();
t.ok(q2.status === 'تم الرد' && +q2.price === 1000, 'السعر والحالة بيتحفظوا على العرض', JSON.stringify({ st: q2.status, price: q2.price }));
t.ok(!!D.db.prepare("SELECT 1 FROM audit WHERE action='quote_reply' AND entity='offers' AND code=?").get(s.offer), 'الرد متسجل في التدقيق');
const m = Q.forClient(c, f, Date.now());
t.ok(m && m.offers.length === 1, 'العميل بيشوف عرض المورد بعد الرد', String(m && m.offers.length));
t.ok(m.offers[0].price > 1000, 'سعر العميل = سعر المورد + العمولة', String(m.offers[0] && m.offers[0].price));
t.ok(m.left === 2 && m.chosen === 0, 'الطلب لسه محتاج ٢ شاحنة قبل القبول', JSON.stringify({ left: m.left, chosen: m.chosen }));
D.db.prepare("UPDATE supplier_quotes SET status='مقبول', take=2, accepted_via='العميل', accepted_at=?, client_price=? WHERE code='SQ-A'").run(D.now(), m.offers[0].price);
const q3 = D.db.prepare("SELECT * FROM supplier_quotes WHERE code='SQ-A'").get();
t.ok(Q.isConfirmed(q3) === true, 'القبول مع التأكيد = عرض ملزم', JSON.stringify({ st: q3.status, at: q3.accepted_at }));
const m2 = Q.forClient(c, f, Date.now());
t.ok(m2.chosen === 2 && m2.left === 0, 'بعد القبول العدد اكتمل', JSON.stringify({ chosen: m2.chosen, left: m2.left }));
t.done();
