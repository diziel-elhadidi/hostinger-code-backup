'use strict';
// UJ-CLOSE-05 — العميل يوافق على الإقفال من بوابته، والرد بيرجّع القرار المسجل.
//   العيب (e6ab9d60): راوت settle-ok كان بيرجّع {ok:true} وبس، فالشاشة مش عارفة القرار اتسجل ولا لأ.
//   الإصلاح: 00ec3319 (الرد بيرجّع settle_client_ok · settle_client_at · settle_client_by · status).
//   القياس من الراوت الحقيقي POST /api/portal/shipments/<code>/settle-ok بحساب عميل.
//   node test/uj-close-05.route.test.cjs
const N = require('./_named')('UJ-CLOSE-05');
const H = require('./_evharness').boot('close05');
const K = require('../compute');
const code = (x) => (typeof x === 'string' ? x : (x && x.code));

const cl = code(H.D.insert('parties', { name: 'شركة إقفال', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test'));
const tr = code(H.D.insert('trucks', { head_plate: 'CL5-1', type: 'تريلا', status: 'متاحة' }, 'test'));
const of = code(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 20, qty_plan: 20, cargo: 'حديد' }, 'test'));
const op = code(H.D.insert('operations', { offer: of, client: cl, truck: tr, status: 'تم التسليم', start_date: '2026-12-20', delivery_date: '2026-12-22', c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه', c_class: 'شركة', client_ok: 'موافق', approval: 'معتمد' }, 'test'));
// شرطا الإقفال: إثبات تسليم مرفوع + حق صاحب العربية مقفول
try { H.ins('attachments', { entity: 'operations', ref_code: op, kind: K.POD_KIND, name: 'pod.pdf', mime: 'application/pdf', size: 1000, stored: 0, created_at: '2026-12-22T10:00:00Z', is_test: 0 }); } catch (e) { console.log('WARN pod', e.message); }
try { H.ins('owner_payables', { operation: op, version: 1, currency: 'جنيه', supplier_price: 1600, amount: 1600, status: 'مقفول', locked_at: '2026-12-22T10:00:00Z' }); } catch (e) { }
// البيانات مش وسم تجربة — البوابة بتحسب الأطراف من computeAll اللي بيفلتر is_test
try { H.db.prepare('UPDATE parties SET is_test=0 WHERE code=?').run(String(cl)); } catch (e) { }
try { H.db.prepare('UPDATE offers SET is_test=0 WHERE code=?').run(String(of)); } catch (e) { }
try { H.db.prepare('UPDATE operations SET is_test=0 WHERE code=?').run(String(op)); } catch (e) { }
H.D.bump();

(async () => {
  const ck = H.sess(H.user('cl1', 'portal', { party: cl }));
  const r = await H.call('POST', '/api/portal/shipments/' + op + '/settle-ok', { cookie: ck, body: { ok: true } });
  const j = r.json || {};
  N.ok(r.status === 200 && j.ok === true, 'العميل يقدر يوافق على الإقفال من البوابة', 'status=' + r.status + ' · ' + String(r.body || '').slice(0, 200));
  N.ok(j.settle_client_ok === 'موافق', 'الرد بيرجّع القرار المسجل (settle_client_ok=موافق)', 'settle_client_ok=' + JSON.stringify(j.settle_client_ok === undefined ? 'مش موجود' : j.settle_client_ok));
  N.ok(!!j.settle_client_at, 'الرد بيرجّع وقت القرار المسجل', 'settle_client_at=' + JSON.stringify(j.settle_client_at === undefined ? 'مش موجود' : j.settle_client_at));
  let row = null;
  try { row = H.db.prepare('SELECT settle_client_ok, settle_client_at FROM operations WHERE code=?').get(String(op)); } catch (e) { row = null; }
  N.ok(!!(row && row.settle_client_ok === 'موافق'), 'القرار محفوظ على النقلة في القاعدة', JSON.stringify(row));
  try { H.server.close(); } catch (e) { }
  N.done();
})();
