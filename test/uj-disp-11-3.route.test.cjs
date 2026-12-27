'use strict';
// UJ-DISP-11-3 — مطالبة النزاع المالي بتتقيد في الدفتر بانتظار اعتماد المحاسب.
//   العيب (380b1ef3^): مفيش مسار لقيد مطالبة النزاع — الحادث بيفضل بلا قيد.
//   الإصلاح: 380b1ef3 (claims.postClaim + راوت POST /api/incidents/<code>/claim).
//   القياس من الراوت الحقيقي.
//   node test/uj-disp-11-3.route.test.cjs
const N = require('./_named')('UJ-DISP-11-3');
const H = require('./_evharness').boot('disp113');

try { H.db.prepare("INSERT INTO parties (code,name,type,status,approval,is_test) VALUES ('C-113','طرف نزاع','عميل مباشر','نشط','معتمد',0)").run(); } catch (e) { console.log('WARN party', e.message); }
try { H.db.prepare("INSERT INTO incidents (code,date,type,severity,claim,status,created_at,party) VALUES ('INC-113-1','2026-12-20','نزاع مالي','متوسط',2500,'مفتوح','2026-12-20T10:00:00Z','C-113')").run(); } catch (e) { console.log('WARN inc', e.message); }
H.D.bump();

(async () => {
  const ck = H.sess(H.user('adm1', 'admin'));
  const r = await H.call('POST', '/api/incidents/INC-113-1/claim', { cookie: ck, body: { note: 'مطالبة نزاع', type: 'فاتورة عميل' } });
  const j = r.json || {};
  N.ok(r.status === 200, 'راوت قيد مطالبة النزاع بيرد ٢٠٠', 'status=' + r.status + ' · ' + String(r.body || '').slice(0, 200));
  let led = null;
  try { led = H.db.prepare("SELECT code,net,review FROM ledger ORDER BY id DESC LIMIT 1").get(); } catch (e) { led = null; }
  N.ok(/^TX-\d+/.test(String(j.ledger || '')) && Math.abs((+j.amount) - 2500) <= 0.011,
    'القيد اتكتب في الدفتر برقم TX ومبلغ المطالبة ٢٥٠٠', JSON.stringify(j));
  let inc = null;
  try { inc = H.db.prepare('SELECT claim_ledger FROM incidents WHERE code=?').get('INC-113-1'); } catch (e) { inc = null; }
  N.ok(!!(inc && String(inc.claim_ledger || '') === String(j.ledger || '')), 'الحادث اتربط بنفس القيد (claim_ledger)', JSON.stringify(inc) + ' · ' + String(j.ledger));
  try { H.server.close(); } catch (e) { }
  N.done();
})();
