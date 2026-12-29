'use strict';
// ============================================================================
// bolrecv.js — لينك عام لنسخة المستلم (BOL-R-v1)
//
// قرار محمد ٢٩ ديسمبر ٢٠٢٦ (عبر main):
//   • لينك عام مختصر بيرندر **نسخة المستلم بس** من غير تسجيل دخول.
//   • توكن عشوائي غير قابل للتخمين، مربوط بالبوليصة + الإصدار، وميتولدش إلا لما حد يطلبه.
//   • **الانتهاء: أول ما صرف مستحقات النقلة يتقفل** (النقلة «مقفلة مالياً» أو التسويات مقفولة)،
//     وكحماية زيادة سقف ٩٠ يوم لو الصرف ما اتقفلش أبدًا.
//   • كل فتح يتسجل: امتى ومن أي IP وبأي جهاز.
// ============================================================================
const crypto = require('node:crypto');
const D = require('./db');
const db = D.db;
const now = () => new Date().toISOString();
const MAX_DAYS = 90;

function ensure() {
  db.exec(`CREATE TABLE IF NOT EXISTS bol_recv_links(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT UNIQUE NOT NULL,
    bol_no TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_by TEXT, created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked_at TEXT
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS bol_recv_opens(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL, bol_no TEXT,
    at TEXT NOT NULL, ip TEXT, ua TEXT
  )`);
  db.exec('CREATE INDEX IF NOT EXISTS ix_bol_recv_token ON bol_recv_links(token)');
  db.exec('CREATE INDEX IF NOT EXISTS ix_bol_recv_opens ON bol_recv_opens(token)');
}
ensure();

function bolOf(key) {
  const B = require('./bol');
  const k = String(key || '').trim();
  if (!k) return null;
  let b = null;
  try { b = /^OP-/i.test(k) ? ((B.listByOp(k) || [])[0] || null) : B.getByNo(k); } catch (e) { b = null; }
  return b ? B.get(b.id) : null;
}

// هل صرف مستحقات النقلة اتقفل؟ (المصدر: حالة النقلة «مقفلة مالياً» أو كل تسوياتها مقفولة)
function settlementLocked(opCode) {
  const op = String(opCode || '');
  if (!op) return false;
  try {
    const t = db.prepare('SELECT status FROM operations WHERE code=?').get(op);
    if (t && String(t.status || '').trim() === 'مقفلة مالياً') return true;
  } catch (e) {}
  try {
    const rows = db.prepare('SELECT status FROM settlements WHERE code=? OR truck IS NOT NULL AND code=?').all(op, op);
    if (rows.length && rows.every((r) => /مقفول|closed/i.test(String(r.status || '')))) return true;
  } catch (e) {}
  return false;
}

// توليد اللينك — بيتنادى من شاشة البوليصة (زر «رابط المستلم») للتشغيل/الستاف بس.
function create(bolKey, user, opts) {
  const b = bolOf(bolKey);
  if (!b) { const e = new Error('BOL_NOT_FOUND'); e.status = 404; throw e; }
  const days = Math.min(MAX_DAYS, Math.max(1, Number((opts && opts.days) || MAX_DAYS)));
  const token = crypto.randomBytes(24).toString('base64url');   // 32 حرف عشوائي — مش قابل للتخمين
  const at = now();
  const exp = new Date(Date.now() + days * 86400000).toISOString();
  db.prepare('INSERT INTO bol_recv_links(token,bol_no,version,created_by,created_at,expires_at) VALUES(?,?,?,?,?,?)')
    .run(token, b.bol_no, b.version, user || 'system', at, exp);
  try { D.audit(user || 'system', 'bol_recv_link_created', 'bols', b.bol_no, { version: b.version, expires_at: exp }); } catch (e) {}
  return { token, url: '/r/' + token, bol_no: b.bol_no, version: b.version, expires_at: exp, max_days: MAX_DAYS };
}

// فحص اللينك من غير ما نسجل فتح (للاستخدام في الاختبارات وأي معاينة)
function resolve(token) {
  const t = String(token || '').trim();
  if (!t) return { ok: false, reason: 'not_found' };
  const row = db.prepare('SELECT * FROM bol_recv_links WHERE token=?').get(t);
  if (!row) return { ok: false, reason: 'not_found' };
  if (row.revoked_at) return { ok: false, reason: 'revoked' };
  if (Date.parse(row.expires_at) <= Date.now()) return { ok: false, reason: 'expired' };
  const b = bolOf(row.bol_no);
  if (!b) return { ok: false, reason: 'not_found' };
  if (String(b.status) !== 'valid') return { ok: false, reason: 'not_valid' };
  if (settlementLocked(b.op_code)) return { ok: false, reason: 'settled' };
  return { ok: true, bol: b, link: row };
}

// فتح اللينك من الصفحة العامة: بيسجل كل فتح (IP + جهاز + وقت) وبعدها بيرجع النتيجة.
function open(token, req) {
  const t = String(token || '').trim();
  const ip = (req && (req.headers && (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || (req.socket && req.socket.remoteAddress))) || null;
  const ua = (req && req.headers && String(req.headers['user-agent'] || '').slice(0, 200)) || null;
  const r = resolve(t);
  try { db.prepare('INSERT INTO bol_recv_opens(token,bol_no,at,ip,ua) VALUES(?,?,?,?,?)').run(t, (r.link && r.link.bol_no) || null, now(), ip, ua); } catch (e) {}
  try { D.audit('anon', r.ok ? 'bol_recv_open' : 'bol_recv_denied', 'bols', (r.link && r.link.bol_no) || t, JSON.stringify({ reason: r.ok ? null : r.reason, ip })); } catch (e) {}
  return r;
}

const opensOf = (token) => { try { return db.prepare('SELECT at,ip,ua FROM bol_recv_opens WHERE token=? ORDER BY id DESC').all(String(token || '')); } catch (e) { return []; } };
const revoke = (token, user) => { const t = String(token || '').trim(); const r = db.prepare('UPDATE bol_recv_links SET revoked_at=? WHERE token=? AND revoked_at IS NULL').run(now(), t); try { D.audit(user || 'system', 'bol_recv_link_revoked', 'bols', t, null); } catch (e) {} return { revoked: !!r.changes }; };

// صفحة عامة: البوليصة بس — من غير أي أزرار تعديل ولا بيانات داخلية.
function page(token, req) {
  const r = open(token, req);
  const shell = (title, body, code) => ({ status: code, html: `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><meta name="robots" content="noindex, nofollow"><style>body{font-family:system-ui,sans-serif;background:#eef1f5;margin:0;padding:16px}.msg{max-width:560px;margin:60px auto;background:#fff;border-radius:12px;padding:24px;text-align:center;color:#1f2a44}h1{font-size:20px;margin:0 0 8px}p{color:#5a6478;font-size:15px;margin:0}</style></head><body>${body}</body></html>` });
  if (!r.ok) {
    const msg = r.reason === 'expired' || r.reason === 'settled'
      ? ['انتهت صلاحية الرابط', 'الرابط ده انتهت صلاحيته — اطلب نسخة جديدة من ديزل.']
      : ['الرابط غير صالح', 'الرابط غير صحيح أو اتلغى.'];
    return shell(msg[0], `<div class="msg"><h1>${msg[0]}</h1><p>${msg[1]}</p></div>`, 404);
  }
  let html = '';
  try { html = require('./bol').printHtml(r.bol, 'receiver', { gate: false }) || ''; } catch (e) { html = ''; }
  if (!html) return shell('تعذّر التحميل', '<div class="msg"><h1>تعذّر تحميل البوليصة</h1><p>حاول تاني بعد شوية.</p></div>', 500);
  // شيل شريط أزرار الطباعة/المعاينة — الصفحة العامة للقراءة بس
  html = html.replace(/<div class="pbar[^"]*"[\s\S]*?<\/div>/g, '');   // شريط الأزرار كله (فيه كلاس screen-only كمان)
  html = html.replace(/<button[\s\S]*?<\/button>/gi, '');
  return { status: 200, html };
}

module.exports = { ensure, create, resolve, open, page, opensOf, revoke, settlementLocked, MAX_DAYS };
