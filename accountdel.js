'use strict';
// 2026-12-14 (متطلب Google Play + قرار محمد): طلب حذف حساب من غير تسجيل دخول.
// الخطوة ١: contact → كود OTP على الإيميل/الموبايل المسجّل. الخطوة ٢: الكود → صف طلب في account_delete_requests بمهلة ٣٠ يوم.
// مفيش تسريب وجود الحساب: الرد واحد في الحالتين.
const D = require('./db');
const EA = require('./emailauth');
const OTP = require('./otp');

const DAY = 86400000, DUE_DAYS = 30, WARN_DAYS = 3;
let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS account_delete_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, party TEXT, status TEXT, note TEXT, at TEXT)");
  const cols = new Set(D.db.prepare('PRAGMA table_info(account_delete_requests)').all().map((r) => r.name));
  const add = [['source', 'TEXT'], ['contact', 'TEXT'], ['due_at', 'TEXT'], ['verified_at', 'TEXT'], ['appr1', 'TEXT'], ['appr1_at', 'TEXT'], ['appr2', 'TEXT'], ['appr2_at', 'TEXT'], ['executed_at', 'TEXT'], ['backup_path', 'TEXT'], ['warned_at', 'TEXT'], ['err', 'TEXT']];
  for (const [c, t] of add) if (!cols.has(c)) D.db.exec(`ALTER TABLE account_delete_requests ADD COLUMN ${c} ${t}`);
  ready = true;
}
const HITS = new Map();
function limited(key, max, winMs) {
  const now = Date.now(); const a = (HITS.get(key) || []).filter((t) => now - t < winMs);
  a.push(now); HITS.set(key, a); if (HITS.size > 5000) HITS.clear();
  return a.length > max;
}
const mask = (v) => {
  const s = String(v || '').trim();
  if (s.includes('@')) { const [a, b] = s.split('@'); return (a.length <= 2 ? a.slice(0, 1) : a.slice(0, 2)) + '***@' + b; }
  const d = s.replace(/\D/g, ''); return d.length >= 6 ? d.slice(0, 3) + '***' + d.slice(-2) : '***';
};
const plusDays = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString();

function notifyManagers(title, body, url) {
  try { const NT = require('./notify'); const M = require('./meta'); NT.safe(() => NT.notify(NT.staff([...M.MANAGERS]), { title, body, url })); } catch (e) {}
}

async function route({ req, res, p, method, send, readBody, bad, HttpErr, ip }) {
  if (p[0] !== 'account-deletion-request') return false;
  ensure();
  if (method !== 'POST') throw bad('POST بس');
  if (limited('adr|' + ip, 10, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية.');
  const b = await readBody(req, 8 * 1024);
  const contact = String(b.contact || '').trim().slice(0, 120);
  if (!contact) throw bad('اكتب رقم الموبايل أو الإيميل المسجّل في حسابك.');
  const uu = EA.userByPhone(contact) || EA.userByEmail(contact);

  if (p[1] === 'verify') {
    const code = String(b.code || '').replace(/\D/g, '');
    if (code.length !== 6) throw bad('اكتب الكود السداسي.');
    if (!uu || !OTP.verify(uu, code)) { if (uu) D.audit(uu.username, 'account_delete_otp_fail', 'users', uu.username, { ip }); return send(res, 401, { error: 'الكود غلط أو منتهي. اطلب كود جديد.' }), true; }
    const now = D.now();
    const dup = D.db.prepare("SELECT id FROM account_delete_requests WHERE user_id=? AND status IN ('جديد','بانتظار التنفيذ') ORDER BY id DESC LIMIT 1").get(uu.id);
    if (dup) return send(res, 200, { ok: true, id: dup.id, already: true }), true;
    const party = String(uu.party || '');
    const id = Number(D.db.prepare('INSERT INTO account_delete_requests (user_id,username,party,status,note,at,source,contact,due_at,verified_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(uu.id, uu.username, party, 'بانتظار التنفيذ', String(b.note || '').trim().slice(0, 300), now, 'web', mask(contact), plusDays(now, DUE_DAYS), now).lastInsertRowid);
    D.audit(uu.username, 'account_delete_request', 'users', uu.username, { request: id, source: 'web', due_at: plusDays(now, DUE_DAYS) });
    notifyManagers('طلب حذف حساب من الموقع', `الحساب ${uu.username} طلب حذف حسابه من صفحة الحذف. التنفيذ التلقائي بعد ٣٠ يوم (${plusDays(now, DUE_DAYS).slice(0, 10)}).`, '/staff/#/users');
    return send(res, 200, { ok: true, id, due_at: plusDays(now, DUE_DAYS) }), true;
  }

  // الخطوة ١ — إرسال الكود (رد واحد سواء الحساب موجود أو لأ)
  if (!uu || !uu.active) return send(res, 200, { ok: true, need_code: true, contact: mask(contact) }), true;
  if (!uu.email) return send(res, 200, { ok: true, need_code: false, manual: true, message: 'مفيش إيميل مسجّل على الحساب. ابعت طلبك من الإيميل أو الواتساب المسجّل في حسابك.' }), true;
  const rr = await EA.issueAndDeliver(uu, 'كود تأكيد حذف الحساب — ديزل');
  if (rr.via === 'cooldown') return send(res, 200, { ok: true, need_code: true, contact: mask(uu.email), cooldown: true }), true;
  if (rr.via === 'failed') throw new HttpErr(503, 'تعذر إرسال الكود. حاول بعد شوية.');
  return send(res, 200, { ok: true, need_code: true, contact: mask(uu.email) }), true;
}

module.exports = { route, ensure, DUE_DAYS, WARN_DAYS, mask };
