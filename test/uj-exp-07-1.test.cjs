'use strict';
// UJ-EXP-07-1 — سؤال «شامل» في الطلب: بنود مصاريف الطريق والتحميل والتنزيل ورسوم المحروقات.
// يعني العميل يقول السعر شامل إيه، واللي مش داخل يتكتب بالاسم بدل ما يبقى فهم مشترك.
const H = require('./_ujops');
const { D } = H.boot('exp071');
const M = require('../meta');
const t = H.harness();

const s = H.seed(D);

console.log('== حقول الطلب ==');
const f = (k) => M.entities.offers.fields.find((x) => x.k === k) || null;
t.ok('الطلب فيه «أساس السعر (شامل / غير شامل)»', !!f('price_basis'));
t.ok('الاختيارين هما شامل وغير شامل', JSON.stringify((f('price_basis').opts || [])) === JSON.stringify(['شامل', 'غير شامل']), JSON.stringify(f('price_basis').opts));
t.ok('الطلب فيه «بنود غير شاملة»', !!f('excl_items'));

console.log('== بنود المصاريف في الشاشة ==');
const app = H.read('public/app.js');
const m = app.match(/const exclIn = multi\(\[([^\]]+)\]\)/);
const opts = m ? m[1] : '';
t.ok('«مصاريف الطريق» بند في الاختيارات', /مصاريف الطريق/.test(opts));
t.ok('«مصاريف تحميل» بند في الاختيارات', /مصاريف تحميل/.test(opts));
t.ok('«مصاريف تفريغ» بند في الاختيارات', /مصاريف تفريغ/.test(opts));
t.ok('«رسوم المحروقات» بند في الاختيارات (كان ناقص)', /رسوم المحروقات/.test(opts), opts);
t.ok('البنود بتظهر لما السعر يبقى «غير شامل»', /price_basis === 'غير شامل'\)\s*\{\s*const ex = exclIn\.values\(\)/.test(app));

console.log('== السيرفر بيستقبل الحقول ==');
const por = H.read('portal.js');
t.ok('مسارات الطلب بتستقبل price_basis', /'price_basis'/.test(por));
t.ok('ومستقبلة excl_items', /'excl_items'/.test(por));

console.log('== التخزين ==');
const offer = H.code(D.insert('offers', {
  client: s.client, from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'جديد', date: '2026-12-20', tons: 30,
  price_basis: 'غير شامل', excl_items: 'مصاريف الطريق، مصاريف تحميل، مصاريف تفريغ، رسوم المحروقات',
}, 'test'));
const row = D.db.prepare('SELECT * FROM offers WHERE code=?').get(offer);
t.ok('الطلب بيتخزن بأساس السعر', row.price_basis === 'غير شامل');
t.ok('وبنوده غير الشاملة بالاسم', /مصاريف الطريق/.test(row.excl_items) && /رسوم المحروقات/.test(row.excl_items));
const inc = H.code(D.insert('offers', { client: s.client, from_place: 'الجيزة', to_place: 'أسيوط', status: 'جديد', date: '2026-12-20', tons: 10, price_basis: 'شامل' }, 'test'));
t.ok('الطلب «الشامل» بيتخزن من غير بنود غير شاملة', D.db.prepare('SELECT price_basis, excl_items FROM offers WHERE code=?').get(inc).excl_items == null);

t.done();
