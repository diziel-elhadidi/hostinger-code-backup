'use strict';
// كود دخول بالإيميل لحسابات البوابة (عملاء وملاك): 6 أرقام صالحة 5 دقايق، استخدام واحد، 5 محاولات.
// التحقق بخطوتين للموظفين إجباري بعد مهلة 7 أيام من أول دخول بعد التفعيل. (REQ-A46 مرحلة 1، تطبيق الموبايل مرحلة 2)
const crypto = require('crypto'); const D = require('./db'); const K = require('./compute');
D.db.exec('CREATE TABLE IF NOT EXISTS login_otp (user_id INTEGER PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL)');
{ const lc = new Set(D.db.prepare('PRAGMA table_info(login_otp)').all().map((r) => r.name));
  if (!lc.has('csalt')) D.db.exec('ALTER TABLE login_otp ADD COLUMN csalt TEXT');      // ملح عشوائي لكل كود
  if (!lc.has('nonce')) D.db.exec('ALTER TABLE login_otp ADD COLUMN nonce TEXT'); }     // ربط الكود بمحاولة الدخول/الجهاز
if (!D.db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'twofa_grace')) D.db.exec('ALTER TABLE users ADD COLUMN twofa_grace TEXT');
const TTL = 5 * 60 * 1000, MAX_TRIES = 5, COOLDOWN = 30 * 1000;
// بند ٤٧٨ (2026-12-18): مفيش رقم مهلة في الملف ده — المصدر الوحيد هو twofa.js (GRACE_DEFAULT + graceDays).
const GRACE_DAYS = require('./twofa').GRACE_DEFAULT;
const graceDays = () => require('./twofa').graceDays();
const NON_STAFF = ['portal', 'driver', 'applicant', 'agent'];
const staffRole = (role) => !NON_STAFF.includes(role);
const hashOf = (u, code, salt) => crypto.createHash('sha256').update(`${salt || ''}|${u.id}|${u.salt || ''}|${code}`).digest('hex');
const SECURE_CK = () => process.env.COOKIE_SECURE !== '0';   // Secure افتراضيًا، زي كوكي الجلسة في server.js (2026-12-09)
const mask = (e) => { const [a, b] = String(e).split('@'); return (a.length <= 2 ? a[0] : a.slice(0, 2)) + '***@' + b; };
const sha = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');
function issue(u, did) {   // يرجع { code, cookie } أو null لو لا يزال في فترة الانتظار بين الإرسالين
  const row = D.db.prepare('SELECT sent_at FROM login_otp WHERE user_id=?').get(u.id); if (row && Date.now() - row.sent_at < COOLDOWN) return null;
  const code = String(crypto.randomInt(100000, 1000000));
  try { require('./otpdevlog').log('login_otp', (u && u.username) || '', code); } catch (e) {}
  const salt = crypto.randomBytes(12).toString('hex');       // ملح لكل كود
  const nonce = crypto.randomBytes(24).toString('hex');      // مربوط بالمحاولة دي بس
  D.db.prepare('INSERT OR REPLACE INTO login_otp(user_id,hash,expires,attempts,sent_at,csalt,nonce) VALUES(?,?,?,?,?,?,?)')
    .run(u.id, hashOf(u, code, salt), Date.now() + TTL, 0, Date.now(), salt, sha(nonce) + '|' + (did ? sha(did) : ''));
  return { code, cookie: `dzo=${nonce}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${Math.floor(TTL / 1000)}${SECURE_CK() ? '; Secure' : ''}` };
}
// ربط الكود بجهاز المحاولة (إجباري): المتصفح بكوكي dzo، وتطبيق الموبايل بنفس did (بيحفظ الجلسة و did بس وعمره ما يرجّع dzo).
function bindOf(req) {
  const h = (req && req.headers) || {}; const ck = (n) => (String(h.cookie || '').match(new RegExp('(?:^|;\\s*)' + n + '=([^;]+)')) || [])[1];
  // 2026-12-20 (بند «تطبيق العميل: كود الإيميل بيترفض دايمًا»): تطبيق الموبايل معندوش جرّة كوكيز،
  // فـdzo بيرمي وdid بيتولّد جديد كل طلب → التحقق كان بيرجع false دايمًا. التطبيق بيبعت نفس المعرّف
  // في هيدر x-device-id، وبنقبله كربط صريح (32 hex) بدل الكوكي.
  const hdr = String(h['x-device-id'] || '').trim().toLowerCase();
  if (/^[a-f0-9]{32}$/.test(hdr)) return { nonce: ck('dzo'), did: hdr };
  return { nonce: ck('dzo'), did: String(h['x-app-area'] || '').trim() ? ck('did') : undefined };
}
function verify(u, code, bind) {
  const row = D.db.prepare('SELECT * FROM login_otp WHERE user_id=?').get(u.id); const c = String(code || '').replace(/\D/g, '');
  if (!row || Date.now() > row.expires || row.attempts >= MAX_TRIES) return false;
  const [wantNonce, wantDid] = String(row.nonce || '').split('|'); const { nonce, did } = bind || {};
  if (!((nonce && sha(nonce) === wantNonce) || (did && wantDid && sha(did) === wantDid))) return false;
  const a = Buffer.from(hashOf(u, c, row.csalt || '')), b = Buffer.from(row.hash);
  if (c.length === 6 && a.length === b.length && crypto.timingSafeEqual(a, b)) { D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(u.id); return true; }
  D.db.prepare('UPDATE login_otp SET attempts=attempts+1 WHERE user_id=?').run(u.id); return false;
}
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// مهلة الموظف: بتبدأ أول مرة يدخل (أو يفتح النظام) بعد التفعيل، وبتتحفظ
const TWOFA_DEADLINE = () => String(D.getSettings().twofa_deadline || '2027-01-15');   // 2026-12-07: الافتراضي بقى 15 يناير 2027 (إجابة محمد)   // PH-14-F04 (قرار Main): مهلة ثابتة لكل الموظفين لحد التاريخ ده لما require_2fa يتفعّل
const isOwnerId = (id) => { try { const r = D.db.prepare('SELECT username,role FROM users WHERE id=?').get(id); return !!r && require('./backupx').isOwner(r); } catch { return false; } };   // حساب المالك ما بيتقفلش

// 2026-12-11: إيقاف مؤقت للتحقق بخطوتين — settings.twofa_paused='1' (بأمر محمد) — الإرجاع بمسح المفتاح
const __paused2fa = () => { try { return !!require('./twofa').policy().paused; } catch (e) { return false; } };
// بند 338 (الموانع — قرار محمد): صلاحية فلوس أو إدارة = تفعيل التوثيق من أول يوم، مفيش مهلة 7 أيام. مهلة الباسورد
// بس مقبولة لموظف عادي بس. بنعيد استخدام آلية «إلزام حساب بعينه» (twofa_enroll_required) اللي اتقررت قبل كده —
// بيدخل مرة واحدة بالباسورد (نفس اليوم اللي اتحدد فيه الدور)، وبعدها مقفول لحد ما يفعّل تطبيق التوثيق.
const PRIV_ROLES = ['admin', 'executive', 'accountant', 'fin_mgr', 'acc_mgr'];
function graceOf(id) {
  if (__paused2fa()) return null;
  const r = D.db.prepare('SELECT role,totp_enabled,twofa_grace,twofa_enroll_required FROM users WHERE id=?').get(id); if (!r || !staffRole(r.role) || r.totp_enabled) return null;
  if (PRIV_ROLES.includes(r.role) && !r.twofa_enroll_required && !isOwnerId(id)) {
    try { D.db.prepare('UPDATE users SET twofa_enroll_required=1, twofa_enroll_set_at=? WHERE id=?').run(new Date().toISOString(), id); D.audit('النظام', 'twofa_enroll_required_auto', 'users', String(id), { role: r.role, why: 'بند 338' }); } catch (e) {}
    return TWOFA_DEADLINE();
  }
  if (D.getSettings().require_2fa) return TWOFA_DEADLINE();
  if (!r.twofa_grace) { const g = addDays(K.todayISO(), graceDays()); D.db.prepare('UPDATE users SET twofa_grace=? WHERE id=?').run(g, id); return g; } return r.twofa_grace;
}
const enforced = (id) => {
  const r = D.db.prepare('SELECT role,totp_enabled,twofa_enroll_required,twofa_enroll_set_at,last_login FROM users WHERE id=?').get(id);
  if (!r) return false;
  // إلزام تفعيل مصادق لحساب بعينه (قرار محمد 2026-12-15): بيسبق الإيقاف العام وإعفاء المالك،
  //   ويبدأ من أول دخول بعد التفعيل لا على الجلسة العاملة
  if (r.twofa_enroll_required && !r.totp_enabled) {
    const _set = r.twofa_enroll_set_at ? Date.parse(r.twofa_enroll_set_at) : 0;
    const _seen = r.last_login ? Date.parse(r.last_login) : 0;
    if (!_set || (_seen && _seen >= _set)) return true;
  }
  if (__paused2fa()) return false;
  if (!staffRole(r.role) || r.totp_enabled) return false; if (isOwnerId(id)) return false; if (D.getSettings().require_2fa) return K.todayISO() > TWOFA_DEADLINE(); const g = graceOf(id); return !!g && K.todayISO() > g; };
const info = (id) => { const r = D.db.prepare('SELECT role,totp_enabled FROM users WHERE id=?').get(id); if (!r) return null; const mand = staffRole(r.role) && !__paused2fa(); return { enabled: !!r.totp_enabled, class: mand ? 'mandatory' : 'optional', required: mand, grace_until: (mand && !r.totp_enabled) ? graceOf(id) : null, enforced: enforced(id) }; };

// جهاز موثوق: بعد نجاح كود التطبيق ممكن المستخدم يختار "تذكر الجهاز 30 يوم". الكوكي dtd عشوائي والمخزّن هاش فقط،
// وبيتبطل تلقائيًا لو اتغيرت كلمة المرور أو اتعاد ضبط التحقق (البصمة fp).
D.db.exec('CREATE TABLE IF NOT EXISTS trusted_devices (hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, fp TEXT NOT NULL, expires INTEGER NOT NULL)');
const TRUST_DAYS = 30;
const fpOf = (u) => sha(`${u.hash || ''}|${u.totp_secret || ''}`);
function trustIssue(u, secure) {
  const tok = crypto.randomBytes(32).toString('hex'); D.db.prepare('DELETE FROM trusted_devices WHERE expires<?').run(Date.now());
  D.db.prepare('INSERT INTO trusted_devices VALUES(?,?,?,?)').run(sha(tok), u.id, fpOf(u), Date.now() + TRUST_DAYS * 86400000);
  return `dtd=${tok}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${TRUST_DAYS * 86400}${secure ? '; Secure' : ''}`;
}
function trustOk(u, tok) {
  if (!tok) return false; const r = D.db.prepare('SELECT * FROM trusted_devices WHERE hash=?').get(sha(tok));
  return !!r && r.user_id === u.id && r.expires > Date.now() && r.fp === fpOf(u);
}
// 2026-12-08: الإجبار والمنح بقوا تابعين لسياسة twofa.js (أدمن + الحسابات المالية بس) بدل «كل الموظفين».
// staffRole هنا يبقى محليًا لأنه يحكم كود الدخول بالإيميل للموظفين (إعداد staff_login_otp).
const __TF = require('./twofa');
// 2026-12-11: استثناء عرض تجريبي - demo-staff معفي من اجبار 2FA لحد ما نافذة .dzops-open-until تقفل
const __demoGate = () => { try { const t = Date.parse(require('fs').readFileSync(require('path').join(__dirname, '.dzops-open-until'), 'utf8').trim()); return !!t && Date.now() < t; } catch (e) { return false; } };
const __demoStaff = (id) => { try { const r = D.db.prepare('SELECT username FROM users WHERE id=?').get(id); return !!(r && r.username === 'demo-staff'); } catch (e) { return false; } };
module.exports = { trustIssue, trustOk, TRUST_DAYS, issue, verify, bindOf, mask, staffRole, TTL, GRACE_DAYS, graceDays, TWOFA_DEADLINE,
  graceOf: (id) => __TF.graceOf(id),
  enforced: (id) => {
    // إلزام تفعيل مصادق لحساب بعينه بيسبق الإيقاف العام (قرار محمد 2026-12-15)
    try {
      const r = D.db.prepare('SELECT totp_enabled,twofa_enroll_required,twofa_enroll_set_at,last_login FROM users WHERE id=?').get(id);
      if (r && r.twofa_enroll_required && !r.totp_enabled) {
        const _s = r.twofa_enroll_set_at ? Date.parse(r.twofa_enroll_set_at) : 0;
        const _l = r.last_login ? Date.parse(r.last_login) : 0;
        if (!_s || (_l && _l >= _s)) return true;
      }
    } catch (e) { /* الفحص ما يوقفش الدخول */ }
    return __paused2fa() ? false : ((__demoGate() && __demoStaff(id)) ? false : enforced(id));
  },   // 2026-12-11 (EX-000020): الإيقاف المؤقت يُحترم على المسار الحقيقي — كان يعدي على twofa.js الذي لا يرى twofa_paused
  info: (id) => { if (__paused2fa()) { const rr = D.db.prepare('SELECT role,totp_enabled FROM users WHERE id=?').get(id); if (!rr) return null; return { enabled: !!rr.totp_enabled, class: 'optional', required: false, grace_until: null, enforced: false }; } const r = __TF.info(id); return ((__demoGate() && __demoStaff(id) && r) ? Object.assign({}, r, { required: false, class: 'optional', grace_until: null, enforced: false }) : r); } };

// ROLE-LISTS-EXPORTED (١ يناير ٢٠٢٧): القوايم دي كانت حبيسة جوه الملف — مفيش مصدر واحد
// للصلاحيات بسببها. تصدير بحت، مفيش سلوك بيتغيّر.
try { module.exports.PRIV_ROLES = PRIV_ROLES; } catch (e) {}
