'use strict';
// تتبع المستقطب (بند محمد 2026-12-08 عبر Main): كل سواق وكل طرف (عميل/مورد/مالك/وكيل) بيعرف مين جابه،
// من أنهي مصدر، وامتى، ومستخدم أنهي حساب سجّله. المصدر مش بيتسيب فاضي أبدًا: الافتراضي «مباشر».
const D = require('./db');
const TABLES = ['drivers', 'parties'];
const COLS = [['acquired_by', 'TEXT'], ['acquired_source', 'TEXT'], ['acquired_at', 'TEXT'], ['acquired_by_user', 'TEXT']];
for (const t of TABLES) {
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(' + t + ')').all().map((r) => r.name));
    for (const [c, ty] of COLS) if (!have.has(c)) D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty);
  } catch (e) { /* الجدول مش موجود */ }
}
const SOURCES = ['مباشر', 'كود حملة', 'ترشيح', 'تليفون', 'معرض'];
// تقرير لكل مستقطب: كام سجل جاب، من أنهي مصدر، وكام لسه نشط. الفلترة بالتاريخ اختيارية.
async function route(ctx) {
  const { res, url, p, method, u, send, forbid } = ctx;
  if (p[0] !== 'acquirer-report') return false;
  if (!['admin', 'executive', 'data', 'sales'].includes(u.role)) throw forbid('تقرير المستقطبين للإدارة والمبيعات');
  if (method !== 'GET') return false;
  const from = String(url.searchParams.get('from') || '').slice(0, 10), to = String(url.searchParams.get('to') || '').slice(0, 10);
  const win = (r) => (!from || String(r.acquired_at || '') >= from) && (!to || String(r.acquired_at || '') <= to);
  const drv = D.db.prepare('SELECT code,name,status,is_archived,acquired_by,acquired_source,acquired_at,acquired_by_user FROM drivers WHERE 1=1' + D.noTest('drivers')).all().filter(win).map((r) => Object.assign({ kind: 'سواق' }, r));
  const par = D.db.prepare('SELECT code,name,type,is_archived,acquired_by,acquired_source,acquired_at,acquired_by_user FROM parties WHERE 1=1' + D.noTest('parties')).all().filter(win).map((r) => Object.assign({ kind: r.type || 'طرف' }, r));
  const all = drv.concat(par);
  const by = new Map();
  for (const r of all) {
    const k = String(r.acquired_by || '').trim() || 'مش مسجل';
    const g = by.get(k) || { by: k, total: 0, active: 0, sources: {}, kinds: {}, last: '' };
    g.total++;
    const act = !r.is_archived && String(r.status || '') !== 'غير نشط';
    if (act) g.active++;
    const src = String(r.acquired_source || '').trim() || 'مباشر';
    g.sources[src] = (g.sources[src] || 0) + 1;
    const kk = r.kind; g.kinds[kk] = (g.kinds[kk] || 0) + 1;
    if (String(r.acquired_at || '') > g.last) g.last = String(r.acquired_at || '');
    by.set(k, g);
  }
  const rows = [...by.values()].sort((a, b) => b.total - a.total || String(a.by).localeCompare(String(b.by), 'ar'));
  const totals = { all: all.length, active: all.filter((r) => !r.is_archived && String(r.status || '') !== 'غير نشط').length, bys: rows.length };
  return send(res, 200, { rows, totals, from, to, sources: SOURCES }), true;
}
// اقتراحات خانة المستقطب: أسماء الموظفين + الأسماء المستخدمة قبل كده، مع تجميع المتشابه (نفس الاسم بكتابة مختلفة)
const normName = (s) => String(s || '').toLowerCase()
  .replace(/[\u064B-\u065F\u0670]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/\s+/g, ' ').trim();
async function route2(ctx) {
  const { res, url, p, method, u, send, forbid } = ctx;
  if (p[0] !== 'acquirer-suggestions') return false;
  if (!['admin', 'executive', 'data', 'sales'].includes(u.role)) throw forbid();
  if (method !== 'GET') return false;
  const q = normName(url.searchParams.get('q') || '');
  const used = {};
  for (const t of TABLES) {
    let rows = [];
    try { rows = D.db.prepare('SELECT acquired_by, COUNT(*) n FROM "' + t + '" WHERE acquired_by IS NOT NULL AND LENGTH(TRIM(acquired_by))>0 GROUP BY acquired_by').all(); } catch (e) { rows = []; }
    for (const r of rows) { const k = normName(r.acquired_by); const cur = used[k] || { name: String(r.acquired_by).trim(), count: 0 }; cur.count += r.n; used[k] = cur; }
  }
  let employees = [];
  try { employees = D.db.prepare('SELECT name FROM employees ORDER BY name').all().map((r) => String(r.name || '').trim()).filter(Boolean); } catch (e) { employees = []; }
  const names = Object.values(used).sort((a, b) => b.count - a.count);
  const match = (x) => !q || normName(x).includes(q);
  return send(res, 200, { names: names.filter((n) => match(n.name)), employees: employees.filter(match).slice(0, 200) }), true;
}
module.exports = { TABLES, SOURCES, COLS, route, route2, normName };
