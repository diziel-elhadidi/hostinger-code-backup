'use strict';
// ============================================================================
// sharelink.js — UI-207: لينك مشاركة عام للقراءة فقط لنقلة واحدة
//   قرار main (2026-12-25): توكن عشوائي ٣٢ بايت · نقلة واحدة · قراءة بس · بيتولّد بفعل صريح من موظف
//   · صلاحية افتراضية ٧ أيام · قابل للإلغاء من نفس الشاشة · rate limit على المسار · ٤٠٤ للتوكن الغلط/المنتهي
//   · اللي بيظهر: من/إلى، الحالة، التاريخ، رقم النقلة، ومراحل الرحلة. مفيش مستندات ولا أسعار ولا أرقام أشخاص
//     ولا بيانات دفع.
// ============================================================================
const crypto = require('node:crypto');
const D = require('./db');

const TTL_DAYS = 7;
const MAX_PER_MIN = 60;                       // rate limit لكل IP على مسار القراءة العام
const HIDDEN = /price|rate|cost|amount|commission|salary|phone|mobile|email|address|passport|national|licen|doc|attach|pod|invoice|ledger|pay|driver|client|supplier|owner|agent|balance|credit/i;

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS share_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT UNIQUE NOT NULL,
    operation TEXT NOT NULL,
    created_by TEXT, created_at TEXT,
    expires_at TEXT, revoked_at TEXT, revoked_by TEXT,
    views INTEGER DEFAULT 0)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_share_links_op ON share_links(operation, id)');
  ready = true;
}
const now = () => D.now();
const err = (msg, status) => { const e = new Error(msg); e.status = status || 400; return e; };

// SHARE-LINK-OPROW (٢٨ ديسمبر ٢٠٢٦): جدول operations مالهوش أعمدة الأماكن — الأماكن على العرض (offers).
//   الاستعلام القديم كان بيرمي (no such column: from_place) والـcatch بيحوّله null، فكل إنشاء لينك كان
//   بيرجع «النقلة غير موجودة». الأماكن بقت بتيجي بjoin على العرض، وباقي الأعمدة زي ما هي.
//   ورقم التتبع العام (DZ…) بيتجاب من pubtrack — مش رقم العرض المقروء (UJ-TRACK-PUB).
function opRow(code) {
  const c = String(code || '').trim().toUpperCase();
  try {
    const r = D.db.prepare(`SELECT o.code, f.from_place, f.to_place, o.status, o.start_date, o.delivery_date
      FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE UPPER(o.code)=?`).get(c);
    if (r) return r;
  } catch (e) { /* الجدول مش جاهز بعد — بنجرب الشكل الأصلي */ }
  try { return D.db.prepare('SELECT code,status,start_date,delivery_date FROM operations WHERE code=?').get(c) || null; } catch (e) { return null; }
}
function publicNoOf(code) { try { return require('./pubtrack').trackNoOf(String(code || '').trim().toUpperCase()) || ''; } catch (e) { return ''; } }

// مراحل الرحلة = قايمة حالات النقلة نفسها (نفس اللي الشاشة بتستخدمه)
function stages() {
  const fallback = ['جديد', 'جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
  try {
    const M = require('./meta');
    const f = (M.entities.operations.fields || []).find((x) => x.k === 'status');
    if (!f) return fallback;
    if (Array.isArray(f.opts)) return f.opts.slice();
    const L = (D.getSettings() || {}).lists || {};
    return Array.isArray(L[f.opts]) && L[f.opts].length ? L[f.opts].slice() : fallback;
  } catch (e) { return fallback; }
}

// الرد العام: الحقول المسموحة بس — أي حقل اسمه داخل HIDDEN ما بيتحطش هنا أصلاً
function payload(code) {
  const o = opRow(code);
  if (!o) return null;
  const S = (() => { try { return D.getSettings() || {}; } catch (e) { return {}; } })();
  const st = stages();
  const status = String(o.status || '');
  const delivered = ['تم التسليم', 'مقفلة مالياً'].includes(status);
  const idx = Math.max(0, st.indexOf(status));
  const out = {
    company: String(S.company_name || 'ديزل'),
    code: publicNoOf(o.code),   // SHARE-LINK-PUBNO: اللينك العام بيعرض رقم DZ العام، مش كود النقلة الداخلي
    from_place: String(o.from_place || ''),
    to_place: String(o.to_place || ''),
    status,
    date: o.start_date || null,
    delivered,
    delivery_date: delivered ? (o.delivery_date || null) : null,
    stages: st,
    stage: delivered ? st.length : idx,
    whatsapp: String(S.company_phone || '').replace(/[^\d]/g, ''),
  };
  for (const k of Object.keys(out)) if (HIDDEN.test(k)) delete out[k];
  return out;
}

function activeOf(code) {
  ensure();
  try { return D.db.prepare("SELECT * FROM share_links WHERE operation=? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1").get(String(code || '').trim().toUpperCase()) || null; } catch (e) { return null; }
}
const alive = (r) => !!r && !r.revoked_at && Date.parse(String(r.expires_at || '')) > Date.now();

// إنشاء بفعل صريح — لينك ساري واحد لكل نقلة (القديم بيتلغى لو فيه)
function create(op, user, days) {
  ensure();
  const code = String(op || '').trim().toUpperCase();
  if (!code) throw err('النقلة مطلوبة', 400);
  if (!opRow(code)) throw err('النقلة غير موجودة', 404);
  const cur = activeOf(code);
  if (alive(cur)) return { ok: true, existing: true, token: cur.token, url: '/s/' + cur.token, operation: code, expires_at: cur.expires_at };
  const ttl = Math.max(1, Math.min(30, Number(days) || TTL_DAYS));
  const token = crypto.randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + ttl * 86400000).toISOString();
  D.db.prepare('INSERT INTO share_links(token,operation,created_by,created_at,expires_at) VALUES(?,?,?,?,?)').run(token, code, (user && (user.username || user.name)) || 'system', now(), exp);
  try { D.audit((user && user.username) || 'system', 'share_link_create', 'operations', code, { expires_at: exp, days: ttl }); } catch (e) {}
  return { ok: true, token, url: '/s/' + token, operation: code, expires_at: exp, days: ttl };
}

function state(op) {
  ensure();
  const code = String(op || '').trim().toUpperCase();
  const r = activeOf(code);
  if (!alive(r)) return { ok: true, active: false, operation: code };
  return { ok: true, active: true, token: r.token, url: '/s/' + r.token, operation: code, expires_at: r.expires_at, created_at: r.created_at, created_by: r.created_by, views: Number(r.views) || 0 };
}

function revoke(op, user) {
  ensure();
  const code = String(op || '').trim().toUpperCase();
  const r = activeOf(code);
  if (!alive(r)) return { ok: true, active: false, operation: code };
  D.db.prepare('UPDATE share_links SET revoked_at=?, revoked_by=? WHERE id=?').run(now(), (user && (user.username || user.name)) || 'system', r.id);
  try { D.audit((user && user.username) || 'system', 'share_link_revoke', 'operations', code, {}); } catch (e) {}
  return { ok: true, active: false, operation: code };
}

// rate limit بسيط في الذاكرة لكل IP (مشترك على كل التوكنات)
const HITS = new Map();
function allow(ip) {
  const k = String(ip || 'unknown');
  const t = Date.now();
  const cur = HITS.get(k);
  if (!cur || t > cur.reset) { HITS.set(k, { n: 1, reset: t + 60000 }); return true; }
  cur.n++;
  return cur.n <= MAX_PER_MIN;
}

// قراءة عامة: التوكن الغلط أو المنتهي أو الملغي = null (المستدعي بيرد ٤٠٤)
function resolve(token, ip) {
  ensure();
  if (!allow(ip)) throw err('محاولات كتير على الرابط — جرّب بعد دقيقة', 429);
  const t = String(token || '').trim();
  if (t.length < 20) return null;                  // توكناتنا ٤٣ حرف (٣٢ بايت base64url)
  const r = D.db.prepare('SELECT * FROM share_links WHERE token=?').get(t);
  if (!alive(r)) return null;
  try { D.db.prepare('UPDATE share_links SET views=COALESCE(views,0)+1 WHERE id=?').run(r.id); } catch (e) {}
  return payload(r.operation);
}

module.exports = { ensure, create, state, revoke, resolve, payload, stages, TTL_DAYS, MAX_PER_MIN, HIDDEN };
