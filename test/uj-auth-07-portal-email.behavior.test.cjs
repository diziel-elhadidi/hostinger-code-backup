'use strict';
// needs: empty-db
// ============================================================================
// UJ-AUTH-07 — حساب بوابة من غير إيميل مرفوض (كود الدخول بيتبعت على الإيميل)
//   العيب: تفعيل طلب انضمام كان بيعمل حساب «بوابة» بإيميل فاضي — يعني العميل
//   مالوش طريقة يستلم كود الدخول، والحساب بيقف على الفاضي.
//   القياس سلوكي: نتيجة التفعيل نفسها + الإيميل المخزّن على الحساب بعدها.
//   الإصلاح: 1252c578 · الأب: 1252c578^
//   node test/uj-auth-07-portal-email.behavior.test.cjs
// ============================================================================
const H = require('./_evharness').boot('auth07');
const OB = require('../onboard');
(async () => {
  const admin = { id: 1, username: 'qa-adm', role: 'admin' };
  const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  const mkSignup = (username, email) => {
    const uid = Number(H.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,phone,created_at,email) VALUES(?,?,?,?,?,1,?,?,?)")
      .run(username, 'متقدم ' + username, 'client', 's', 'h', '0100000' + String(1000 + Math.floor(Math.random() * 8000)), H.D.now(), email || null).lastInsertRowid);
    const sid = Number(H.db.prepare("INSERT INTO signups(user_id,kind,name,phone,status,created_at,email,client_class) VALUES(?,?,?,?,?,?,?,?)")
      .run(uid, 'client', 'شركة ' + username, '0100000' + String(1000 + Math.floor(Math.random() * 8000)), 'بانتظار المراجعة', H.D.now(), email || null, 'شركة').lastInsertRowid);
    return { uid, s: H.db.prepare('SELECT * FROM signups WHERE id=?').get(sid) };
  };

  // ١) من غير إيميل — لازم يترفض
  const a = mkSignup('qa-portal-noemail', null);
  let err = null, ref = null;
  try { ref = OB.convert(a.s, { client_class: 'شركة' }, admin, bad); } catch (e) { err = e; }
  H.ok('تفعيل حساب بوابة من غير إيميل بيترفض', !!err, ref && ('اتعمل حساب: ' + ref));
  H.ok('والرسالة بتقول إن الإيميل مطلوب', !!err && /إيميل/.test(String(err.message)), err && err.message);
  const roleA = (H.db.prepare('SELECT role,email FROM users WHERE id=?').get(a.uid) || {});
  H.ok('والحساب ما اتحولش لبوابة', roleA.role !== 'portal', JSON.stringify(roleA));

  // ٢) فيه إيميل — التفعيل بيمشي والإيميل بيتخزن على الحساب
  const b2 = mkSignup('qa-portal-email', 'client.qa@example.com');
  let ref2 = null, err2 = null;
  try { ref2 = OB.convert(b2.s, { client_class: 'شركة' }, admin, bad); } catch (e) { err2 = e; }
  H.ok('تفعيل حساب بوابة بإيميل بيمشي', !!ref2 && !err2, err2 && err2.message);
  const u2 = (H.db.prepare('SELECT role,email FROM users WHERE id=?').get(b2.uid) || {});
  H.ok('والحساب بقى بوابة', u2.role === 'portal', JSON.stringify(u2));
  H.ok('والإيميل اتخزن على الحساب نفسه', String(u2.email || '') === 'client.qa@example.com', u2.email);
  process.exit(H.done ? H.done() : (H.fails ? 1 : 0));
})();
