'use strict';
// FEAT-CONTACT-INVITES — دعوة جهة اتصال من داخل التطبيق: مسار API بيعمل رابط دعوة لرقم من جهات الاتصال.
const N = require('./_named')('FEAT-CONTACT-INVITES');
const H = require('./_evharness').boot('g3a-invites');
(async () => {
  const owner = H.user('inv_owner', 'admin', { is_owner: 1 });
  try { H.D.db.prepare("INSERT OR IGNORE INTO owner_accounts(username) VALUES(?)").run('inv_owner'); } catch (e) { console.log('OWNER_ERR', e.message); }
  const ck = H.sess(owner);
  const r = await H.call('POST', '/api/invite-links', { cookie: ck, body: { kind: 'client', phone: '01000000009', name: 'جهة اتصال' } });
  N.ok(r.status === 200, 'مسار دعوة جهة اتصال موجود', r.status + ' ' + r.body.slice(0, 200));
  const j = r.json || {};
  N.ok(!!j.code, 'الرابط اتولد بكود', j.code);
  N.ok(/^\/join\?c=/.test(String(j.url || '')), 'الرابط بيوصّل لصفحة الانضمام', j.url);
  N.ok(String(j.phone || '') === '01000000009', 'الرقم اتسجل على الدعوة', j.phone);
  const link = j.code ? H.D.db.prepare('SELECT * FROM invite_links WHERE code=?').get(String(j.code).toLowerCase()) : null;
  N.ok(!!link && String(link.recipient || '') === '01000000009', 'الدعوة محفوظة برقم جهة الاتصال', link && link.recipient);
  const bad = await H.call('POST', '/api/invite-links', { cookie: ck, body: { kind: 'client', phone: '12' } });
  N.ok(bad.status === 400, 'رقم غلط بيترفض برسالة', bad.status + ' ' + bad.body.slice(0, 120));
  const noOwner = H.sess(H.user('inv_sales', 'sales'));
  const forb = await H.call('POST', '/api/invite-links', { cookie: noOwner, body: { kind: 'client', phone: '01000000010' } });
  N.ok(forb.status === 403, 'غير المالك مابيعملش دعوات', forb.status);
  N.done();
})();
