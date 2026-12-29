'use strict';
// ownerrecovery.js — استرجاع حساب المالك (قرار محمد 2026-12-21، بند الاسترجاع).
// القواعد اللي القرار حددها:
//   ١. أكواد استرجاع مطبوعة/محفوظة (زي GitHub) — دي الأساس.
//   ٢. إيميل احتياطي موثّق كقناة تانية.
//   ٣. ممنوع SMS لوحده — الرقم بيتغير، والاسترجاع عليه خطر. الطلب بـ SMS بيترفض صريح.
//   ٤. أي استرجاع بياخد ٢٤ ساعة تأخير قبل ما يتفعّل، وإشعار على كل القنوات في اللحظتين (الطلب والتفعيل).
//   ٥. كل محاولة متسجلة في التدقيق — نجحت أو فشلت.
// ملاحظة أمنية: الكود بيتخزن hash بس. النص الصريح بيظهر مرة واحدة لحظة التوليد، وبعدها مفيش طريقة نشوفه.
const crypto = require('node:crypto');
const D = require('./db');

const CODE_COUNT = 10;
const DELAY_HOURS = 24;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // بدون 0/O/1/I عشان تنطبع وتتقال صح
const ATTEMPT_MAX = 5, ATTEMPT_WINDOW = 60 * 60 * 1000;
const attempts = new Map();

// 2026-12-25 (بند OWNER-RECOVERY-8COLS): الجدول القديم owner_recovery_requests عندنا في schema.sql بشكل تاني
// (reference/cookie_digest/pending_until…) وبيتعمل قبل ده، فالملفات اللي بتستخدم الأعمدة القديمة كانت بتضرب ٥٠٠.
// الحل: جدول جديد باسم مختلف بأعمدة كاملة (id PK · method · code_id · requested_at · activate_at · status ·
// ip · activated_at · finished_at · note) — أنضف من ALTER على جدول id مش أساسي فيه.
function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS owner_recovery_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, code_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL, created_by TEXT, used_at TEXT, used_ip TEXT
    );
    CREATE TABLE IF NOT EXISTS owner_recovery_requests_v2 (
      id INTEGER PRIMARY KEY AUTOINCREMENT, method TEXT NOT NULL, code_id INTEGER,
      requested_at TEXT NOT NULL, activate_at TEXT NOT NULL, status TEXT NOT NULL,
      ip TEXT, activated_at TEXT, finished_at TEXT, note TEXT
    );
    CREATE TABLE IF NOT EXISTS owner_recovery_email (
      id INTEGER PRIMARY KEY, email TEXT NOT NULL, verified_at TEXT,
      token_hash TEXT, sent_at TEXT, set_by TEXT
    );`);
}
function nowIso(now) { return new Date(now == null ? Date.now() : now).toISOString(); }
function hash(s) { return crypto.createHash('sha256').update(String(s)).digest('hex'); }
function audit(actor, action, detail) { try { D.audit(actor || 'النظام', action, 'owner_recovery', null, detail || {}); } catch (e) { } }
function genCode() {
  let out = '';
  const bytes = crypto.randomBytes(16);
  for (let i = 0; i < 8; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out.slice(0, 4) + '-' + out.slice(4);
}
function norm(code) { return String(code == null ? '' : code).trim().toUpperCase().replace(/\s+/g, ''); }

// توليد دفعة أكواد جديدة: الأكواد القديمة غير المستخدمة بتتلغي (مفيش أكواد شغالة بلا رقابة)
function genCodes(actor, opts) {
  const o = opts || {}; ensure();
  const at = nowIso(o.now);
  const plain = [];
  D.tx(() => {
    D.db.prepare('DELETE FROM owner_recovery_codes WHERE used_at IS NULL').run();
    const ins = D.db.prepare('INSERT INTO owner_recovery_codes(code_hash,created_at,created_by) VALUES(?,?,?)');
    for (let i = 0; i < (o.count || CODE_COUNT); i++) { const c = genCode(); plain.push(c); ins.run(hash(c), at, actor || 'النظام'); }
  });
  audit(actor, 'owner_recovery_codes_generated', { count: plain.length, at: at });
  return { ok: true, codes: plain, count: plain.length, note: 'دي المرة الوحيدة اللي الأكواد بتظهر فيها. اطبعها واحفظها بره النظام.' };
}

function remainingCodes() { ensure(); try { return D.db.prepare('SELECT count(*) c FROM owner_recovery_codes WHERE used_at IS NULL').get().c; } catch (e) { return 0; } }

function rateOk(ip, now) {
  const k = String(ip || '-'); const r = attempts.get(k) || { n: 0, t: 0 };
  const t = now == null ? Date.now() : now;
  if (t - r.t > ATTEMPT_WINDOW) { r.n = 0; r.t = t; }
  r.n++; r.t = t; attempts.set(k, r);
  if (attempts.size > 5000) for (const [kk, v] of attempts) if (t - v.t > ATTEMPT_WINDOW) attempts.delete(kk);
  return r.n <= ATTEMPT_MAX;
}

// بداية الاسترجاع: كود صالح واحد بس. مفيش تفعيل قبل ٢٤ ساعة.
function start(opts) {
  const o = opts || {}; ensure();
  const ip = String(o.ip || '-');
  if (String(o.method || 'code') === 'sms') { audit('owner-recovery', 'owner_recovery_denied', { why: 'sms_only', ip: ip }); return { ok: false, error: 'الاسترجاع بـSMS لوحده مرفوض: الرقم بيتغير والاسترجاع عليه خطر. استخدم كود استرجاع أو الإيميل الاحتياطي.' }; }
  if (!rateOk(ip, o.now)) { audit('owner-recovery', 'owner_recovery_denied', { why: 'rate', ip: ip }); return { ok: false, error: 'محاولات كتير من نفس العنوان. استنى ساعة وجرب تاني.' }; }
  const code = norm(o.code);
  if (!code) return { ok: false, error: 'اكتب كود الاسترجاع.' };
  const row = D.db.prepare('SELECT * FROM owner_recovery_codes WHERE code_hash=? AND used_at IS NULL').get(hash(code));
  if (!row) { audit('owner-recovery', 'owner_recovery_denied', { why: 'bad_code', ip: ip }); return { ok: false, error: 'الكود غير صحيح أو مستخدم من قبل.' }; }
  const t0 = o.now == null ? Date.now() : o.now;
  const activate = new Date(t0 + DELAY_HOURS * 3600 * 1000).toISOString();
  const id = D.tx(() => {
    D.db.prepare('UPDATE owner_recovery_codes SET used_at=?, used_ip=? WHERE id=?').run(nowIso(t0), ip, row.id);
    return D.db.prepare('INSERT INTO owner_recovery_requests_v2(method,code_id,requested_at,activate_at,status,ip) VALUES(?,?,?,?,?,?)').run('code', row.id, nowIso(t0), activate, 'pending', ip).lastInsertRowid;
  });
  audit('owner-recovery', 'owner_recovery_requested', { request: Number(id), ip: ip, activate_at: activate, delay_hours: DELAY_HOURS });
  notifyAll('طلب استرجاع حساب المالك', 'فيه طلب استرجاع لحساب المالك من ' + ip + '. مش هيتفعّل قبل ' + activate + '. لو مش انت، ألغِ الأكواد فورًا من الإعدادات.');
  return { ok: true, request: Number(id), activate_at: activate, delay_hours: DELAY_HOURS, note: 'لا يُفعَّل الاسترجاع قبل ٢٤ ساعة، ويحتاج كودًا آخر وقت التفعيل.' };
}

// التفعيل: بعد ٢٤ ساعة + كود تاني غير مستخدم + كلمة سر جديدة سليمة
function finish(opts) {
  const o = opts || {}; ensure();
  const ip = String(o.ip || '-');
  if (!rateOk(ip, o.now)) { audit('owner-recovery', 'owner_recovery_denied', { why: 'rate_finish', ip: ip }); return { ok: false, error: 'محاولات كتير من نفس العنوان. استنى ساعة وجرب تاني.' }; }
  const id = Number(o.request || 0);
  const req = id ? D.db.prepare('SELECT * FROM owner_recovery_requests_v2 WHERE id=?').get(id) : null;
  if (!req || req.status !== 'pending') { audit('owner-recovery', 'owner_recovery_denied', { why: 'no_request', request: id, ip: ip }); return { ok: false, error: 'مفيش طلب استرجاع شغال بالرقم ده.' }; }
  const t = o.now == null ? Date.now() : o.now;
  const left = new Date(req.activate_at).getTime() - t;
  if (left > 0) { audit('owner-recovery', 'owner_recovery_denied', { why: 'too_early', request: id, left_ms: left, ip: ip }); return { ok: false, error: 'لسه بدري: التفعيل بعد ' + Math.ceil(left / 3600000) + ' ساعة.', activate_at: req.activate_at }; }
  const code = norm(o.code);
  const row = code ? D.db.prepare('SELECT * FROM owner_recovery_codes WHERE code_hash=? AND used_at IS NULL').get(hash(code)) : null;
  if (!row) { audit('owner-recovery', 'owner_recovery_denied', { why: 'bad_second_code', request: id, ip: ip }); return { ok: false, error: 'محتاج كود استرجاع تاني صالح عشان التفعيل.' }; }
  const pw = String(o.password || '');
  let why = null;
  if (pw.length < 16) why = 'كلمة المرور ١٦ حرف على الأقل';
  else { try { const r = require('./password').weakReason(pw, { staff: true }); if (typeof r === 'string' && r) why = r; } catch (e) { } }
  if (why) { audit('owner-recovery', 'owner_recovery_denied', { why: 'weak_password', request: id, ip: ip, reason: why }); return { ok: false, error: why }; }
  const owner = ownerUser();
  if (!owner) { audit('owner-recovery', 'owner_recovery_denied', { why: 'no_owner_row', request: id, ip: ip }); return { ok: false, error: 'مفيش حساب مالك مسجل في النظام.' }; }
  const h = D.hashPw(pw);
  const killed = (() => { try { return require('./sessionkill').killAll(D, owner.id, 'owner_recovery'); } catch (e) { return null; } })();
  D.tx(() => {
    D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=0 WHERE id=?').run(h.salt, h.hash, owner.id);
    D.db.prepare('UPDATE owner_recovery_codes SET used_at=?, used_ip=? WHERE id=?').run(nowIso(t), ip, row.id);
    D.db.prepare('UPDATE owner_recovery_requests_v2 SET status=?, activated_at=?, finished_at=?, note=? WHERE id=?').run('active', nowIso(t), nowIso(t), 'owner=' + owner.username, id);
  });
  audit('owner-recovery', 'owner_recovery_activated', { request: id, ip: ip, owner: owner.username, sessions_killed: killed && killed.sessions, tokens_revoked: killed && killed.tokens });
  notifyAll('تم تفعيل استرجاع حساب المالك', 'كلمة سر حساب المالك اتغيرت عن طريق استرجاع بعد ٢٤ ساعة. كل الجلسات اتقفلت. لو مش انت، كلّم الإدارة فورًا.');
  return { ok: true, request: id, owner: owner.username, sessions_killed: killed && killed.sessions };
}

function ownerUser() {
  try {
    const names = require('./backupx').ownerNames();
    for (const n of names) { const r = D.db.prepare('SELECT id,username FROM users WHERE lower(username)=lower(?)').get(String(n)); if (r) return r; }
  } catch (e) { }
  try { const r = D.db.prepare("SELECT id,username FROM users WHERE role='admin' AND active=1 ORDER BY id LIMIT 1").get(); return r || null; } catch (e) { return null; }
}

// الإيميل الاحتياطي: بيتخزن وبعدين يتأكد بكود بيتبعت عليه
function setBackupEmail(email, actor) {
  ensure();
  const e = String(email == null ? '' : email).trim().toLowerCase();
  const RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!RE.test(e)) return { ok: false, error: 'اكتب إيميل صحيح.' };
  const token = String(crypto.randomInt(100000, 999999));
  const at = nowIso();
  D.tx(() => {
    D.db.prepare('DELETE FROM owner_recovery_email').run();
    D.db.prepare('INSERT INTO owner_recovery_email(id,email,verified_at,token_hash,sent_at,set_by) VALUES(1,?,NULL,?,?,?)').run(e, hash(token), at, actor || 'النظام');
  });
  try { const ML = require('./mail'); Promise.resolve().then(() => ML.send([{ to: e, subject: 'تأكيد الإيميل الاحتياطي — ديزل', text: 'كود تأكيد الإيميل الاحتياطي لاسترجاع حساب المالك: ' + token + '\nصالح مرة واحدة.' }])).catch(() => { }); } catch (e2) { }
  audit(actor, 'owner_recovery_email_set', { email: e });
  return { ok: true, email: e, sent: true, note: 'بعتنالك كود على الإيميل. أكّده عشان يبقى قناة استرجاع معتمدة.' };
}
function verifyBackupEmail(code, actor) {
  ensure();
  const row = D.db.prepare('SELECT * FROM owner_recovery_email WHERE id=1').get();
  if (!row) return { ok: false, error: 'مفيش إيميل احتياطي مسجل.' };
  if (row.verified_at) return { ok: true, already: true, email: row.email };
  if (hash(String(code == null ? '' : code).trim()) !== row.token_hash) { audit(actor, 'owner_recovery_email_denied', { why: 'bad_token' }); return { ok: false, error: 'كود التأكيد غير صحيح.' }; }
  D.db.prepare('UPDATE owner_recovery_email SET verified_at=?, token_hash=NULL WHERE id=1').run(nowIso());
  audit(actor, 'owner_recovery_email_verified', { email: row.email });
  return { ok: true, email: row.email };
}
function backupEmail() { ensure(); try { const r = D.db.prepare('SELECT email,verified_at FROM owner_recovery_email WHERE id=1').get(); return r ? { email: r.email, verified: !!r.verified_at } : null; } catch (e) { return null; } }

function notifyAll(title, body) {
  try { const NT = require('./notify'); const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND role IN ('admin','executive')").all().map((r) => r.id); if (ids.length) NT.notify(ids, { title: title, body: body , type: 'account', url: '/staff/#/users'}); } catch (e) { }
  const be = backupEmail();
  if (be && be.verified) { try { const ML = require('./mail'); Promise.resolve().then(() => ML.send([{ to: be.email, subject: title, text: body }])).catch(() => { }); } catch (e) { } }
}

function status() {
  ensure();
  let pending = [];
  try { pending = D.db.prepare("SELECT id,requested_at,activate_at,ip FROM owner_recovery_requests_v2 WHERE status='pending' ORDER BY id DESC LIMIT 20").all(); } catch (e) { pending = []; }
  return { codes_remaining: remainingCodes(), backup_email: backupEmail(), pending: pending, delay_hours: DELAY_HOURS, sms_allowed: false };
}

async function route({ req, res, p, method, u, send, readBody, forbid, nf, ip }) {
  if (!p || p[0] !== 'owner-recovery') return false;
  const isOwner = (x) => { try { return require('./itperms').isOwner(x); } catch (e) { return false; } };
  // مسارات عامة: صاحب الحساب المقفول مالوش جلسة، فمينفعش نطلب تسجيل دخول. محدودة بمحاولات وساعتها ٢٤.
  if (method === 'POST' && p[1] === 'start' && !p[2]) { const b = await readBody(req, 4096); return send(res, 200, start({ code: b.code, method: b.method, ip: ip })), true; }
  if (method === 'POST' && p[1] === 'finish' && !p[2]) { const b = await readBody(req, 4096); return send(res, 200, finish({ request: b.request, code: b.code, password: b.password, ip: ip })), true; }
  if (!u || !isOwner(u)) throw forbid('استرجاع حساب المالك للمالك فقط');
  if (method === 'GET' && !p[1]) return send(res, 200, status()), true;
  if (method === 'POST' && p[1] === 'codes') return send(res, 200, genCodes(u.username)), true;
  if (method === 'POST' && p[1] === 'email' && p[2] === 'verify') { const b = await readBody(req, 4096); return send(res, 200, verifyBackupEmail(b.code, u.username)), true; }
  if (method === 'POST' && p[1] === 'email' && !p[2]) { const b = await readBody(req, 4096); return send(res, 200, setBackupEmail(b.email, u.username)), true; }
  throw nf();
}

module.exports = { ensure, genCodes, start, finish, status, setBackupEmail, verifyBackupEmail, backupEmail, remainingCodes, route, hash, norm, DELAY_HOURS, CODE_COUNT, ALPHABET };
