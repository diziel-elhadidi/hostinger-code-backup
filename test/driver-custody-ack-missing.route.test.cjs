'use strict';
// DRIVER-CUSTODY-ACK-MISSING — إقرار العميل على العهدة لازم يوصل للسجل اللي السواق بيقراه.
//   العيب على برود (6466f44b): مسار السواق بيقرا custodyack (الإقرار المزدوج) والموديول نفسه
//   مش موجود على برود، وإقرار العميل من البوابة بيتكتب في custody_acks لوحده ⇒ السواق مش شايف إقرار العميل.
//   الإصلاح: 80c80d42 (portal بيكتب في custodyack.clientAck ويرجّع double_ack) — مش على 6466f44b.
//   القياس من الراوت الحقيقي POST /api/portal/ops/<code>/custody-ack.
//   node test/driver-custody-ack-missing.route.test.cjs
const N = require('./_named')('DRIVER-CUSTODY-ACK-MISSING');
const H = require('./_evharness').boot('custack');
const code = (x) => (typeof x === 'string' ? x : (x && x.code));

const cl = code(H.D.insert('parties', { name: 'شركة عهدة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test'));
const tr = code(H.D.insert('trucks', { head_plate: 'CUS-1', type: 'تريلا', status: 'متاحة' }, 'test'));
const of = code(H.D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', tons: 20, qty_plan: 20, cargo: 'حديد' }, 'test'));
const op = code(H.D.insert('operations', { offer: of, client: cl, truck: tr, status: 'تم التحميل', start_date: '2026-12-20', c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'نعم', c_custody: 5000, client_ok: 'موافق', approval: 'معتمد' }, 'test'));
// البيانات مش وسم تجربة — البوابة بتحسب الأطراف من computeAll اللي بيفلتر is_test
try { H.db.prepare('UPDATE parties SET is_test=0 WHERE code=?').run(String(cl)); } catch (e) { }
try { H.db.prepare('UPDATE offers SET is_test=0 WHERE code=?').run(String(of)); } catch (e) { }
try { H.db.prepare('UPDATE operations SET is_test=0 WHERE code=?').run(String(op)); } catch (e) { }
try { H.ins('op_stage_events', { op: op, stage: 7, event_at: '2026-12-20T09:00:00Z', recorded_at: '2026-12-20T09:00:00Z', by_user: 'ops1', by_role: 'operations', approx: 1 }); } catch (e) { }
try { H.ins('custody', { date: '2026-12-20', operation: op, side: 'العميل', amount: 5000, method: 'نقدي', received_by: 'سواق تجربة', review: 'معتمد', is_test: 0 }); } catch (e) { }
H.D.bump();

(async () => {
  const ck = H.sess(H.user('cl2', 'portal', { party: cl }));
  const r = await H.call('POST', '/api/portal/ops/' + op + '/custody-ack', { cookie: ck, body: { signer_kind: 'client' } });
  const j = r.json || {};
  N.ok(r.status === 200 && j.ok === true, 'إقرار العميل على العهدة بيتسجل من البوابة', 'status=' + r.status + ' · ' + String(r.body || '').slice(0, 200));
  N.ok(!!(j.double_ack && j.double_ack.client_ok === true),
    'نفس الإقرار بيتكتب في السجل اللي السواق بيقراه (الإقرار المزدوج) — مش في سجل العميل لوحده',
    'double_ack=' + JSON.stringify(j.double_ack === undefined ? 'مش موجود' : j.double_ack));
  let rows = null;
  try { rows = H.db.prepare('SELECT COUNT(*) c FROM custody_client_ack WHERE op=?').get(String(op)); } catch (e) { rows = { error: e.message }; }
  N.ok(!!(rows && rows.c > 0), 'سجل إقرار العميل اللي بوابة السواق بتقراه فيه صف للنقلة', JSON.stringify(rows));
  try { H.server.close(); } catch (e) { }
  N.done();
})();
