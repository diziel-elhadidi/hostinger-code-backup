'use strict';
// UJ-ROLES-ALLOWS: قرار التقسيط على الطلب لازم يرد ٢٠٠ مش ٥٠٠ (roles.allows)
const N = require('./_named')('UJ-ROLES-ALLOWS');
const H = require('./_evharness').boot('rolesallow');
(async () => {
  const one = (sql, ...a) => H.D.db.prepare(sql).get(...a);
  H.ins('parties', { code: 'CD-RL1', name: 'عميل تقسيط', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  N.ok(one('SELECT COUNT(*) c FROM parties WHERE code=?', 'CD-RL1').c === 1, 'فيكستشر الطرف موجود بالقراءة');
  H.D.db.prepare("INSERT INTO offers (code,date,client,status,installment_request,installment_count,price) VALUES (?,?,?,?,?,?,?)").run('ORD-RL-1', '2026-12-27', 'CD-RL1', 'جديد', 3, 3, 30000);
  N.ok(one('SELECT COUNT(*) c FROM offers WHERE code=?', 'ORD-RL-1').c === 1, 'فيكستشر الطلب موجود بالقراءة');
  const staff = H.user('roles_admin', 'admin');
  N.ok(one('SELECT COUNT(*) c FROM users WHERE id=?', staff).c === 1, 'فيكستشر المستخدم موجود بالقراءة', staff);
  const ck = H.sess(staff);
  const body = { decision: 'approve' };
  const r = await H.call('POST', '/api/offers/ORD-RL-1/installment-decision', { cookie: ck, body, headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(JSON.stringify(body))) } });
  console.log('DECISION ' + r.status + ' ' + String(r.body || '').slice(0, 200));
  N.ok(r.status === 200, 'قرار التقسيط رجع ٢٠٠', r.status + ' ' + String(r.body || '').slice(0, 200));
  const aud = one("SELECT COUNT(*) c FROM audit WHERE action='installment_decision' AND code='ORD-RL-1'").c;
  console.log('AUDIT_ROWS ' + aud);
  N.ok(aud >= 1, 'القرار اتسجل في التدقيق', aud);
  N.done();
})();
