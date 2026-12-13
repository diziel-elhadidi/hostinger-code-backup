'use strict';
// ============================================================================
// التحقق بخطوتين (TOTP) — سياسة الأدوار + شاشة الإدارة + الاسترداد
// قرار المالك 66020851 (إجباري على كل حسابات المستخدمين) وتصحيحه 66022046
// (إجباري على الموظفين والإدارة فقط، واختياري للسواقين ومؤدي الخدمات).
//
// الملف بيتركب على النظام الحالي من غير ما يغيّر شكله:
//   - بيستخدم نفس جدول users (totp_secret / totp_enabled / totp_recovery / totp_last)
//     ونفس سجل التدقيق audit() ونفس جدول الإعدادات settings.
//   - بيستخدم نفس دالة check2fa في extras.js (كود التطبيق + أكواد الطوارئ).
//   - بيتسجل من server.js بسطر واحد:  if (await require('./twofa').route(ctx)) return;
//
// المسارات اللي بيضيفها:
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
    ['twofa_grace_by', 'TEXT'],                    // مين منح المهلة اليدوية (شاشة الإدارة) — المهلة اليدوية بس هي اللي بتُحترم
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
// التعريف بالكود مش بالاسم: الدور اللي عنده create/update/delete على أي كيان مالي، أو بيقدر يدير المستخدمين.
// دول بيكسروا أي وضع إجبار أو مهلة: ٢FA إجباري من أول دخول، لأن حسابهم بيحرّك فلوس أو بيفتح حسابات.
const MONEY_ENTITIES = ['ledger', 'custody', 'tax_payments', 'rent_bills', 'expenses', 'shortages'];
const sensitiveWrite = (role) => {
  const r = String(role || '');
  if (r === 'admin') return true;                       // إدارة المستخدمين والصلاحيات
  for (const k of MONEY_ENTITIES) { const e = M.entities[k]; if (!e) continue;
    for (const f of ['create', 'update', 'delete']) if ((e[f] || []).includes(r)) return true; }
  return false;
};
const SENSITIVE_ROLES = () => ALL_ROLES.filter(sensitiveWrite);

// 2026-12-13 (قرار محمد عبر Main): الأدوار المالية مش بتتقفل فورًا — مهلة 7 أيام + تحذير كل دخول + إشعار للمالك،
// وبعد المهلة الفرض قبل أي شاشة مالية (server.js:1467 بيرفض كل حاجة ما عدا 2fa/password).
const MONEY_2FA = require('./moneyroles').MONEY_2FA;
const MONEY_GRACE_DAYS = 7;
const isMoneyRole = (role) => MONEY_2FA.includes(String(role || '').toLowerCase()) || sensitiveWrite(role);
async function tgSend(text) {
  if (String(process.env.TWOFA_ALERT_DRY || '') === '1') { try { console.log('[twofa DRY] ' + text); } catch (e) {} return 'dry'; }
  const T = process.env.TELEGRAM_BOT_TOKEN, C = process.env.ADMIN_CHAT_ID;
  if (!T || !C) { try { D.audit('system', 'twofa_alert_env_missing', 'users', 'owner', {}); } catch (e) {} return 'noenv'; }
  try { const r = await fetch('https://api.telegram.org/bot' + T + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: C, text, disable_web_page_preview: true }) }); const j = await r.json().catch(() => null); return (j && j.ok) ? 'sent' : 'failed'; } catch (e) { return 'error'; }
}
const ALL_ROLES = [...new Set([...STAFF_ROLES, ...PARTY_ROLES, ...EXEMPT_ROLES])];

const asList = (v, fallback) => {
  const src = Array.isArray(v) ? v : fallback;
  return [...new Set(src.map((x) => String(x || '').trim()).filter((x) => ALL_ROLES.includes(x)))];
};
const clampDays = (n) => Math.max(0, Math.min(90, Math.trunc(Number(n) || 0)));
const GRACE_EXTEND = 7;   // زرار «+٧ أيام» في شاشة الإدارة: مهلة أسبوع لكل حساب، والمالك بيزوّد ٧ أيام كل مرة

// 2026-12-09 (قرار محمد عبر Main): ممنوع تخمين تاريخ. الإعداد هو المصدر الوحيد.
// لو مش موجود أو مش بصيغة YYYY-MM-DD: خطأ واضح في اللوج + سطر تدقيق مرة واحدة، والفرض بالتاريخ يتوقف
// (graceUntil بترجع null = مفيش مهلة = مفيش قفل) بدل ما النظام يرجع لتاريخ عدّى ويقفل ناس من غير ما حد يقصد.
const DEADLINE_RE = /^\d{4}-\d{2}-\d{2}$/;
// تاريخ حقيقي: الصيغة + إن اليوم موجود فعلًا (2026-13-99 صيغتها صح بس مش تاريخ)
const validDate = (v) => { if (!DEADLINE_RE.test(v)) return false; const d = new Date(v + 'T00:00:00Z'); return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v; };
let badDeadlineNote = '';
function deadlineOf(S) {
  const raw = S && S.twofa_deadline != null ? String(S.twofa_deadline) : '';
  if (validDate(raw)) { badDeadlineNote = ''; return raw; }
  const msg = '[twofa] twofa_deadline مش مضبوط ("' + (raw || 'فاضي') + '") — الفرض بالتاريخ متوقف لحد ما الإعداد يتظبط من شاشة إدارة التحقق';
  if (badDeadlineNote !== msg) {
    badDeadlineNote = msg;
    try { console.error(msg); } catch (e) {}
    try { D.audit('النظام', 'twofa_deadline_invalid', 'settings', 'twofa', { value: raw || null }); } catch (e) {}
  }
  return null;
}
function policy() {
  const S = D.getSettings() || {};
  const mandatory = asList(S.twofa_mandatory_roles, DEFAULT_MANDATORY);
  const optional = asList(S.twofa_optional_roles, DEFAULT_OPTIONAL).filter((r) => !mandatory.includes(r));
  const mode = ['now', 'grace', 'deadline'].includes(S.twofa_enforce_mode) ? S.twofa_enforce_mode : 'now';
  return {
    mandatory,
    optional,
    exempt: EXEMPT_ROLES.slice(),
    mode,                                                        // now = من أول دخول | grace = بعد مهلة أيام | deadline = من تاريخ محدد
    grace_days: clampDays(S.twofa_grace_days),
    deadline: deadlineOf(S),   // 2026-12-09 (قرار محمد عبر Main): الإعداد بس — مفيش تاريخ مخمّن؛ لو مش صالح: خطأ في اللوج والفرض بالتاريخ متوقف
    require_2fa: !!S.require_2fa,                                // مفتاح قديم: بيفضل شغال ومربوط بوضع deadline
    review_code: !!S.twofa_review_code,                          // هل فيه كود مراجعة ثابت متسجل
    review_code_at: S.twofa_review_code_at || null,
  };
}
const classIn = (role, P) => ((sensitiveWrite(role) || P.mandatory.includes(role)) ? 'mandatory' : P.optional.includes(role) ? 'optional' : 'exempt');   // حسابات الفلوس/المستخدمين إجبارية حتى لو الإعداد حاول يعفيها
const classOf = (role) => classIn(role, policy());

const todayISO = () => (typeof K.todayISO === 'function' ? K.todayISO() : new Date().toISOString().slice(0, 10));
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
function isOwnerName(username) {
  try { return require('./backupx').ownerNames().includes(String(username || '').toLowerCase()); } catch { return false; }
}

// مهلة السماح: بترجع تاريخ (أو null معناها مفيش مهلة = إجباري فورًا)
function graceUntil(row, P) {
  if (row.twofa_grace && row.twofa_grace_by) return row.twofa_grace;   // منحة يدوية من المالك: بتُحترم في أي وضع إجبار
  if (isMoneyRole(row.role)) {   // 2026-12-13: الأدوار المالية 7 أيام مهما كان الوضع
    if (row.twofa_grace) return row.twofa_grace;
    const g = addDays(todayISO(), MONEY_GRACE_DAYS);
    try { D.db.prepare('UPDATE users SET twofa_grace=? WHERE id=?').run(g, row.id); } catch {}
    return g;
  }
  if (P.mode === 'now') return null;
  if (P.mode === 'deadline') return P.deadline;
  if (row.twofa_grace) return row.twofa_grace;
  const g = addDays(todayISO(), P.grace_days);
  try { D.db.prepare('UPDATE users SET twofa_grace=? WHERE id=?').run(g, row.id); } catch {}
  return g;
}

// هل التحقق إجباري على المستخدم ده دلوقتي؟ (المستخدم اللي مفعّلش بيتقفل عليه كل حاجة ما عدا شاشة التفعيل)
function enforcedRow(row, P = policy()) {
  if (!row) return false;
  if (row.review_account) return false;                  // حسابات المراجعة معفية
  if (classIn(row.role, P) !== 'mandatory') return false; // السواقين ومؤدي الخدمات: اختياري
  if (row.totp_enabled) return false;
  if (isOwnerName(row.username)) return false;            // حساب المالك ما بيتقفلش
  if (isMoneyRole(row.role)) {   // 2026-12-13: مهلة 7 أيام بدل القفل الفوري — التحذير + الإشعار بيشتغلوا خلال المهلة
    const gm = row.twofa_grace || graceUntil(row, P);
    return !!gm && todayISO() > gm;
  }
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
  if (!row || classIn(row.role, policy()) !== 'mandatory' || row.totp_enabled || row.review_account) return null;
  // 2026-12-13: الأدوار المالية بقى ليها مهلة 7 أيام زي غيرها (قرار محمد عبر Main)
  return graceUntil(row, policy());
}
// متوافق مع الشكل القديم اللي extras.js و server.js بيستخدموه
function info(id) {
  const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!row) return null;
  const P = policy(), cls = classIn(row.role, P);
  return {
    enabled: !!row.totp_enabled,
    class: cls,
    required: cls === 'mandatory' && !row.review_account,
    grace_until: row.totp_enabled ? null : graceUntil(row, P),
    enforced: enforcedRow(row, P),
    recovery_left: recLeft(row),
    review: !!row.review_account,
  };
}

// 2026-12-13: إشعار للمالك مرة كل 24 ساعة عن حساب مالي داخل المهلة ولسه مش مفعّل
async function graceAlert(u) {
  try {
    if (!u || u.totp_enabled) return 'skip';
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    if (!row || row.review_account || !isMoneyRole(row.role) || isOwnerName(row.username)) return 'skip';
    const P = policy(); const g = row.twofa_grace || graceUntil(row, P);
    if (!g || todayISO() > g) return 'skip';
    const k = 'twofa_alert_' + row.id, S = D.getSettings() || {};
    if (String(S[k] || '') === todayISO()) return 'dup';
    try { D.setSetting(k, todayISO()); } catch (e) {}
    const txt = '⏳ حساب مالي لسه مش مفعّل التحقق بخطوتين' + '\n' + 'الحساب: ' + row.username + ' (' + row.role + ')' + '\n' + 'المهلة لحد: ' + g + '\n' + 'بعد كده أول دخول بيفرض التسجيل قبل أي شاشة مالية.';
    const st = await tgSend(txt);
    try { D.audit('system', 'twofa_grace_alert', 'users', row.username, { role: row.role, grace_until: g, alert: st }); } catch (e) {}
    return st;
  } catch (e) { return 'error'; }
}
const recLeft = (row) => { try { return JSON.parse(row.totp_recovery || '[]').length; } catch { return 0; } };

// ---------- ٣) كود المراجعة الثابت (الحسابات التجريبية) ----------
// الحسابات التجريبية (review.staff وأمثالها) معفية من الإجباري، وبتدخل بكود ثابت واحد
// بيتحفظ كـ hash في الإعدادات (مش بيتطبع ولا بيرجع في أي رد).
const sha = (x) => crypto.createHash('sha256').update('dz2fa|' + String(x)).digest('hex');
function reviewCodeOk(row, code) {
  const want = String((D.getSettings() || {}).twofa_review_code || '');
  if (!want) return true;                                  // مفيش كود متسجل = الحساب مفتوح للمراجعة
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

// ---------- ٥) الشكل اللي بيرجع للواجهة ----------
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
    last_used_at: row.totp_last ? Number(row.totp_last) * 30000 : null,   // totp_last رقم خطوة زمنية (30 ثانية)، مش timestamp
    last_login: row.last_login || null, email: row.email || null,
    off_reason: row.twofa_off_reason || null, off_at: row.twofa_off_at || null,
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
  const rows = D.db.prepare("SELECT id,username,name,role,active,totp_enabled,totp_last,totp_recovery,review_account,twofa_grace,twofa_grace_by,email,last_login,twofa_off_reason,twofa_off_at FROM users WHERE active=1 OR totp_enabled=1 ORDER BY role, username").all();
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
    if (e && e.code === 'OWNER_SHIELD') throw forbid('حساب المالك أعلى من الأدمن: محدش غير المالك يعدّله');
    if (e && e.message === 'FORBID:') throw forbid('شاشة إدارة التحقق بخطوتين لمدير النظام فقط');
    throw e;
  };

  // ===== التحقق بتاعي =====
  if (p[0] === 'twofa' && p[1] === 'me') {
    const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    if (!row) throw nf();
    if (method === 'GET') return send(res, 200, { me: userView(row), can_self_disable: classOf(row.role) !== 'mandatory' || !!row.review_account }), true;
    const b = await readBody(req);
    if (method === 'POST' && p[2] === 'recovery') {
      if (!row.totp_enabled) throw bad('التحقق بخطوتين مش مفعّل على حسابك');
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

  // ===== شاشة الإدارة =====
  if (p[0] === 'twofa-admin') {
    try { adminOnly(u); } catch (e) { fail(e); }
    // الأدمن اللي لسه مفعّلش التحقق على حسابه مايديرش تحقق غيره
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
      if (after.deadline) D.setSetting('twofa_deadline', after.deadline);   // 2026-12-09: مفيش كتابة لتاريخ فاضي/غير صالح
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
        if (t.totp_enabled) throw bad('التحقق مفعّل على الحساب ده — مفيش مهلة تتمدّد');
        if (isOwnerName(t.username)) throw bad('حساب المالك مش بيتقفل، مفيش مهلة تتحدد له');
        const days = Math.max(1, Math.min(30, Math.trunc(Number(b.days) || GRACE_EXTEND)));
        const base = (t.twofa_grace && t.twofa_grace > todayISO()) ? t.twofa_grace : todayISO();
        const next = addDays(base, days);
        D.db.prepare('UPDATE users SET twofa_grace=?, twofa_grace_by=? WHERE id=?').run(next, u.username, t.id);
        D.audit(u.username, 'twofa_grace_extend', 'users', t.username, { from: t.twofa_grace || null, to: next, days, target_id: t.id });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, grace_until: next, user: userView(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)) }), true;
      }

      if (p[2] === 'enroll') {   // تفعيل التحقق لحساب من شاشة الإدارة (الحساب اللي مش قادر يدخل أصلاً): السر بيظهر مرة واحدة
        if (t.totp_enabled) throw bad('التحقق مفعّل بالفعل على الحساب ده');
        if (isOwnerName(t.username)) throw bad('حساب المالك بيتفعّل من حسابه هو مش من الشاشة دي');
        const T = require('./totp'), secret = T.newSecret(), rc = T.newRecovery();
        D.db.prepare('UPDATE users SET totp_secret=?, totp_enabled=1, totp_recovery=?, totp_last=NULL, twofa_grace=NULL, twofa_grace_by=NULL, twofa_off_at=NULL, twofa_off_by=NULL, twofa_off_reason=NULL WHERE id=?').run(secret, JSON.stringify(rc.hashes), t.id);
        D.db.prepare('DELETE FROM trusted_devices WHERE user_id=?').run(t.id);
        D.audit(u.username, 'twofa_admin_enroll', 'users', t.username, { target_id: t.id, reason: reason || null });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, once: true, username: t.username, secret, uri: T.uri(secret, t.username, D.getSettings().company_name || 'Operations'), recovery: rc.codes }), true;
      }

      if (p[2] === 'reset' || p[2] === 'disable') {
        if (needReason && !reason) throw bad('اكتب سبب الإجراء — بيتسجل في سجل التدقيق');
        if (p[2] === 'disable' && !t.totp_enabled) throw bad('التحقق مش مفعّل على الحساب ده');
        D.db.prepare('UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL, twofa_grace=NULL, twofa_grace_by=NULL, twofa_off_at=?, twofa_off_by=?, twofa_off_reason=? WHERE id=?')
          .run(D.now(), u.username, reason || null, t.id);
        D.db.prepare('DELETE FROM trusted_devices WHERE user_id=?').run(t.id);
        D.audit(u.username, p[2] === 'reset' ? '2fa_reset_admin' : '2fa_disable_admin', 'users', t.username, { reason, target_id: t.id, was_enabled: !!t.totp_enabled });
        if (dropMeta) dropMeta(t.id);
        return send(res, 200, { ok: true, user: userView(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)) }), true;
      }

      if (p[2] === 'recovery') {
        if (!t.totp_enabled) throw bad('التحقق مش مفعّل على الحساب ده');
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

module.exports = { sensitiveWrite, SENSITIVE_ROLES, MONEY_ENTITIES,
  route, policy, classOf, enforced, enforcedRow, graceOf, info, graceUntil, graceAlert, isMoneyRole,
  reviewGate, reviewCodeOk, isAdmin, userView, overview, summary, DEFAULT_MANDATORY, DEFAULT_OPTIONAL, STAFF_ROLES, PARTY_ROLES, EXEMPT_ROLES,
};
