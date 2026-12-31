'use strict';
// DRIVER-ACTIVE-WITHOUT-IDENTITY — بند: «سواق نشط من غير هوية: حالته «نشط» بـphone:null ·
// national_id:null · license_status «غير مسجل» — ومن غير أي منع في النظام».
// المطلوب: مفيش سواق يتنشّط من غير هوية (رقم قومي + رخصة).
const N = require('./_named')('DRIVER-ACTIVE-WITHOUT-IDENTITY');
const H = require('./_evharness').boot('drvid');
(async () => {
  const ck = H.sess(H.user('qa-admin-drvid', 'admin'));
  const d = N.codeOf(H.D.insert('drivers', { name: 'سواق بلا هوية', phone: '01000003390', status: 'موقوف', approval: 'بانتظار الموافقة', is_test: 0 }, 'test'));
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { raw.prepare('UPDATE drivers SET is_test=0 WHERE code=?').run(d); } finally { raw.close(); }
  const r = await H.call('PUT', '/api/drivers/' + encodeURIComponent(d), { cookie: ck, body: { status: 'نشط' } });
  const row = H.D.db.prepare('SELECT status FROM drivers WHERE code=?').get(d) || {};
  N.ok(r.status === 400 || String(row.status || '') !== 'نشط', 'سواق من غير رقم قومي ورخصة مابيتنشّطش', 'resp=' + r.status + ' status=' + String(row.status) + ' ' + String(r.body || '').slice(0, 140));
  N.done();
})();
