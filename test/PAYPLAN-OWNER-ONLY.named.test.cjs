'use strict';
// test/PAYPLAN-OWNER-ONLY.named.test.cjs — تعديل جدول السداد للمالك وحده (قرار محمد ١٣ ديسمبر)
//   كان payplan.js:287 بيسيب admin/accountant/fin_mgr يعدّلوا (build · mark · cancel).
//   التيست بينادي الراوتر الحقيقي بدور محاسب وبدور المالك.
const H = require('./_evharness').boot('payplanown');
const D = require('../db');
const PP = require('../payplan');

const call = async (role, path, body) => {
  const p = String(path).replace(/^\/api\//, '').split('?')[0].split('/');
  const res = {};
  let out = null;
  const send = (r, c, o) => { res.code = c; out = o; };
  const mk = (st, m) => Object.assign(new Error(m), { status: st });
  try {
    await PP.route({ req: {}, res, p, method: 'POST', u: { username: role === 'owner' ? 'melhadidi' : 'acc1', role: role === 'owner' ? 'admin' : 'accountant' }, send, readBody: async () => body || {}, bad: (x) => mk(400, x), forbid: (x) => mk(403, x), nf: (x) => mk(404, x) });
  } catch (e) { return { code: e.status || 500, msg: e.message }; }
  return { code: res.code || 200, out };
};

(async () => {
  // المالك في النظام = حساب أدمن معلَّم في owner_accounts (نفس تعريف backupx.ownerNames)
  D.db.exec("CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT)");
  H.ins('users', { username: 'melhadidi', name: 'محمد', role: 'admin', active: 1, salt: 'x', hash: 'y', email: 'm@example.test' });
  D.db.prepare("INSERT INTO owner_accounts(username) VALUES('melhadidi')").run();
  const acc = await call('accountant', '/api/payplan/build', { op_code: 'OP-PP' });
  H.ok('PAYPLAN-OWNER-ONLY · المحاسب مرفوض على build ⇒ ٤٠٣', acc.code === 403, acc);
  H.ok('PAYPLAN-OWNER-ONLY · الرسالة بتقول إنه للمالك وحده', /مالك وحده/.test(String(acc.msg || '')), acc.msg);

  const acc2 = await call('accountant', '/api/payplan/mark', { id: 1, status: 'مدفوع' });
  H.ok('PAYPLAN-OWNER-ONLY · المحاسب مرفوض على mark ⇒ ٤٠٣', acc2.code === 403, acc2);

  const acc3 = await call('accountant', '/api/payplan/cancel', { op_code: 'OP-PP' });
  H.ok('PAYPLAN-OWNER-ONLY · المحاسب مرفوض على cancel ⇒ ٤٠٣', acc3.code === 403, acc3);

  // المالك بيعدّي (مش ٤٠٣) — ممكن يفشل لسبب تاني (نقلة مش موجودة) وده مقبول
  const own = await call('owner', '/api/payplan/build', { op_code: 'OP-PP' });
  H.ok('PAYPLAN-OWNER-ONLY · المالك مش مرفوض بصلاحية', own.code !== 403, own);

  // ومفيش مسار تاني بيكتب على الجدول من غير الفحص
  const fs = require('fs'), path = require('path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'payplan.js'), 'utf8');
  const posts = (src.match(/method === 'POST'/g) || []).length;
  const ownerChecks = (src.match(/if \(!_owner\)/g) || []).length;
  H.ok('PAYPLAN-OWNER-ONLY · كل مسارات الكتابة بتفحص المالك', ownerChecks >= posts, { posts, ownerChecks });

  H.done();
})();
