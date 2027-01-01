'use strict';
// ============================================================================
// vendordocs.js — P40 · VENDOR-DOC-EXPIRY-AUTO-SUSPEND
//   مستندات المزود بتاريخ انتهاء وحالة (ساري · قرب يخلص · منتهي)، وجوب يومي بيعلّم المنتهي
//   ويحوّل المزود لـ«موقوف — مستندات» (عن طريق vendorsuspend الحقيقي)، وتنبيه قبل الانتهاء ٣٠/٧ أيام.
//
//   GET  /api/vendor-admin/docs?party=SP-1     مستندات مزود بحالتها وأيامها المتبقية
//   POST /api/vendor-admin/docs/expiry         { party, doc, expires_at }  — للموظف بس
//   sweep()                                    الجوب اليومي (idempotent: تنبيه واحد لكل نافذة)
//
// VENDOR-DOC-EXPIRY-AUTO-SUSPEND-PERM: تعديل التواريخ للموظف (admin/executive/data/operations) —
//   حساب المزود (portal) مايعدّلش تاريخ مستنده بنفسه.
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'data', 'operations'];
const DOCS = ['السجل التجاري', 'رخصة النقل البري', 'البطاقة الضريبية', 'صور العربية', 'إثبات الملكية أو التوكيل'];
const OK = 'ساري', SOON = 'قرب يخلص', EXPIRED = 'منتهي';
const WARN30 = 30, WARN7 = 7;

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  doc TEXT NOT NULL,
  expires_at TEXT,
  set_by TEXT,
  set_at TEXT,
  updated_at TEXT,
  UNIQUE(party, doc)
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_doc_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  doc TEXT NOT NULL,
  kind TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE(party, doc, kind)
)`);

function daysLeft(date) {
  if (!date) return null;
  const t = Date.parse(String(date).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(t)) return null;
  const today = Date.parse(String(D.now()).slice(0, 10) + 'T00:00:00Z');
  return Math.floor((t - today) / 86400000);
}
function statusOf(date) {
  const d = daysLeft(date);
  if (d === null) return null;
  if (d < 0) return EXPIRED;
  if (d <= WARN30) return SOON;
  return OK;
}
function vendorRow(code) { return D.db.prepare("SELECT code,name FROM parties WHERE code=? AND type=?").get(clip(code, 40), 'مورد') || null; }

function list(party) {
  const p = clip(party, 40);
  const rows = D.db.prepare('SELECT doc,expires_at,set_by,updated_at FROM vendor_docs WHERE party=? ORDER BY doc').all(p);
  return rows.map((r) => Object.assign({}, r, { days_left: daysLeft(r.expires_at), status: statusOf(r.expires_at) }));
}

function setExpiry(body, u) {
  if (!u || !STAFF.includes(u.role)) throw forbid('تواريخ مستندات المزود للموظف فقط — المزود مايعدّلش تاريخ مستنده');
  const party = clip(body && body.party, 40), doc = clip(body && body.doc, 60), date = clip(body && body.expires_at, 10);
  if (!party || !doc) throw err('party و doc مطلوبين');
  if (!vendorRow(party)) throw nf('مزود غير موجود: ' + party);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw err('تاريخ الانتهاء يجب أن يكون YYYY-MM-DD');
  const now = D.now();
  D.db.prepare(`INSERT INTO vendor_docs(party,doc,expires_at,set_by,set_at,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(party,doc) DO UPDATE SET expires_at=excluded.expires_at, set_by=excluded.set_by, updated_at=excluded.updated_at`)
    .run(party, doc, date, u.username || u.name || null, now, now);
  // تاريخ جديد = نافذة تنبيه جديدة
  D.db.prepare('DELETE FROM vendor_doc_alerts WHERE party=? AND doc=?').run(party, doc);
  try { D.audit(u.username || 'system', 'vendor_doc_expiry_set', 'parties', party, { doc, date }); } catch (e) { }
  return list(party).find((x) => x.doc === doc) || null;
}

function notified(party, doc, kind) {
  const r = D.db.prepare('SELECT 1 AS x FROM vendor_doc_alerts WHERE party=? AND doc=? AND kind=?').get(party, doc, kind);
  if (r) return true;
  D.db.prepare('INSERT INTO vendor_doc_alerts(party,doc,kind,sent_at) VALUES(?,?,?,?)').run(party, doc, kind, D.now());
  return false;
}
function notifyParty(code, title, body, tag) {
  try {
    const NT = require('./notify');
    const ids = NT.party(code) || [];
    if (ids.length) NT.safe(() => NT.notify(ids, { title, body, tag, type: 'account', url: '/supplier/#/home' }));
    return ids.length;
  } catch (e) { return 0; }
}

// الجوب اليومي: تنبيه ٣٠/٧ + إيقاف عند الانتهاء. idempotent — تشغيله مرتين مايكررش إشعار ولا إيقاف.
function sweep() {
  const out = { checked: 0, warned30: 0, warned7: 0, suspended: 0, already: 0 };
  const VS = require('./vendorsuspend');
  for (const r of D.db.prepare('SELECT party,doc,expires_at FROM vendor_docs WHERE expires_at IS NOT NULL').all()) {
    out.checked++;
    const d = daysLeft(r.expires_at);
    if (d === null) continue;
    if (d < 0) {
      if (VS.isSuspended(r.party)) { out.already++; continue; }
      VS.suspend({ party: r.party, reason: 'مستند منتهي: ' + r.doc + ' (' + r.expires_at + ')' }, { role: 'admin', username: 'job:vendor-docs' });
      if (!notified(r.party, r.doc, 'expired')) notifyParty(r.party, 'إيقاف استقبال الطلبات — مستند منتهي', 'مستندك «' + r.doc + '» انتهى بتاريخ ' + r.expires_at + '. ارفع المستند الجديد لرفع الإيقاف.', 'vendor-doc-expired-' + r.party + '-' + r.doc);
      out.suspended++;
      continue;
    }
    if (d <= WARN7) {
      if (!notified(r.party, r.doc, 'warn7')) { notifyParty(r.party, 'مستندك بيخلص بعد ' + d + ' يوم', '«' + r.doc + '» بينتهي ' + r.expires_at + '. ارفعه قبل التاريخ عشان مايقفش استقبال طلباتك.', 'vendor-doc-7-' + r.party + '-' + r.doc); out.warned7++; }
    } else if (d <= WARN30) {
      if (!notified(r.party, r.doc, 'warn30')) { notifyParty(r.party, 'مستندك بيخلص بعد ' + d + ' يوم', '«' + r.doc + '» بينتهي ' + r.expires_at + '.', 'vendor-doc-30-' + r.party + '-' + r.doc); out.warned30++; }
    }
  }
  return out;
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'docs') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  if (method === 'GET') {
    const q = ctx.url && ctx.url.searchParams;
    const party = q && q.get('party');
    if (!party) throw err('party مطلوب');
    if (!STAFF.includes(u.role) && !(u.role === 'portal' && String(u.party || '') === String(party))) throw forbid('مستندات المزودين للموظف أو للمزود نفسه');
    send(ctx.res, 200, { party, docs: list(party) });
    return true;
  }
  if (method === 'POST' && p[2] === 'expiry') { send(ctx.res, 200, setExpiry(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'sweep') {
    if (!STAFF.includes(u.role)) throw forbid('تشغيل الجوب للموظف فقط');
    send(ctx.res, 200, sweep()); return true;
  }
  return false;
}

module.exports = { route, list, setExpiry, sweep, daysLeft, statusOf, DOCS, OK, SOON, EXPIRED, WARN30, WARN7 };
