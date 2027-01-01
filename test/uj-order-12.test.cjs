'use strict';
// UJ-ORDER-12 — الدفع: موعد السداد ووسيلة الدفع على الطلب، والقواعد اللي بتمنع طلب ناقص.
const H = require('./_ujops');
const { D } = H.boot('order12');
const M = require('../meta');
const t = H.harness();

const s = H.seed(D);
const f = (k) => M.entities.offers.fields.find((x) => x.k === k) || null;

console.log('== الحقول على الطلب ==');
t.ok('الطلب فيه «ميعاد الدفع»', !!f('pay_terms'));
t.ok('وفيه «وسيلة السداد»', !!f('pay_method'));
t.ok('وفيه «ميعاد الصرف» (تاريخ السداد)', !!f('pay_due_date') && f('pay_due_date').t === 'date');
t.ok('وفيه نسبة المقدم وأيام الآجل وعدد الأقساط', !!f('advance_pct') && !!f('credit_days') && !!f('installment_count'));

console.log('== قواعد السيرفر ==');
const por = H.read('portal.js');
// ٢٥ ديسمبر ٢٠٢٦ ١٠:٥٤م (قرار محمد، منصوص في portal.js): ميعاد السداد مايتاخدش من العميل — النظام بيحسبه من إعدادات الشركة.
 t.ok('ميعاد السداد من إعدادات الشركة مش إجباري على العميل', /const _clientPT = null;/.test(por) && /out\.pay_terms = _clientPT \|\| _fallback/.test(por));
 t.ok('لو العميل بعت pay_terms النظام بيرفضه ويسجّله (مش يمسحه في صمت)', /client_payfields_rejected/.test(por));
t.ok('القيم المقبولة: فوري · بعد التفريغ · آجل بعدد أيام', /'فوري': 'immediate'.*'بعد التفريغ': 'on_delivery'.*'آجل بعدد أيام': 'credit'/.test(por));
t.ok('وسيلة السداد لازم تكون من القايمة', /وسيلة السداد غير معروفة/.test(por));
t.ok('الآجل بياخد أيام', /if \(pt === 'credit'\)/.test(por));
t.ok('الوكيل ممنوع عليه الآجل', /الوكيل بيسدد فوري أو بعد التفريغ/.test(por));

console.log('== التخزين ==');
const offer = H.code(D.insert('offers', {
  client: s.client, from_place: 'القاهرة', to_place: 'مرسى مطروح', status: 'جديد', date: '2026-12-20', tons: 25,
  pay_terms: 'credit', credit_days: 30, pay_method: 'تحويل بنكي', pay_due_date: '2027-01-19', credit_kind: 'آجل',
}, 'test'));
const row = D.db.prepare('SELECT pay_terms, credit_days, pay_method, pay_due_date, credit_kind FROM offers WHERE code=?').get(offer);
t.ok('الطلب بيتخزن بموعد السداد', row.pay_terms === 'credit');
t.ok('وبوسيلة الدفع', row.pay_method === 'تحويل بنكي');
t.ok('وبتاريخ السداد وأيام الآجل', row.pay_due_date === '2027-01-19' && +row.credit_days === 30);
t.ok('ونوع السداد (آجل/قسط) للستاف', row.credit_kind === 'آجل');

console.log('== المقدم ==');
const o2 = H.code(D.insert('offers', { client: s.client, from_place: 'طنطا', to_place: 'الإسكندرية', status: 'جديد', date: '2026-12-20', tons: 10, pay_terms: 'advance', advance_pct: 30, pay_method: 'كاش' }, 'test'));
const r2 = D.db.prepare('SELECT pay_terms, advance_pct FROM offers WHERE code=?').get(o2);
t.ok('المقدم بيتخزن بنسبته', r2.pay_terms === 'advance' && +r2.advance_pct === 30);

t.done();
