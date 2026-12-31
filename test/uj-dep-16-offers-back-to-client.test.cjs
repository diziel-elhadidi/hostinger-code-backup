'use strict';
// test/uj-dep-16-offers-back-to-client.test.cjs — بند UJ-DEP-16 «الرجوع للعميل بالعروض».
// المطلوب: عروض السوق بتظهر للعميل بسعر العميل، والحالة «بنجمع لك عروض» قبل ما العدد يكتمل، و«محجوز» لما يكتمل.
const H = require('./_ujops');
const { D } = H.boot('dep016');
const t = H.harness();
const Q = require('../quotes');

const s = H.seed(D);
const f = D.db.prepare('SELECT * FROM offers WHERE code=?').get(s.offer) || {};
const offer = Object.assign({}, f, { market: 'نعم', approval: 'معتمد', currency: 'جنيه', s_currency: 'جنيه', trucks_needed: 2, tons: 30, status: 'قيد التنفيذ' });
D.db.prepare("UPDATE offers SET market='نعم', approval='معتمد', currency='جنيه', s_currency='جنيه', trucks_needed=2, tons=30 WHERE code=?").run(s.offer);
const c = { maps: { par: new Map([[s.supplier, { name: 'مورد تجربة' }]]), off: new Map([[s.offer, offer]]) } };

let m = Q.forClient(c, offer, Date.now());
t.ok(!!m, 'الطلب المنشور للسوق بيرجع للعميل (مش فاضي)', JSON.stringify(m));
t.ok(m && m.offers.length === 0 && m.left === 2, 'قبل أي عرض: مفيش عروض والعدد كامل مطلوب', JSON.stringify(m && { left: m.left, offers: m.offers.length }));

D.db.prepare("INSERT INTO supplier_quotes(code,offer,supplier,status,price,basis,trucks,replied_at) VALUES('SQ-1',?,?,'تم الرد',1000,'للنقلة',2,?)").run(s.offer, s.supplier, D.now());
m = Q.forClient(c, offer, Date.now());
t.ok(m.offers.length === 1, 'عرض المورد بيظهر للعميل', JSON.stringify(m.offers));
const o = m.offers[0] || {};
t.ok(o.price > 1000, 'العميل بيشوف سعر العميل (سعر المورد + عمولة ديزل) مش سعر المورد', String(o.price));
t.ok(m.chosen === 0 && m.left === 2, 'قبل الاختيار: مختار ٠ والباقي ٢', JSON.stringify({ chosen: m.chosen, left: m.left }));
const stateBefore = (m.chosen > 0 && m.left === 0) ? 'محجوز' : 'بنجمع لك عروض';
t.ok(stateBefore === 'بنجمع لك عروض', 'الحالة قبل اكتمال العدد: «بنجمع لك عروض»', stateBefore);

D.db.prepare("UPDATE supplier_quotes SET status='مقبول', take=2, accepted_via='العميل', accepted_at=?, client_price=? WHERE code='SQ-1'").run(D.now(), o.price);
m = Q.forClient(c, offer, Date.now());
t.ok(m.chosen === 2 && m.left === 0, 'بعد قبول عرض بالعدد المطلوب: العدد اكتمل', JSON.stringify({ chosen: m.chosen, left: m.left }));
const stateAfter = (m.chosen > 0 && m.left === 0) ? 'محجوز' : 'بنجمع لك عروض';
t.ok(stateAfter === 'محجوز', 'الحالة بعد اكتمال العدد: «محجوز»', stateAfter);
t.ok(H.read('portal.js').includes('بنجمع لك عروض') && H.read('portal.js').includes('محجوز'), 'تطبيق العميل بيترجم الحالتين لنفس النصين', '');
t.done();
