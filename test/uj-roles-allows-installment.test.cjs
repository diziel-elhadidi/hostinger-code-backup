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
  // العمود ناقص في قاعدة الهارنس (schema.sql بيعرّفه في كتلة JSON مش DDL) — بيتضاف هنا بـSQL مباشر
  for (const col of ['installment_decision', 'installment_decided_by', 'installment_decided_at']) { try { H.D.db.exec('ALTER TABLE offers ADD COLUMN ' + col + ' TEXT'); } catch (e) {} }
  N.ok(one("SELECT COUNT(*) c FROM pragma_table_info('offers') WHERE name LIKE 'installment_decided%'").c === 2, 'أعمدة قرار التقسيط موجودة قبل الفحص');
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
  // الاتجاه التاني: دور مش مسموح له بالتعديل لازم يترفض ٤٠٣ مش ٥٠٠
  H.D.db.prepare("INSERT INTO offers (code,date,client,status,installment_request,installment_count,price) VALUES (?,?,?,?,?,?,?)").run('ORD-RL-2', '2026-12-27', 'CD-RL1', 'جديد', 2, 2, 20000);
  const ops = H.user('roles_ops', 'ops');
  N.ok(one('SELECT COUNT(*) c FROM users WHERE id=?', ops).c === 1, 'فيكستشر المستخدم الثاني موجود بالقراءة', ops);
  const ck2 = H.sess(ops);
  const body2 = { decision: 'approve' };
  const r2 = await H.call('POST', '/api/offers/ORD-RL-2/installment-decision', { cookie: ck2, body: body2, headers: { 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(JSON.stringify(body2))) } });
  console.log('DECISION_OPS ' + r2.status + ' ' + String(r2.body || '').slice(0, 160));
  N.ok(r2.status === 403, 'دور ops بيترفض ٤٠٣', r2.status);
  N.done();
})();
