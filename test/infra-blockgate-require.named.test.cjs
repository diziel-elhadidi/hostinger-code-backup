'use strict';
// INFRA-BLOCKGATE-REQUIRE — صرف المورد من الدفتر قبل إثبات التسليم لازم يترفض. إصلاح 68e46b1e.
const N = require('./_named')('INFRA-BLOCKGATE-REQUIRE');
const H = require('./_evharness').boot('blockgate');
(async () => {
  const c = (x) => N.codeOf(x);
  const cl = c(H.D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test'));
  const su = c(H.D.insert('parties', { name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test'));
  const truck = c(H.D.insert('trucks', { head_plate: 'BG-1', type: 'تريلا', supplier: su, status: 'متاحة', is_test: 0 }, 'test'));
  const offer = c(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 10, qty_plan: 10, is_test: 0 }, 'test'));
  const op = c(H.D.insert('operations', { offer, truck, status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, s_rate: 80, tons: 10, c_cur: 'جنيه', s_cur: 'جنيه', is_test: 0 }, 'test'));
  H.db.prepare("UPDATE operations SET approval='معتمد' WHERE code=?").run(op); H.D.bump();
  const ck = H.sess(H.user('acc1', 'accountant'));
  const r = await H.call('POST', '/api/ledger', { cookie: ck, body: { date: '2026-12-21', type: 'سداد لمورد', party: su, operation: op, net: 100, method: 'نقدي' } });
  N.ok(r.status === 400 && /إثبات التسليم/.test(r.body), 'سداد المورد قبل إثبات التسليم بيترفض', r.status + ' ' + r.body.slice(0, 200));
  const boss = H.sess(H.user('boss', 'admin'));
  const r2 = await H.call('POST', '/api/ledger', { cookie: boss, body: { date: '2026-12-21', type: 'سداد لمورد', party: su, operation: op, net: 80, method: 'نقدي', spay_prepod_override: 'استثناء إداري مكتوب' } });
  const a = H.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='supplier_prepod_override'").get().n;
  N.ok(a === 1, 'الصرف الاستثنائي بسبب مكتوب بيتسجل supplier_prepod_override في التدقيق', 'audit=' + a + ' · ' + r2.status + ' ' + r2.body.slice(0, 160));
  N.done();
})();
