'use strict';
// UJ-ORDER-11 — قيمة البضاعة: خانة القيمة المعلنة للشحنة على الطلب، وهي سقف المطالبة بعد كده.
const H = require('./_ujops');
const { D } = H.boot('order11');
const M = require('../meta');
const DI = require('../disputeins');
const t = H.harness();

const s = H.seed(D);

console.log('== الحقل على الطلب ==');
const f = M.entities.offers.fields.find((x) => x.k === 'cargo_value');
t.ok('الطلب فيه خانة «القيمة المعلنة للبضاعة»', !!f);
t.ok('نوعها رقم', f && f.t === 'number');
t.ok('مسارات الطلب بتستقبلها', /'cargo_value'/.test(H.read('portal.js')));
t.ok('شاشة الطلب فيها الخانة', /cargo_value/.test(H.read('public/app.js')));

console.log('== التأمين بيفرض القيمة ==');
const por = H.read('portal.js');
// ٣١/١٢: الحارس بقى «القيمة المعلنة إجبارية على كل طلب» مش على المؤمَّن بس — والسلوك بيتقاس
// فعليًا في test/uj-order-11-behavior.test.cjs (POST حقيقي). هنا بنتأكد إن الحارس موجود في مسار الطلب.
t.ok('طلب من غير قيمة معلنة مرفوض في مسار الطلب', /if \(!\(cvv > 0\)\) throw bad\('اكتب القيمة المعلنة للبضاعة/.test(por));

console.log('== القيمة بتوصل لسجل النزاع ==');
const offer = H.code(D.insert('offers', { client: s.client, from_place: 'القاهرة', to_place: 'أسوان', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 20, cargo_value: 500000, ins_type: 'insured' }, 'test'));
const op = H.code(D.insert('operations', // ٢٨ ديسمبر ٢٠٢٦: `client` و`supplier` أعمدة محسوبة على operations (بتتقرا من العرض) — db.insert بيرفض
// الأعمدة غير المعروفة (DINSERT-UNKNOWN-COLUMN)، فالتيست بيسيبها للعرض زي ما الواجهة بتعمل.
  { offer: offer, truck: s.truck, driver: s.driver, status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه' }, 'test'));
const inc = H.code(D.insert('incidents', { date: '2026-12-20', type: 'تلف بضاعة', severity: 'متوسط', status: 'مفتوح', title: 'تلف جزء من الشحنة', details: 'تلف ٢ طن', operation: op, claim: 40000 }, 'test'));
const v = DI.view(inc);
t.ok('القيمة المعلنة بتتاخد من النقلة لو مش متسجلة على النزاع', v.declared_value === 500000, String(v.declared_value));
t.ok('ومصدرها مكتوب (النقلة)', v.declared_from === 'النقلة', String(v.declared_from));
let threw = null;
try { DI.save(inc, { ins_company: 'شركة تأمين', claim_amount: 600000, claim_status: 'مطالبة مقدمة' }, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('مطالبة أكبر من القيمة المعلنة مرفوضة', !!threw && /أكبر من القيمة المعلنة/.test(threw.message), threw && threw.message);
const okv = DI.save(inc, { ins_company: 'شركة تأمين', claim_amount: 40000, claim_status: 'مطالبة مقدمة' }, { username: 'ops1', role: 'operations' });
t.ok('مطالبة داخل القيمة المعلنة بتتسجل', okv.insurance.claim_amount === 40000);

console.log('== التخزين ==');
const row = D.db.prepare('SELECT cargo_value, ins_type FROM offers WHERE code=?').get(offer);
t.ok('القيمة المعلنة متخزنة على الطلب', +row.cargo_value === 500000 && row.ins_type === 'insured');

t.done();
