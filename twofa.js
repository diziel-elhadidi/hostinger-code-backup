'use strict';
const TOTP = require('./totp');   // محرك TOTP الموجود (RFC 6238) — مسار التفعيل بيستخدمه، مش نسخة تانية
// ============================================================================
// التحقق بخطوتين (TOTP) — سياسة الأدوار + شاشة الإدارة + الاسترداد
// قرار المالك 66020851 (إجباري على كل حسابات المستخدمين) وتصحيحه 66022046
// (إجباري على الموظفين والإدارة فقط، واختياري للسواقين ومؤدي الخدمات).
//
// الملف بيتركب على النظام الحالي من غير ما يغيّر شكله:
//   - بيستخدم نفس جدول users (totp_secret / totp_enabled / totp_recovery / totp_last)
//     ونفس سجل التدقيق audit() ونفس جدول الإعدادات settings.
//   - بيستخدم نفس دالة check2fa في extras.js (كود التطبيق + أكواد الطوارئ).
//   - يُسجَّل من server.js بسطر واحد:  if (await require('./twofa').route(ctx)) return;
//
// المسارات التي يضيفها:
//   GET  /api/twofa/me                 حالة التحقق بتاعي + هل هو إجباري عليّ
//   POST /api/twofa/me/recovery        تجديد أكواد الطوارئ لنفسي (كود حالي أو باسورد)
//   GET  /api/twofa-admin/overview     شاشة الإدارة: السياسة + حالة كل مستخدم + ملخص
//   PUT  /api/twofa-admin/policy       تعديل القاعدة (مين إجباري / مين اختياري / الوضع)
//   POST /api/twofa-admin/review-code  تعيين/مسح كود المراجعة الثابت للحسابات التجريبية
//   POST /api/twofa-admin/:id/reset    إعادة ضبط تحقق مستخدم (فقد الجهاز والأكواد)
//   POST /api/twofa-admin/:id/disable  إيقاف تحقق مستخدم (سبب إجباري + تدقيق)
//   POST /api/twofa-admin/:id/recovery تجديد أكواد طوارئ مستخدم (الأكواد تظهر مرة واحدة)
//   POST /api/twofa-admin/:id/review   تعليم/إلغاء حساب تجريبي (ممنوع يكون أدمن)
//   GET  /api/twofa-admin/audit        آخر عمليات التحقق من سجل التدقيق
// ============================================================================
const crypto = require('node:crypto');
const D = require('./db');
// بند 339 (توصيل 338-341): مرة واحدة عند الإقلاع — تعليم email_verified للحسابات اللي عندها دليل كود إيميل
try { const n = require('./sec2fa').verifyLegacyEmails(D.db); if (n) D.audit('النظام', 'email_verified_migrated', 'users', String(n), { why: 'بند 339' }); } catch (e) { }

const M = require('./meta');
const K = require('./compute');

// ---------- ١) الهجرة (آمنة للتكرار) ----------
(function migrate() {
  const cols = new Set(D.db.prepare('PRAGMA table_info(users)').all().map(r => r.name));
  for (const [c, t] of [
    ['review_account', 'INTEGER DEFAULT 0'],       // حساب تجريبي/مراجعة: معفي من الإجباري وله كود ثابت
    ['twofa_off_at', 'TEXT'],                     // آخر مرة اتوقف فيها التحقق
    ['twofa_off_by', 'TEXT'],
    ['twofa_off_reason', 'TEXT'],
    ['twofa_grace_by', 'TEXT'],                    //     ['twofa_grace_by', 'TEXT'],                    // من منح المهلة اليدوية (شاشة الإدارة) — المهلة اليدوية فقط هي التي تُحترم
    ['twofa_enroll_required', 'INTEGER DEFAULT 0'],  // إلزام تفعيل مصادق لحساب بعينه عند أول دخول (قرار Main 2026-12-15)
    ['twofa_enroll_set_at', 'TEXT'],
    ['twofa_exempt', 'TEXT'],                       // إعفاء صريح من 2FA — بديل review_account في معادلة 2FA بس                //     ['twofa_enroll_set_at', 'TEXT'],                // وقت تفعيل الإلزام — الفرض يبدأ من أول دخول بعده لا من الجلسة الشغالة
  ]) if (!cols.has(c)) D.db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`);
})();

// ---------- ٢) الأدوار والسياسة ----------
// أدوار الموظفين والإدارة: إجباري. أدوار السواقين ومؤدي الخدمات: اختياري. المتقدمين: معفيين.
const STAFF_ROLES = Object.keys(M.ROLES);                 // admin, executive, sales, operations, accountant, data, *_mgr, partner_owner
const PARTY_ROLES = ['driver', 'portal', 'agent'];        // سائق / بوابة طرف (مورد أو عميل) / مندوب
const EXEMPT_ROLES = ['applicant'];
const DEFAULT_MANDATORY = STAFF_ROLES.filter((r) => !PARTY_ROLES.includes(r) && !EXEMPT_ROLES.includes(r));
const DEFAULT_OPTIONAL = PARTY_ROLES.slice();
const CLASS_AR = { mandatory: 'إجباري', optional: 'اختياري', exempt: 'معفي' };

// ---------- ٢ب) إجباري فورًا لحسابات الكتابة على الفلوس أو المستخدمين (قرار محمد عبر Main 2026-12-11) ----------
// التعريف بالكود لا بالاسم: الدور الذي عنده create/update/delete على أي كيان مالي، أو يقدر على إدارة المستخدمين.
// هؤلاء يكسروا أي وضع إجبار أو مهلة: ٢FA إجباري من أول دخول، لأن حسابهم يحرّك فلوس أو يفتح حسابات.
const MONEY_ENTITIES = ['ledger', 'custody', 'tax_payments', 'rent_bills', 'expenses', 'shortages'];
const sensitiveWrite = (role) => {
  const r = String(role || '');
  if (r === 'admin') return true;                       // إدارة المستخدمين والصلاحيات
  for (const k of MONEY_ENTITIES) { const e = M.entities[k]; if (!e) continue;
    for (const f of ['create', 'update', 'delete']) if ((e[f] || []).includes(r)) return true; }
  return false;
};
const SENSITIVE_ROLES = () => ALL_ROLES.filter(sensitiveWrite);
const ALL_ROLES = [...new Set([...STAFF_ROLES, ...PARTY_ROLES, ...EXEMPT_ROLES])];

const asList = (v, fallback) => {
  const src = Array.isArray(v) ? v : fallback;
  return [...new Set(src.map((x) => String(x || '').trim()).filter((x) => ALL_ROLES.includes(x)))];
};
const clampDays = (n) => Math.max(0, Math.min(90, Math.trunc(Number(n) || 0)));
// بند ٤٧٨ (2026-12-18): مصدر واحد لسياسة التحقق بخطوتين — رقم المهلة الافتراضي هنا فقط،
// وأي قراءة للرقم من settings.twofa_grace_days بتعدي على graceDays() دي (otp.js بيستدعيها كمان).
const GRACE_DEFAULT = 3;
function graceDays() {
  try {
    const S = D.getSettings() || {}; const raw = S.twofa_grace_days;
    if (raw === undefined || raw === null || raw === '') return GRACE_DEFAULT;
    const n = Math.trunc(Number(raw)); return Number.isFinite(n) ? Math.max(0, Math.min(7, n)) : GRACE_DEFAULT;
  } catch (e) { console.error('twofa graceDays:', (e && e.message) || e); return GRACE_DEFAULT; }
}
const GRACE_EXTEND = 7;   // زرار «+٧ أيام» في شاشة الإدارة: مهلة أسبوع لكل حساب، والمالك بيزوّد ٧ أيام كل مرة

// 2026-12-09 (قرار محمد عبر Main): ممنوع تخمين تاريخ. الإعداد هو المصدر الوحيد.
// لو غير موجود أو ليس بصيغة YYYY-MM-DD: خطأ واضح في اللوج + سطر تدقيق مرة واحدة، والفرض بالتاريخ يتوقف
// (graceUntil ترجع null = لا مهلة = لا قفل) بدل أن يرجع النظام لتاريخ مضى ويقفل ناسًا من غير أن يقصد أحد.
const DEADLINE_RE = /^\d{4}-\d{2}-\d{2}$/;
// تاريخ حقيقي: الصيغة + أن اليوم موجود فعلًا (2026-13-99 صيغتها صحيحة لكن ليست تاريخًا)
const validDate = (v) => { if (!DEADLINE_RE.test(v)) return false; const d = new Date(v + 'T00:00:00Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };
let badDeadlineNote = '';
function deadlineOf(S) {
  const raw = S && S.twofa_deadline != null ? String(S.twofa_deadline) : '';
  if (validDate(raw)) { badDeadlineNote = ''; return raw; }
  const msg = '[twofa] twofa_deadline غير مضبوط ("' + (raw || 'فاضي') + '") — الفرض بالتاريخ متوقف لحد ما الإعداد يتظبط من شاشة إدارة التحقق';
  if (badDeadlineNote !== msg) {
    badDeadlineNote = msg;
    try { console.error(msg); } catch (e) {}
    try { D.audit('النظام', 'twofa_deadline_invalid', 'settings', 'twofa', { value: raw || null }); } catch (e) {}
  }
  return null;
}
function policy() {
  const S = D.getSettings() || {};
  const SEC2 = require('./sec2fa');   // بند 341: الإجبار على الأدوار الحساسة بس
  const mandatory = SEC2.onlySensitive(asList(S.twofa_mandatory_roles, DEFAULT_MANDATORY));
  const optional = asList(S.twofa_optional_roles, DEFAULT_OPTIONAL).filter((r) => !mandatory.includes(r));
  const mode = ['now', 'grace', 'deadline'].includes(S.twofa_enforce_mode) ? S.twofa_enforce_mode : 'now';
  return {
    mandatory,
    optional,
    exempt: EXEMPT_ROLES.slice(),
    mode,                                                        // now = من أول دخول | grace = بعد مهلة أيام | deadline = من تاريخ محدد
    grace_days: graceDays(),   // بند ٤٧٨: نفس الدالة اللي otp.js بيستخدمها — مفيش قراءة تانية للرقم
    deadline: deadlineOf(S),   //     deadline: deadlineOf(S),   // 2026-12-09 (قرار محمد عبر Main): الإعداد فقط — لا تاريخ مخمّن؛ لو غير صالح: خطأ في اللوج والفرض بالتاريخ متوقف
    require_2fa: !!S.require_2fa,                                //     require_2fa: !!S.require_2fa,                                // مفتاح قديم: يبقى شغالًا ومربوطًا بوضع deadline
    review_code: !!S.twofa_review_code,                          // هل فيه كود مراجعة ثابت متسجل
    review_code_at: S.twofa_review_code_at || null,
    paused: String(S.twofa_paused || '') === '1',   // 2026-12-17 (بند 478): الإيقاف المؤقت بقى جزء من السياسة — مصدر واحد
  };
}
const classIn = (role, P) => ((sensitiveWrite(role) || P.mandatory.includes(role)) ? 'mandatory' : P.optional.includes(role) ? 'optional' : 'exempt');   // حسابات الفلوس/المستخدمين إجبارية حتى لو الإعداد حاول يعفيها
const classOf = (role) => classIn(role, policy());

const todayISO = () => (typeof K.todayISO === 'function' ? K.todayISO() : require('./dzday').today());
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function isOwnerName(username) {
  try { return require('./backupx').ownerNames().includes(String(username || '').toLowerCase()); } catch { return false; }
}

// مهلة السماح: ترجع تاريخًا (أو null معناها لا مهلة = إجباري فورًا)
function graceUntil(row, P) {
  if (row.twofa_grace && row.twofa_grace_by) return row.twofa_grace;   // منحة يدوية من المالك: بتُحترم في أي وضع إجبار
  if (P.mode === 'now') return null;
  if (P.mode === 'deadline') return P.deadline;
  if (row.twofa_grace) return row.twofa_grace;
  const g = addDays(todayISO(), P.grace_days);
  try { D.db.prepare('UPDATE users SET twofa_grace=? WHERE id=?').run(g, row.id); } catch {}
  return g;
}

// هل التحقق إجباري على هذا المستخدم الآن؟ (المستخدم الذي لم يفعّل يُقفل عليه كل شيء ما عدا شاشة التفعيل)
function enforcedRow(row, P = policy()) {
  if (!row) return false;
  if (row.twofa_exempt) return false;                    // إعفاء صريح من 2FA (twofa_exempt) — قرار main 2026-12-20
  // إلزام التفعيل لحساب بعينه — من أول دخول بعد تفعيل الإلزام، لا على الجلسة الشغالة، ويسبق إعفاء المالك
  if (row.twofa_enroll_required && !row.totp_enabled) {
    const _set = row.twofa_enroll_set_at ? Date.parse(row.twofa_enroll_set_at) : 0;
    const _seen = row.last_login ? Date.parse(row.last_login) : 0;
    if (!_set || (_seen && _seen >= _set)) return true;
  }
  if (classIn(row.role, P) !== 'mandatory') return false; // السواقين ومؤدي الخدمات: اختياري
  if (row.totp_enabled) return false;
  if (isOwnerName(row.username)) return false;            // حساب المالك ما بيتقفلش
  if (sensitiveWrite(row.role)) return true;   // فلوس أو مستخدمين: إجباري فورًا مهما كان الوضع أو المهلة
  if (row.twofa_grace && row.twofa_grace_by && todayISO() <= row.twofa_grace) return false;   // منحة يدوية من المالك (شاشة الإدارة) بتكسب أي وضع إجبار
  if (P.mode === 'now') return true;
  const g = row.twofa_grace || graceUntil(row, P);
  return !!g && todayISO() > g;
}
function enforced(id) {
  const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
  return enforcedRow(row, policy());
}
function graceOf(id) {
  const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!row || classIn(row.role, policy()) !== 'mandatory' || row.totp_enabled || row.twofa_exempt) return null;
  if (sensitiveWrite(row.role)) return null;   //   فلوس/مستخدمون: لا مهلة، الفرض فوري
  return graceUntil(row, policy());
}
// متوافق مع الشكل القديم الذي يستخدمه extras.js و server.js
function info(id) {
  const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!row) return null;
  const P = policy(), cls = classIn(row.role, P);
  return {
    enabled: !!row.totp_enabled,
    class: cls,
    required: cls === 'mandatory' && !row.twofa_exempt,
    grace_until: row.totp_enabled ? null : graceUntil(row, P),
    enforced: enforcedRow(row, P),
    recovery_left: recLeft(row),
    review: !!row.review_account,
  };
}

const recLeft = (row) => { try { return JSON.parse(row.totp_recovery || '[]').length; } catch { return 0; } };

// ---------- ٣) كود المراجعة الثابت (الحسابات التجريبية) ----------
// الحسابات التجريبية (review.staff وأمثالها) معفية من الإجباري، وبتدخل بكود ثابت واحد
// يُحفظ كـ hash في الإعدادات (لا يُطبع ولا يرجع في أي رد).
const sha = (x) => crypto.createHash('sha256').update('dz2fa|' + String(x)).digest('hex');
function reviewCodeOk(row, code) {
  const want = String((D.getSettings() || {}).twofa_review_code || '');
  if (!want) return true;                                  //   if (!want) return true;                                  // لا كود متسجل = الحساب مفتوح للمراجعة
  const got = String(code || '').trim();
  if (!got) return false;
  const a = Buffer.from(sha(got)), b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// بترجع {ok:false, error, need_review_code:true} لو الحساب تجريبي ومحتاج الكود الثابت
function reviewGate(row, b) {
  if (!row || !row.review_account) return { ok: true };
  if (row.totp_enabled) return { ok: true };            // لو الحساب التجريبي مفعّل تطبيق توثيق، كود التطبيق كافي
  const S = D.getSettings() || {};
  if (!S.twofa_review_code) return { ok: true };
  if (reviewCodeOk(row, (b || {}).code)) return { ok: true };
  return { ok: false, error: (b || {}).code ? 'كود المراجعة غير صحيح' : 'أدخل كود المراجعة الثابت', need_review_code: true };
}

// ---------- ٤) مساعدات الصلاحية والتدقيق ----------
const isAdmin = (u) => !!u && (u.role === 'admin' || isOwnerName(u.username));
function adminOnly(u) { if (!isAdmin(u)) throw new Error('FORBID:'); }
function reauth(u, b) {
  const row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id);
  if (!row || !row.hash || !D.checkPw(String((b || {}).account_password || ''), row.salt, row.hash)) {
    const e = new Error('REAUTH'); e.code = 'REAUTH'; throw e;
  }
}
function shield(u, t) {   // حساب المالك أعلى من الأدمن
  if (!t) return;
  if (isOwnerName(t.username) && !isOwnerName(u.username)) { const e = new Error('OWNER_SHIELD'); e.code = 'OWNER_SHIELD'; throw e; }
}

// ---------- ٥) الشكل الذي يرجع للواجهة ----------
function userView(row, P = policy()) {
  const cls = classIn(row.role, P);
  const g = row.totp_enabled ? null : graceUntil(row, P);
  let state;
  if (row.review_account) state = 'review';
  else if (row.totp_enabled) state = 'on';
  else if (cls === 'mandatory' && enforcedRow(row, P)) state = 'overdue';
  else if (cls === 'mandatory') state = 'waiting';
  else if (cls === 'optional') state = 'optional_off';
  else state = 'exempt';
  return {
    id: row.id, username: row.username, name: row.name || row.username, role: row.role,
    role_name: M.ROLES[row.role] || row.role, active: !!row.active,
    class: cls, class_name: CLASS_AR[cls], state,
    enabled: !!row.totp_enabled, enforced: enforcedRow(row, P),
    review: !!row.review_account, is_owner: isOwnerName(row.username),
    grace_until: g, recovery_left: recLeft(row), last_used: row.totp_last || null,
    last_used_at: row.totp_last ? Number(row.totp_last) * 30000 : null,   //     last_used_at: row.totp_last ? Number(row.totp_last) * 30000 : null,   // totp_last رقم خطوة زمنية (30 ثانية)، لا timestamp
    last_login: row.last_login || null, email: row.email || null,
    off_reason: row.twofa_off_reason || null, off_at: row.twofa_off_at || null,
    login_code_exempt: !!(row.login_code_exempt && !['', '0', 'false'].includes(String(row.login_code_exempt).trim().toLowerCase())),
    login_code_exempt_reason: row.login_code_exempt_reason || null, login_code_exempt_at: row.login_code_exempt_at || null,
  };
}
function summary(list) {
  const on = list.filter((x) => x.enabled).length;
  const mand = list.filter((x) => x.class === 'mandatory' && !x.review);
  const opt = list.filter((x) => x.class === 'optional');
  return {
    total: list.length, enabled: on, disabled: list.length - on,
    mandatory: mand.length, mandatory_on: mand.filter((x) => x.enabled).length,
    mandatory_missing: mand.filter((x) => !x.enabled).length,
    overdue: list.filter((x) => x.state === 'overdue').length,
    optional: opt.length, optional_on: opt.filter((x) => x.enabled).length,
    review: list.filter((x) => x.review).length,
    admins_without: list.filter((x) => x.role === 'admin' && !x.enabled && !x.review).map((x) => x.username),
  };
}
function overview() {
  const P = policy();
  const rows = D.db.prepare("SELECT id,username,name,role,active,totp_enabled,totp_last,totp_recovery,review_account,twofa_grace,twofa_grace_by,email,last_login,twofa_off_reason,twofa_off_at,login_code_exempt,login_code_exempt_reason,login_code_exempt_at FROM users WHERE active=1 OR totp_enabled=1 ORDER BY role, username").all();
  const list = rows.map((r) => userView(r, P));
  return { policy: P, summary: summary(list), users: list, roles: M.ROLES, classes: CLASS_AR, all_roles: ALL_ROLES };
}

// ---------- ٦) المسارات ----------
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, HttpErr, bad, forbid, nf, dropMeta } = ctx;
  if (!p || (p[0] !== 'twofa' && p[0] !== 'twofa-admin')) return false;
  const q = (() => { try { return new URL(url || '/', 'http://x').searchParams; } catch { return new URLSearchParams(); } })();
  const fail = (e) => {
    if (e && e.code === 'REAUTH') throw bad('اكتب كلمة مرور حسابك لتأكيد الإجراء الحساس');
    if (e && e.code === 'OWNER_SHIELD') throw forbid('حساب المالك أعلى من الأدمن: لا يعدّله أحد غير المالك');
    if (e && e.message === 'FORBID:') throw forbid('شاشة إدارة التحقق بخطوتين لمدير النظام فقط');
    throw e;
  };

  // ===== التحقق بتاعي =====
  if (p[0] === 'twofa' && p[1] === 'me') {
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    if (!row) throw nf();
    if (method === 'GET') return send(res, 200, { me: userView(row), can_self_disable: classOf(row.role) !== 'mandatory' || !!row.twofa_exempt }), true;
    const b = await readBody(req);
    if (method === 'POST' && p[2] === 'recovery') {
      if (!row.totp_enabled) throw bad('التحقق بخطوتين غير مفعّل على حسابك');
      const okPw = !!(b.password && D.checkPw(String(b.password), row.salt, row.hash));
      const okCode = !!(b.code && require('./extras').check2fa(row, b.code));
      if (!okPw && !okCode) throw bad('اكتب كود التحقق الحالي أو كلمة مرورك');
      const rc = require('./totp').newRecovery();
      D.db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(JSON.stringify(rc.hashes), row.id);
      D.audit(u.username, '2fa_recovery_regen', 'users', row.username, { via: 'self' });
      if (dropMeta) dropMeta(row.id);
      return send(res, 200, { ok: true, recovery: rc.codes, once: true }), true;
    }
    throw nf();
  }

  // ٣١ ديسمبر ٢٠٢٦ (BTN-2FA-SETUP-404): شاشة التفعيل كانت بتنادي `2fa/setup` و`2fa/enable` — **مسارات مش موجودة**،
  // ومحرك TOTP نفسه موجود بالكامل في `totp.js` (RFC 6238 · base32 · أكواد استرجاع). الوصل هنا: مسار واحد
  // (`twofa/setup` ثم `twofa/enable`) — مفيش مسارين للتحقق بخطوتين، والشاشة بتتنقل عليه.
  if (p[0] === 'twofa' && (p[1] === 'setup' || p[1] === 'enable') && method === 'POST') {
    const b = await readBody(req) || {};
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    if (!row) throw nf();
    if (p[1] === 'setup') {
      if (row.totp_enabled) throw bad('التحقق بخطوتين مفعّل بالفعل على حسابك');
      // تأكيد الهوية بكلمة المرور الحالية قبل توليد سر جديد (نفس قاعدة تجديد أكواد الطوارئ)
      if (!(b.password && D.checkPw(String(b.password), row.salt, row.hash))) throw bad('كلمة المرور غير صحيحة');
      const secret = TOTP.newSecret();
      D.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=0, totp_last=NULL WHERE id=?').run(secret, row.id);
      D.audit(u.username, '2fa_setup_started', 'users', row.username, {});
      const acc = (row.email || row.username || '') + '';
      return send(res, 200, { ok: true, secret, uri: TOTP.uri(secret, acc, (D.getSettings() || {}).company_name || 'Diziel') }), true;
    }
    // enable: يتأكد الكود على السر المتولّد، يفعّل، ويرجّع أكواد الاسترجاع مرة واحدة
    if (row.totp_enabled) throw bad('التحقق بخطوتين مفعّل بالفعل على حسابك');
    if (!row.totp_secret) throw bad('ابدأ التفعيل الأول (مفيش سر متولّد على حسابك)');
    const step = TOTP.verify(row.totp_secret, b.code, null);
    if (step == null) throw bad('الكود غلط أو انتهت صلاحيته — جرّب الكود اللي في التطبيق دلوقتي');
    const rc = TOTP.newRecovery();
    D.db.prepare('UPDATE users SET totp_enabled=1, totp_recovery=?, totp_last=? WHERE id=?').run(JSON.stringify(rc.hashes), step, row.id);
    D.audit(u.username, '2fa_enabled', 'users', row.username, {});
    if (dropMeta) dropMeta(row.id);
    return send(res, 200, { ok: true, recovery: rc.codes, once: true }), true;
  }

  // ===== شاشة الإدارة =====
  if (p[0] === 'twofa-admin') {
    try { adminOnly(u); } catch (e) { fail(e); }
    // الأدمن الذي لم يفعّل التحقق على حسابه لا يدير تحقق غيره
    if (!(D.db.prepare('SELECT totp_enabled FROM users WHERE id=?').get(u.id) || {}).totp_enabled) throw forbid('فعّل التحقق بخطوتين على حسابك الأول');

    if (method === 'GET' && p[1] === 'overview') return send(res, 200, overview()), true;

    if (method === 'GET' && p[1] === 'audit') {
      const lim = Math.max(1, Math.min(200, Number(q.get('limit')) || 50));
      const rows = D.db.prepare("SELECT at,user,action,entity,code,detail,ip FROM audit WHERE action LIKE '2fa%' OR action LIKE 'twofa%' OR action='2fa_reset' ORDER BY id DESC LIMIT ?").all(lim);
      return send(res, 200, { rows }), true;
    }

    if (method === 'PUT' && p[1] === 'policy') {
      const b = await readBody(req);
      try { reauth(u, b); } catch (e) { fail(e); }
      const before = policy(), after = { ...before };
      if ('mandatory_roles' in b) after.mandatory = asList(b.mandatory_roles, DEFAULT_MANDATORY);
      if ('optional_roles' in b) after.optional = asList(b.optional_roles, DEFAULT_OPTIONAL).filter((r) => !after.mandatory.includes(r));
      if ('mode' in b) { if (!['now', 'grace', 'deadline'].includes(b.mode)) throw bad('وضع الإجبار غير معروف'); after.mode = b.mode; }
      if ('grace_days' in b) after.grace_days = clampDays(b.grace_days);
      if ('deadline' in b) { const d = String(b.deadline || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw bad('التاريخ لازم يكون بصيغة YYYY-MM-DD'); after.deadline = d; }
      D.setSetting('twofa_mandatory_roles', after.mandatory);
      D.setSetting('twofa_optional_roles', after.optional);
      D.setSetting('twofa_enforce_mode', after.mode);
      D.setSetting('twofa_grace_days', after.grace_days);
      if (after.deadline) D.setSetting('twofa_deadline', after.deadline);   //       if (after.deadline) D.setSetting('twofa_deadline', after.deadline);   // 2026-12-09: لا كتابة لتاريخ فاضٍ/غير صالح
      D.audit(u.username, 'twofa_policy_update', 'settings', 'twofa', {
        mandatory: after.mandatory, optional: after.optional, mode: after.mode, grace_days: after.grace_days, deadline: after.deadline,
        was: { mandatory: before.mandatory, optional: before.optional, mode: before.mode, grace_days: before.grace_days, deadline: before.deadline },
      });
      if (dropMeta) dropMeta(0);
      return send(res, 200, overview()), true;
    }

    if (method === 'POST' && p[1] === 'review-code') {
      const b = await readBody(req);
      try { reauth(u, b); } catch (e) { fail(e); }
      const code = String(b.code || '').trim();
      if (!code) {
        D.setSetting('twofa_review_code', '');
        D.setSetting('twofa_review_code_at', '');
        D.audit(u.username, 'twofa_review_code_clear', 'settings', 'twofa');
        return send(res, 200, { ok: true, set: false }), true;
      }
      if (!/^[A-Za-z0-9._-]{6,32}$/.test(code)) throw bad('كود المراجعة: 6 إلى 32 حرف/رقم إنجليزي (من غير مسافات)');
      D.setSetting('twofa_review_code', sha(code));
      D.setSetting('twofa_review_code_at', D.now());
      D.audit(u.username, 'twofa_review_code_set', 'settings', 'twofa', { len: code.length });
      return send(res, 200, { ok: true, set: true, at: D.now() }), true;
    }

    // ===== إجراءات على مستخدم معيّن =====
    if (p[1] && p[2] && method === 'POST') {
      const t = D.db.prepare('SELECT * FROM users WHERE id=?').get(Number(p[1]));
      if (!t) throw nf('المستخدم غير موجود');
      const b = await readBody(req);
      try { shield(u, t); reauth(u, b); } catch (e) { fail(e); }
      if (t.id === u.id) throw bad('لتغيير تحقق حسابك استخدم شاشة «التحقق بتاعي»');
      const reason = String(b.reason || '').trim().slice(0, 200);
      const needReason = p[2] === 'reset' || p[2] === 'disable';

      if (p[2] === 'grace') {   // تمديد مهلة الحساب: أسبوع لكل حساب، وكل ضغطة بتزوّد ٧ أيام
        if (t.totp_enabled) throw bad('التحقق مفعّل على هذا الحساب — لا مهلة تتمدّد');
        if (isOwnerName(t.username)) throw bad('حساب المالك لا يُقفل، ولا مهلة تُحدَّد له');
        const days = Math.max(1, Math.min(30, Math.trunc(Number(b.days) || GRACE_EXTEND)));
        const base = (t.twofa_grace && t.twofa_grace > todayISO()) ? t.twofa_grace : todayISO();
        const next = addDays(base, days);
        D.db.prepare('UPDATE users SET twofa_grace=?, twofa_grace_by=? WHERE id=?').run(next, u.username, t.id);
        D.audit(u.username, 'twofa_grace_extend', 'users', t.username, { from: t.twofa_grace || null, to: next, days, target_id: t.id });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, grace_until: next, user: userView(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)) }), true;
      }

      if (p[2] === 'enroll') {   //       if (p[2] === 'enroll') {   // تفعيل التحقق لحساب من شاشة الإدارة (الحساب الذي لا يقدر على الدخول أصلًا): السر يظهر مرة واحدة
        if (t.totp_enabled) throw bad('التحقق مفعّل بالفعل على هذا الحساب');
        if (isOwnerName(t.username)) throw bad('حساب المالك يُفعَّل من حسابه هو لا من هذه الشاشة');
        const T = require('./totp'), secret = T.newSecret(), rc = T.newRecovery();
        D.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=1, totp_recovery=?, totp_last=NULL, twofa_grace=NULL, twofa_grace_by=NULL, twofa_off_at=NULL, twofa_off_by=NULL, twofa_off_reason=NULL WHERE id=?').run(secret, JSON.stringify(rc.hashes), t.id);
        D.db.prepare('DELETE FROM trusted_devices WHERE user_id=?').run(t.id);
        D.audit(u.username, 'twofa_admin_enroll', 'users', t.username, { target_id: t.id, reason: reason || null });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, once: true, username: t.username, secret, uri: T.uri(secret, t.username, D.getSettings().company_name || 'Operations'), recovery: rc.codes }), true;
      }

      if (p[2] === 'reset' || p[2] === 'disable') {
        if (needReason && !reason) throw bad('اكتب سبب الإجراء — يُسجَّل في سجل التدقيق');
        if (p[2] === 'disable' && !t.totp_enabled) throw bad('التحقق غير مفعّل على هذا الحساب');
        D.db.prepare('UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL, twofa_grace=NULL, twofa_grace_by=NULL, twofa_off_at=?, twofa_off_by=?, twofa_off_reason=? WHERE id=?')
          .run(D.now(), u.username, reason || null, t.id);
        D.db.prepare('DELETE FROM trusted_devices WHERE user_id=?').run(t.id);
        D.audit(u.username, p[2] === 'reset' ? '2fa_reset_admin' : '2fa_disable_admin', 'users', t.username, { reason, target_id: t.id, was_enabled: !!t.totp_enabled });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, user: userView(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)) }), true;
      }

      if (p[2] === 'recovery') {
        if (!t.totp_enabled) throw bad('التحقق غير مفعّل على هذا الحساب');
        const rc = require('./totp').newRecovery();
        D.db.prepare('UPDATE users SET totp_recovery=? WHERE id=?').run(JSON.stringify(rc.hashes), t.id);
        D.audit(u.username, '2fa_recovery_regen_admin', 'users', t.username, { target_id: t.id, reason: reason || null });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, recovery: rc.codes, once: true, username: t.username }), true;
      }

      if (p[2] === 'review') {
        const on = b.review_account === true || b.review_account === 1 || b.review_account === '1';
        if (on && t.role === 'admin') throw bad('ممنوع حساب تجريبي/مراجعة بدور مدير النظام — غيّر الدور الأول');
        D.db.prepare('UPDATE users SET review_account=? WHERE id=?').run(on ? 1 : 0, t.id);
        D.audit(u.username, 'twofa_review_toggle', 'users', t.username, { on, target_id: t.id });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, user: userView(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)) }), true;
      }
      throw nf();
    }
    throw nf();
  }
  return false;
}

module.exports = { GRACE_DEFAULT, graceDays, sensitiveWrite, SENSITIVE_ROLES, MONEY_ENTITIES,
  route, policy, classOf, enforced, enforcedRow, graceOf, info, graceUntil,
  reviewGate, reviewCodeOk, isAdmin, userView, overview, summary, DEFAULT_MANDATORY, DEFAULT_OPTIONAL, STAFF_ROLES, PARTY_ROLES, EXEMPT_ROLES,
};
