'use strict';
// بند ١٢٢ — تنبيه + تسجيل تلقائي لأعطال الأزرار: أي زر بيرمي خطأ أو بياخد أكتر من ٥ ثواني.
// موديول مستقل: بيعمل جدوله بنفسه، مسار واحد للتسجيل ومسار للإدارة.
//   POST /api/uierr        {screen, action, kind:'error'|'slow', ms, message}
//   GET  /api/uierr        (admin/executive) أعلى الأعطال بالتكرار
// القاعدة: كل عطل بيتسجل مرة واحدة لكل (شاشة + زر + نوع + رسالة) وعدّاد بيزيد — عشان القايمة تبقى قابلة للعمل مش سيل.

const SLOW_MS = 5000;                                  // ٥ ثواني = بطيء
const KINDS = ['error', 'slow'];
const READ_ROLES = ['admin', 'executive', 'ops_mgr'];
const DDL = [
  "CREATE TABLE IF NOT EXISTS ui_error_log (sig TEXT PRIMARY KEY, screen TEXT NOT NULL, action TEXT NOT NULL, kind TEXT NOT NULL, message TEXT, ms INTEGER, count INTEGER NOT NULL DEFAULT 1, first_at TEXT NOT NULL, last_at TEXT NOT NULL, by_user TEXT)",
  "CREATE INDEX IF NOT EXISTS idx_uierr_last ON ui_error_log(last_at)"
];

function txt(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 200); }
function n(v) { const x = Number(v); return Number.isFinite(x) ? x : null; }

// توقيع التجميع: نفس الشاشة والزر والنوع والرسالة = نفس العطل
function sigOf(e) { return [txt(e.screen, 60), txt(e.action, 60), txt(e.kind, 10), txt(e.message, 120)].join('|'); }

// فحص الإدخال — اللي مش عطل حقيقي بيترفض
function validate(e) {
  const o = e || {};
  const kind = txt(o.kind, 10) || 'error';
  if (!KINDS.includes(kind)) return { ok: false, error: 'نوع العطل لازم error أو slow' };
  const screen = txt(o.screen, 60), action = txt(o.action, 60);
  if (!screen) return { ok: false, error: 'اكتب الشاشة' };
  if (!action) return { ok: false, error: 'اكتب الزر أو الإجراء' };
  const ms = n(o.ms);
  if (kind === 'slow' && !(ms != null && ms >= SLOW_MS)) return { ok: false, error: 'البطء أقل من ٥ ثواني — مش عطل' };
  const message = txt(o.message, 120);
  if (kind === 'error' && !message) return { ok: false, error: 'اكتب رسالة الخطأ' };
  return { ok: true, entry: { screen, action, kind, ms: ms == null ? null : Math.round(ms), message: message || null } };
}

// التجميع على صفوف موجودة — دالة نقية بتتختبر لوحدها
function merge(existing, entry, at, byUser) {
  const e = entry || {};
  const sig = sigOf(e);
  const prev = (existing || []).find((r) => r.sig === sig) || null;
  const row = {
    sig, screen: e.screen, action: e.action, kind: e.kind,
    message: e.message || null, ms: e.ms == null ? null : e.ms,
    count: (prev ? Number(prev.count) || 0 : 0) + 1,
    first_at: prev ? prev.first_at : at, last_at: at,
    by_user: byUser || (prev ? prev.by_user : null)
  };
  return row;
}

// تقرير الإدارة: الأعلى تكرارًا الأول
function report(rows, limit) {
  const list = (rows || []).slice().sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0) || String(b.last_at || '').localeCompare(String(a.last_at || '')));
  return { total: list.reduce((s, r) => s + (Number(r.count) || 0), 0), distinct: list.length, items: list.slice(0, limit || 50) };
}

let _D = null;
function store() { if (!_D) { _D = require('./db'); ensureTable(_D); } return _D; }
function ensureTable(D) { for (const q of DDL) { try { D.db.exec(q); } catch (e) { if (!/already exists/i.test(String(e && e.message))) console.error('uierr DDL:', e.message); } } }

async function route(c) {
  const { p, method, u, send, readBody, bad } = c;
  if (!p || p[0] !== 'uierr') return false;
  if (p[1]) return false;
  const D = store();
  if (method === 'POST') {
    const v = validate(await readBody(c.req));
    if (!v.ok) throw bad(v.error);
    const at = new Date().toISOString();
    const prev = D.db.prepare('SELECT * FROM ui_error_log WHERE sig=?').get(sigOf(v.entry)) || null;
    const row = merge(prev ? [prev] : [], v.entry, at, u ? u.username : null);
    D.db.prepare('INSERT INTO ui_error_log(sig,screen,action,kind,message,ms,count,first_at,last_at,by_user) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(sig) DO UPDATE SET count=excluded.count, last_at=excluded.last_at, ms=excluded.ms, message=excluded.message').run(row.sig, row.screen, row.action, row.kind, row.message, row.ms, row.count, row.first_at, row.last_at, row.by_user);
    send(c.res, 200, { ok: true, count: row.count });
    return true;
  }
  if (method === 'GET') {
    if (!u || !READ_ROLES.includes(u.role)) throw bad('تقرير أعطال الواجهة للإدارة');
    const rows = D.db.prepare('SELECT * FROM ui_error_log ORDER BY count DESC, last_at DESC LIMIT 200').all();
    send(c.res, 200, report(rows, 50));
    return true;
  }
  return false;
}

module.exports = { validate, merge, report, sigOf, ensureTable, route, SLOW_MS, KINDS, READ_ROLES };
