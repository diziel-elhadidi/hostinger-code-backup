'use strict';
// CREDIT-LIMIT-ADMIN-SCREEN — تحديد حد الائتمان من داخل النظام، بمدير النظام بس، ومتسجل بمين وامتى.
const DIR = require('./_drill').mk('p03climit-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03climit');
const D = H.D;

const audits = () => { try { return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='credit_change'").get().c; } catch (e) { return -1; } };

(async () => {
  H.ins('parties', { code: 'C-P03CL', name: 'عميل حد ائتمان', type: 'عميل', active: 1, credit_limit: 0, is_test: 0 });

  const ops = H.user('ops_clim1', 'operations', { phone: '01000008803', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
  const r1 = await H.call('PUT', '/api/parties/C-P03CL', { cookie: H.sess(ops), body: { credit_limit: 50000 } });
  H.ok(r1.status === 403, 'CREDIT-LIMIT-ADMIN-SCREEN: موظف تشغيل ممنوع يحدد حد الائتمان', r1.status + ' ' + String(r1.body).slice(0, 120));
  H.ok(Number(D.db.prepare('SELECT credit_limit FROM parties WHERE code=?').get('C-P03CL').credit_limit) === 0, 'CREDIT-LIMIT-ADMIN-SCREEN: الحد ماتغيرش بعد الرفض');

  const adm = H.user('adm_clim1', 'admin', { phone: '01000008804', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
  const before = audits();
  const r2 = await H.call('PUT', '/api/parties/C-P03CL', { cookie: H.sess(adm), body: { credit_limit: 50000 } });
  H.ok(r2.status === 200, 'CREDIT-LIMIT-ADMIN-SCREEN: مدير النظام بيحدد الحد من داخل النظام', r2.status + ' ' + String(r2.body).slice(0, 120));
  H.ok(Number(D.db.prepare('SELECT credit_limit FROM parties WHERE code=?').get('C-P03CL').credit_limit) === 50000, 'CREDIT-LIMIT-ADMIN-SCREEN: الحد اتخزن ٥٠٠٠٠');
  H.ok(audits() === before + 1, 'CREDIT-LIMIT-ADMIN-SCREEN: التغيير اتسجل في التدقيق (credit_change)', before + ' → ' + audits());
  const a = D.db.prepare("SELECT user, detail FROM audit WHERE action='credit_change' ORDER BY id DESC LIMIT 1").get();
  H.ok(a && /adm_clim1/.test(String(a.user)) && /credit_limit/.test(String(a.detail)), 'CREDIT-LIMIT-ADMIN-SCREEN: التدقيق فيه مين غيّر وإيه الحقل', JSON.stringify(a));

  H.done();
})();
