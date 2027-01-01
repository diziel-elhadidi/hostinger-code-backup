'use strict';
// ============================================================================
// vendorreadlog.js — VENDOR-DATA-ISOLATION-UI-ACCESSLOG (٣١ ديسمبر ٢٠٢٦)
// سجل قراءة بيانات المزودين: مين قرا · إيه (كيان + معرّف) · إمتى · من أي مسار.
//   - جدول جديد بس (vendor_read_log) — مفيش أي تعديل على جدول موجود.
//   - **ممنوع تسجيل قيم البيانات** — المفاتيح بس (كيان/معرّف/مسار/حساب).
//   - فشل التسجيل مايمنعش القراءة: بيتبلع في procsafe.
//   - قراءة بس: مفيش تسجيل للكتابة هنا.
//   GET /api/vendor-admin/read-log?party=&limit=   للموظفين (admin/executive/data/operations)
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'data', 'operations'];
const LIMIT_MAX = 200;

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_read_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  at        TEXT NOT NULL,
  user_id   INTEGER,
  username  TEXT,
  party     TEXT,
  entity    TEXT,
  entity_id TEXT,
  path      TEXT
)`);
try { D.db.exec('CREATE INDEX IF NOT EXISTS ix_vrl_party_at ON vendor_read_log(party, at)'); } catch (e) { }

function note(rec) {
  try {
    const r = rec || {};
    D.db.prepare('INSERT INTO vendor_read_log(at,user_id,username,party,entity,entity_id,path) VALUES(?,?,?,?,?,?,?)')
      .run(D.now(), r.user_id == null ? null : Number(r.user_id), r.username || null, r.party || null, r.entity || null, r.entity_id == null ? null : String(r.entity_id).slice(0, 80), r.path || null);
    return true;
  } catch (e) {
    try { require('./procsafe').note({ action: 'vendor_read_log_failed', detail: { party: rec && rec.party, entity: rec && rec.entity } }, e); } catch (x) { }
    return false;   // الفشل مسجل ومش بيمنع القراءة
  }
}

function list(party, limit) {
  const n = Math.min(LIMIT_MAX, Math.max(1, Number(limit) || 50));
  const rows = party
    ? D.db.prepare('SELECT * FROM vendor_read_log WHERE party=? ORDER BY id DESC LIMIT ?').all(String(party), n)
    : D.db.prepare('SELECT * FROM vendor_read_log ORDER BY id DESC LIMIT ?').all(n);
  return rows;
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'read-log') return false;
  if (!u) { const e = new Error('يتطلب تسجيل الدخول'); e.status = 403; throw e; }
  if (!STAFF.includes(String(u.role || ''))) { const e = new Error('سجل قراءة بيانات المزودين للموظفين بس'); e.status = 403; throw e; }
  if (method !== 'GET') { const e = new Error('سجل القراءة للعرض بس'); e.status = 403; throw e; }
  const q = ctx.url && ctx.url.searchParams;
  const party = q && q.get('party');
  send(ctx.res, 200, { party: party || null, rows: list(party, q && q.get('limit')) });
  return true;
}

module.exports = { route, note, list };
