'use strict';
// ============================================================================
// opproject.js — بند ٤٩ (2026-12-21): ربط النقلة بمشروع + جدول نقلات وفلوس على صفحة المشروع.
//   - العمود project على operations nullable، ومفيش أي backfill: النقلات القديمة تفضل من غير مشروع.
//   - القراءة فقط: الشاشة بتعرض النقلات المرتبطة والمبالغ من نفس أعمدة النقلة، مفيش حساب فلوس جديد.
//   GET /api/projects/<code>/trips  → { rows, totals }
// ============================================================================
const D = require('./db');

let _x = null;
function setDb(x) { _x = x; return module.exports; }
const db = () => _x || D.db;

function ensure() {
  const d = db();
  const cols = new Set(d.prepare('PRAGMA table_info(operations)').all().map((c) => c.name));
  if (!cols.has('project')) d.exec('ALTER TABLE operations ADD COLUMN project TEXT');
  d.exec('CREATE INDEX IF NOT EXISTS ix_operations_project ON operations(project)');
}

const N = (v) => (v == null || v === '' || isNaN(Number(v)) ? 0 : Number(v));

function tripsOf(project) {
  const code = String(project || '').trim();
  if (!code) return { rows: [], totals: { count: 0, client: 0, supplier: 0, margin: 0 } };
  const rows = db().prepare(
    'SELECT code, status, start_date, delivery_date, client_name, truck, c_rate, s_rate,' +
    ' client_price, supplier_price, distance_km FROM operations WHERE project=? ORDER BY start_date DESC, id DESC'
  ).all(code).map((r) => Object.assign({}, r, {
    margin: Math.round((N(r.client_price) - N(r.supplier_price)) * 100) / 100,
  }));
  const totals = rows.reduce((a, r) => ({
    count: a.count + 1,
    client: Math.round((a.client + N(r.client_price)) * 100) / 100,
    supplier: Math.round((a.supplier + N(r.supplier_price)) * 100) / 100,
    margin: Math.round((a.margin + N(r.margin)) * 100) / 100,
  }), { count: 0, client: 0, supplier: 0, margin: 0 });
  return { rows, totals };
}

async function route(ctx) {
  const { p, method, u, send } = ctx;
  if (!p || p[0] !== 'projects' || !p[1] || p[2] !== 'trips') return false;
  if (!u) throw Object.assign(new Error('محتاج تسجيل دخول'), { status: 401 });
  if (!['admin', 'executive', 'sales', 'operations', 'accountant', 'reviewer', 'fin_mgr', 'acc_mgr'].includes(String(u.role || ''))) {
    throw Object.assign(new Error('نقلات المشروع للتشغيل والمبيعات والحسابات'), { status: 403 });
  }
  if (method !== 'GET') return false;
  send(ctx.res, 200, tripsOf(decodeURIComponent(p[1])));
  return true;
}

module.exports = { ensure, tripsOf, route, setDb };
