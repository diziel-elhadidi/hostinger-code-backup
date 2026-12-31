'use strict';
// «نسيت كلمة المرور» (قرار المالك 51997993 عبر Main): استرجاع ذاتي بكود إيميل فقط.
// القواعد: إيميل فقط، رسالة عامة دايمًا (ممنوع تسريب هل الحساب موجود)، كود 6 أرقام صالح 10 دقايق واستخدام واحد،
// 5 محاولات كود كحد أقصى، فاصل 60 ثانية بين الطلبات و3 أكواد في الساعة لكل حساب، كل شيء يُسجل في audit،
// والحسابات من غير إيميل خارج التدفق وتُتعامل يدويًا من شاشة المستخدمين (نفس الرد العام يرجع).
// وكمان حسابا elhadidi (المالك) وadmin ممنوعين من الاسترجاع الذاتي نهائيًا ويتعاملوا يدويًا فقط (قرار المالك 52025663 عبر Main)، والرد العام يبقى نفسه من غير كشف.
// بعد النجاح: كل الجلسات القديمة بتتلغي، والأجهزة الموثوقة بتبطل تلقائيًا (بصمتها فيها هاش الباسورد)،
// وبيتبعت إيميل تنبيه «اتغيرت كلمة مرورك» (best-effort)، وكلمة السر الجديدة بتعدي على سياسة password.js.
const crypto = require('crypto'); const D = require('./db'); const ML = require('./mail'); const PW = require('./password');
D.db.exec('CREATE TABLE IF NOT EXISTS pw_reset (user_id INTEGER PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, sent_at INTEGER NOT NULL, req_count INTEGER NOT NULL DEFAULT 1, req_window INTEGER NOT NULL, verified INTEGER NOT NULL DEFAULT 0, rtoken TEXT)');
{ const pc = new Set(D.db.prepare('PRAGMA table_info(pw_reset)').all().map((r) => r.name));
  if (!pc.has('csalt')) D.db.exec('ALTER TABLE pw_reset ADD COLUMN csalt TEXT');
  if (!pc.has('ltoken')) D.db.exec('ALTER TABLE pw_reset ADD COLUMN ltoken TEXT');   // 2026-12-21 (طلب محمد): لينك استرجاع ٣٠ دقيقة مرة واحدة
  if (!pc.has('lexp')) D.db.exec('ALTER TABLE pw_reset ADD COLUMN lexp INTEGER'); }   // 2026-12-08 (أمن): ملح عشوائي لكل كود
D.db.exec('CREATE TABLE IF NOT EXISTS pw_email_req (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, email TEXT NOT NULL, phone TEXT, ip TEXT, at TEXT NOT NULL, status TEXT NOT NULL DEFAULT \'pending\', decided_by TEXT, decided_at TEXT)');   // D8: طلبات إضافة إيميل لحساب قديم مالوش إيميل
const TTL = 10 * 60 * 1000, LINK_TTL = 30 * 60 * 1000, MAX_TRIES = 5, COOLDOWN = 60 * 1000, MAX_REQ_HOUR = 3;
const STAFF_ROLES = ['admin', 'executive', 'sales', 'operations', 'accountant', 'data', 'hr'];
const MANUAL_ONLY = ['admin']; // 2026-12-21 (طلب محمد): المالك بقى يقدر يسترجع بنفسه من الإيميل — admin العام يفضل يدوي
const NO_EMAIL_MSG = 'هذا الحساب ليس له إيميل — تواصل مع الدعم';
const MANUAL_MSG = 'استرجاع كلمة المرور لهذا الحساب يدوي — تواصل مع الدعم';
const GENERIC = 'إن كان هذا الحساب موجودًا وله إيميل، فسيصله كود من 6 أرقام خلال دقائق. لم يصلك؟ تأكد من الاسم أو تواصل مع مدير النظام.';
function baseUrl() {   // أساس اللينك في إيميل الاسترجاع
  const e = String(process.env.DIZIEL_BASE_URL || '').trim(); if (e) return e.replace(/\/$/, '');
  try { if (D.isTestEnv()) return 'https://test.diziel.app'; } catch (x) {}
  return 'https://dashboard.diziel.app';
}
const hashOf = (u, code, salt) => crypto.createHash('sha256').update(`${salt || ''}|${u.id}|${u.salt || ''}|${code}`).digest('hex');
const sha = (x) => crypto.createHash('sha256').update(String(x)).digest('hex');
// PWRESET-FINDUSER (٢٩ ديسمبر ٢٠٢٦): الشرط كان `lower(username)=? OR lower(email)=? OR phone=? AND active=1`
// — الـAND كان لازق في فرع الموبايل بس، فحساب غير نشط بنفس اسم المستخدم كان بيتاخد قبل الحساب النشط،
// والكود يتولد على صف والتحقق يدوّر في صف تاني ⇒ «الكود غير صحيح» على طول. بقى: الأقواس صح،
// والحساب النشط أولًا، وأي صيغة للموبايل (‎+20 / 0 / بدون) بتتوحّد.
function findUser(key) {
  const k = String(key || '').trim(); if (!k || k.length > 120) return null;
  const low = k.toLowerCase();
  const ph = String(k).replace(/[^\d]/g, '');
  const phVariants = [];
  if (ph) { phVariants.push(ph); if (ph.startsWith('20') && ph.length > 10) phVariants.push('0' + ph.slice(2)); if (ph.startsWith('0')) phVariants.push('20' + ph.slice(1)); }
  const row = D.db.prepare("SELECT * FROM users WHERE (lower(username)=? OR lower(email)=? OR phone IN (" + phVariants.map(() => '?').join(',') + ")) AND active=1 ORDER BY (CASE WHEN lower(username)=? THEN 0 WHEN lower(email)=? THEN 1 ELSE 2 END) LIMIT 1").get(low, low, ...phVariants, low, low);
  if (row) return row;
  if (!phVariants.length) return null;
  return D.db.prepare("SELECT * FROM users WHERE phone IN (" + phVariants.map(() => '?').join(',') + ") AND active=1 ORDER BY id LIMIT 1").get(...phVariants) || null;
}
async function mailTo(u, subject, lines, echoTag) {
  if (process.env.DIZIEL_OTP_ECHO_FILE) { const m0 = echoTag || ((lines.join(' ').match(/\b\d{6}\b/) || [''])[0]); require('./otpecho').append(u.username, m0); return true; }
  try { const m = ML.render(subject, lines); const r = await ML.send([{ to: String(u.email).trim(), subject, text: m.text, html: m.html }]); return !!r.sent; } catch { return false; }
}
// 1) طلب كود. يرجع نفس الرد العام في كل الحالات (موجود/غير موجود/لا إيميل/خنق) — لا أي فرق في الشكل أو التوقيت المتعمد.
async function request(key) {
  const u = findUser(key);
  const em = u && String(u.email || '').trim();
  if (!u) { D.audit('-', 'pw_reset_request', 'users', String(key).slice(0, 40), { sent: false, why: 'no_user' }); return { msg: GENERIC }; }
  // قرار المالك (10 ديسمبر 2026): الحساب الذي ليس له إيميل يرى «الحساب ده مالوش إيميل — كلّم الدعم» بدل شاشة كود مستحيلة
  if (!ML.EMAIL_RE.test(em)) { D.audit(u.username, 'pw_reset_request', 'users', u.username, { sent: false, why: 'no_email' }); return { msg: GENERIC, no_email: true, support: NO_EMAIL_MSG }; }
  if (MANUAL_ONLY.includes(u.username)) { D.audit(u.username, 'pw_reset_request', 'users', u.username, { sent: false, why: 'manual_only' }); return { msg: GENERIC, no_email: true, support: MANUAL_MSG }; }
  const now = Date.now(); const row = D.db.prepare('SELECT * FROM pw_reset WHERE user_id=?').get(u.id); const _prev = row ? Object.assign({}, row) : null;   // PWRESET-KEEP-CODE: نسخة من الكود القديم قبل أي استبدال
  if (row && now - row.sent_at < COOLDOWN) { D.audit(u.username, 'pw_reset_request', 'users', u.username, { sent: false, why: 'cooldown' }); return { msg: GENERIC }; }
  if (row && now - row.req_window < 3600000 && row.req_count >= MAX_REQ_HOUR) { D.audit(u.username, 'pw_reset_request', 'users', u.username, { sent: false, why: 'hourly_cap' }); return { msg: GENERIC }; }
  const code = String(crypto.randomInt(100000, 1000000));
  const csalt = crypto.randomBytes(12).toString('hex');
  const cnt = row && now - row.req_window < 3600000 ? row.req_count + 1 : 1;
  const lt = crypto.randomBytes(24).toString('hex');
  D.db.prepare('INSERT OR REPLACE INTO pw_reset(user_id,hash,expires,attempts,sent_at,req_count,req_window,verified,rtoken,csalt,ltoken,lexp) VALUES(?,?,?,?,?,?,?,0,NULL,?,?,?)').run(u.id, hashOf(u, code, csalt), now + TTL, 0, now, cnt, now, csalt, sha(lt), now + LINK_TTL);
  const link = baseUrl() + '/reset.html?t=' + lt;
  const ok = await mailTo(u, 'استرجاع كلمة المرور — ديزل', [`افتح هذا الرابط وحدد كلمة مرور جديدة: ${link}`, 'الرابط صالح 30 دقيقة ويُستخدم مرة واحدة.', `أو اكتب الكود: ${code} (صالح 10 دقايق).`, 'لو ما طلبتش استرجاع كلمة المرور، تجاهل الرسالة وكلمة مرورك زي ما هي.']);
  // PWRESET-KEEP-CODE (٢٩ ديسمبر ٢٠٢٦): لو الإيميل ماطلعش، الصف الجديد كان بيفضل مكان القديم — يعني الكود
  // اللي وصل المستخدم في الإيميل القديم بيتلغي والجديد مابيوصلش، ويقعد يقول «الكود غير صحيح» للأبد.
  // دلوقتي: فشل الإرسال = نرجّع الكود القديم زي ما كان (لو كان لسه في صلاحيته).
  if (!ok && _prev) D.db.prepare('INSERT OR REPLACE INTO pw_reset(user_id,hash,expires,attempts,sent_at,req_count,req_window,verified,rtoken,csalt,ltoken,lexp) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(_prev.user_id, _prev.hash, _prev.expires, _prev.attempts, _prev.sent_at, _prev.req_count, _prev.req_window, _prev.verified, _prev.rtoken, _prev.csalt || null, _prev.ltoken || null, _prev.lexp || null);
  D.audit(u.username, 'pw_reset_request', 'users', u.username, { sent: ok, why: ok ? 'sent' : 'mail_failed', kept_previous: !ok && !!_prev });
  return { msg: GENERIC };
}
// 2) التحقق من الكود: يرجّع reset_token صالح لنفس مدة الكود، أو نفس الخطأ العام في كل حالات الفشل.
function verify(key, code) {
  const u = findUser(key); const c = String(code || '').replace(/\D/g, '');
  const row = u && D.db.prepare('SELECT * FROM pw_reset WHERE user_id=?').get(u.id);
  if (!row || Date.now() > row.expires || row.attempts >= MAX_TRIES || c.length !== 6) { if (row && c.length === 6) D.db.prepare('UPDATE pw_reset SET attempts=attempts+1 WHERE user_id=?').run(u.id); if (u) D.audit(u.username, 'pw_reset_code_fail', 'users', u.username, { tries: row ? row.attempts + 1 : 0 }); return null; }
  const a = Buffer.from(hashOf(u, c, row.csalt || '')), b = Buffer.from(row.hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { D.db.prepare('UPDATE pw_reset SET attempts=attempts+1 WHERE user_id=?').run(u.id); D.audit(u.username, 'pw_reset_code_fail', 'users', u.username, { tries: row.attempts + 1 }); return null; }
  const tok = crypto.randomBytes(24).toString('hex');
  D.db.prepare('UPDATE pw_reset SET verified=1, rtoken=? WHERE user_id=?').run(sha(tok), u.id);
  D.audit(u.username, 'pw_reset_code_ok', 'users', u.username);
  return tok;
}
// 3) تعيين كلمة المرور الجديدة بالـreset_token. استخدام واحد، وبيمسح كل الجلسات ويبعت تنبيه.
async function confirm(token, pw1, pw2) {
  const t = String(token || ''); if (!/^[a-f0-9]{48}$/.test(t)) return { error: 'انتهت صلاحية الاسترجاع. اطلب رابطًا جديدًا.' };
  let row = D.db.prepare('SELECT * FROM pw_reset WHERE rtoken=?').get(sha(t));
  if (!row || !row.verified || Date.now() > row.expires) row = D.db.prepare('SELECT * FROM pw_reset WHERE ltoken=? AND lexp>?').get(sha(t), Date.now());   // 2026-12-21: توكن اللينك (٣٠ دقيقة، مرة واحدة)
  const u = row && D.db.prepare('SELECT * FROM users WHERE id=?').get(row.user_id);
  if (!row || !u) return { error: 'انتهت صلاحية الاسترجاع. اطلب رابطًا جديدًا.' };
  if (String(pw1) !== String(pw2)) return { error: 'كلمتا السر غير متطابقتين' };
  const weak = PW.weakReason(String(pw1), { staff: STAFF_ROLES.includes(u.role), username: u.username, phone: u.phone, name: u.name });
  if (weak) return { error: weak };
  const hs = D.hashPw(String(pw1));
  D.db.prepare('UPDATE users SET salt=?,hash=?,must_change=0 WHERE id=?').run(hs.salt, hs.hash, u.id);
  require('./authtok').endSessions(u.id);   // إنهاء كل الجلسات القديمة + توكنات التحديث (بند 479)
  D.db.prepare('DELETE FROM pw_reset WHERE user_id=?').run(u.id);
  D.bump(); D.audit(u.username, 'pw_reset_done', 'users', u.username);
  await mailTo(u, 'اتغيرت كلمة مرور حسابك — ديزل', ['تغيّرت كلمة مرور حسابك الآن، وخرجت كل الأجهزة التي كانت داخلة.', 'إن كنت أنت من فعل ذلك فلا تفعل شيئًا. وإن لم تكن أنت: تواصل مع مدير النظام فورًا.'], 'RESETDONE');
  return { ok: true };
}
// 4) «ضيف إيميل» (قرار المالك 10 ديسمبر): الحساب القديم الذي ليس له إيميل يسجّل طلبًا برقم موبايله،
// والإدارة تفعّله من شاشة المستخدمين (يصلها إشعار). لا نضيف الإيميل تلقائيًا: رقم الموبايل وحده
// ليس إثباتًا كافيًا لهوية صاحب الحساب، وأي أحد يعرف الرقم كان يستطيع أخذ الحساب.
function emailRequest(key, email, ip) {
  const ph = String(key || '').trim(), em = String(email || '').trim().toLowerCase();
  const u = ph ? D.db.prepare('SELECT * FROM users WHERE phone=? AND active=1').get(ph) : null;
  if (!u) { D.audit('-', 'pw_email_request', 'users', ph.slice(0, 40), { ok: false, why: 'no_phone' }); return { ok: false, msg: 'لا حساب نشط بهذا الرقم. تأكد من الرقم أو تواصل مع الدعم.' }; }
  if (String(u.email || '').trim()) return { ok: false, msg: 'هذا الحساب عليه إيميل بالفعل — استخدم «نسيت كلمة المرور».' };
  if (!ML.EMAIL_RE.test(em)) return { ok: false, msg: 'اكتب البريد الإلكتروني صحيحًا، مثال: name@gmail.com' };
  if (D.db.prepare('SELECT 1 FROM users WHERE lower(email)=? AND id<>?').get(em, u.id)) return { ok: false, msg: 'هذا الإيميل مسجل على حساب آخر. اكتب إيميلك أنت.' };
  const dup = D.db.prepare("SELECT 1 FROM pw_email_req WHERE user_id=? AND email=? AND status='pending'").get(u.id, em);
  if (!dup) D.db.prepare('INSERT INTO pw_email_req(user_id,email,phone,ip,at,status) VALUES(?,?,?,?,?,?)').run(u.id, em, ph, String(ip || ''), D.now(), 'pending');
  D.audit(u.username, 'pw_email_request', 'users', u.username, { email: em, ip: String(ip || '') });
  return { ok: true, username: u.username, email: em, notify_admins: true, msg: 'طلبك اتسجل. الإدارة هتفعّل الإيميل على حسابك، وبعدها استخدم «نسيت كلمة المرور» عادي.' };
}

module.exports = { request, verify, confirm, emailRequest, GENERIC };
