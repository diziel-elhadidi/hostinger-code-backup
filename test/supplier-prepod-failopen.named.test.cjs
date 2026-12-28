'use strict';
// SUPPLIER-PREPOD-FAILOPEN: لو فحص إثبات التسليم نفسه وقع، صرف المورد لازم يتوقف (مش يعدّي).
const N = require('./_named')('SUPPLIER-PREPOD-FAILOPEN');
const H = require('./_evharness').boot('named-prepod');
const C = N.req('collect');
C.supplierPayBlock = () => { throw new Error('boom-named'); };
(async () => {
  const c = (x) => N.codeOf(x);
  const cl = c(H.D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test'));
  const su = c(H.D.insert('parties', { name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test'));
  const truck = c(H.D.insert('trucks', { head_plate: 'FO-1', type: 'تريلا', supplier: su, status: 'متاحة', is_test: 0 }, 'test'));
  const offer = c(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 10, qty_plan: 10, is_test: 0 }, 'test'));
  const op = c(H.D.insert('operations', { offer, truck, status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, s_rate: 80, tons: 10, c_cur: 'جنيه', s_cur: 'جنيه', is_test: 0 }, 'test'));
  H.db.prepare("UPDATE operations SET approval='معتمد' WHERE code=?").run(op); H.D.bump();
  const ck = H.sess(H.user('acc1', 'accountant'));
  const r = await H.call('POST', '/api/ledger', { cookie: ck, body: { date: '2026-12-21', type: 'سداد لمورد', party: su, operation: op, net: 100, method: 'نقدي' } });
  N.ok(r.status === 400 && /تعذّر فحص إثبات التسليم/.test(r.body), 'الفحص الواقع = الصرف موقوف برسالة واضحة', r.status + ' ' + r.body.slice(0, 180));
  const n = H.db.prepare("SELECT COUNT(*) n FROM ledger WHERE party=? AND type='سداد لمورد'").get(su).n;
  N.ok(n === 0, 'مفيش قيد سداد اتسجل', 'قيود=' + n);
  N.done();
})();
