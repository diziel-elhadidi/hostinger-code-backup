'use strict';
// تتبع المستقطب (بند محمد 2026-12-08 عبر Main): كل سواق وكل طرف (عميل/مورد/مالك/وكيل) بيعرف مين جابه،
// من أنهي مصدر، وامتى، ومستخدم أنهي حساب سجّله. المصدر مش بيتسيب فاضي أبدًا: الافتراضي «مباشر».
const D = require('./db');
const TABLES = ['drivers', 'parties'];
const COLS = [['acquired_by', 'TEXT'], ['acquired_source', 'TEXT'], ['acquired_at', 'TEXT'], ['acquired_by_user', 'TEXT'], ['source_unknown', 'INTEGER']];
for (const t of TABLES) {
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(' + t + ')').all().map((r) => r.name));
    for (const [c, ty] of COLS) if (!have.has(c)) D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty);
  } catch (e) { /* الجدول مش موجود */ }
}
// 2026-12-16 (قرار محمد عبر Main): «غير معروف» مصدر قائم بذاته — مش «مباشر».
// الفرق بين «حد قال إنه مباشر» و«محدش سأل» هو اللي التقرير لازم يوريه، وميصحّ يمسحه default.
const UNKNOWN = 'غير معروف';
const SOURCES = ['مباشر', 'كود حملة', 'ترشيح', 'تليفون', 'معرض', UNKNOWN];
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
    const src = String(r.acquired_source || '').trim() || UNKNOWN;
    g.sources[src] = (g.sources[src] || 0) + 1;
    const kk = r.kind; g.kinds[kk] = (g.kinds[kk] || 0) + 1;
    if (String(r.acquired_at || '') > g.last) g.last = String(r.acquired_at || '');
    by.set(k, g);
  }
  const rows = [...by.values()].sort((a, b) => b.total - a.total || String(a.by).localeCompare(String(b.by), 'ar'));
  const act = (r) => !r.is_archived && String(r.status || '') !== 'غير نشط';
  const totals = {
    all: all.length,
    active: all.filter(act).length,
    bys: rows.length,
    direct: all.filter((r) => String(r.acquired_source || '').trim() === 'مباشر').length,
    unknown: all.filter((r) => { const v = String(r.acquired_source || '').trim(); return !v || v === UNKNOWN; }).length,
    noAcquirer: all.filter((r) => !String(r.acquired_by || '').trim()).length,
  };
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
// قاعدة التسجيل (قرار محمد 2026-12-16 عبر Main):
//  • تسجيل من موظف (تسويق/وكيل/أدمن...): acquired_by + acquired_source إجباري — بنرفض التسجيل.
//    فيه بني آدم بيسأل، فمفيش سبب لسجل من غير مستقطب.
//  • تسجيل ذاتي من التطبيق/الموقع: مايترفضش أبدًا. لو فيه كود حملة/لينك بياخده،
//    ولو مفيش: «غير معروف» + source_unknown=1. مفيش «مباشر» أعمى.
// بيرجّع نص الخطأ، أو null لو تمام.
function resolve({ out, u }) {
  let staff = false;
  try { const M = require('./meta'); staff = !!(u && u.role && Object.keys(M.ROLES).includes(u.role)); } catch (e) { staff = false; }
  const by = String(out.acquired_by || '').trim();
  const src = String(out.acquired_source || '').trim();
  if (staff) {
    if (!by) return 'مين جاب السجل (المستقطب) مطلوب: التسجيل من موظف مايتمش من غير اسم اللي جابه.';
    if (!src) return 'مصدر التسجيل مطلوب: اختار مصدر من القائمة.';
    out.source_unknown = 0;
  } else {
    if (!src) { out.acquired_source = UNKNOWN; out.source_unknown = 1; }
    else out.source_unknown = (src === UNKNOWN) ? 1 : 0;
  }
  if (!String(out.acquired_at || '').trim()) {
    // 2026-12-17 (قرار main): كان بينادي ./k وهو مش موجود، فبيسقط على تاريخ UTC — والقاهرة UTC+2 فبين ١٠ م و١٢ م التاريخ بيبقى يوم غلط
    try { out.acquired_at = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (e) { out.acquired_at = new Date().toISOString().slice(0, 10); }
  }
  if (u && u.username) out.acquired_by_user = u.username;
  return null;
}

// تسجيل ذاتي اتوافق عليه: المصدر بييجي من الطلب نفسه — كود وكيل = «ترشيح»،
// مصدر حملة (utm) = «كود حملة»، وإلا «غير معروف». مبنخترعش مستقطب.
function fromSignup(s) {
  let utm = {}; try { utm = JSON.parse(s.utm || '{}') || {}; } catch (e) { utm = {}; }
  let src = UNKNOWN, unknown = 1;
  if (String(s.agent || '').trim()) { src = 'ترشيح'; unknown = 0; }
  else if (String(utm.source || '').trim()) { src = 'كود حملة'; unknown = 0; }
  return {
    acquired_source: src,
    source_unknown: unknown,
    acquired_at: String(s.created_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    acquired_by_user: '',
  };
}

// backfill لمرة واحدة: الصفوف القديمة اللي مصدرها فاضي بتبقى «غير معروف» — مش «مباشر».
// مبنخترعش مستقطب ومبنسمّيش حد مباشر من غير دليل.
function backfillUnknown() {
  try {
    const st = D.getSettings();
    if (st && st.acq_unknown_backfill_20261216) return 0;
    let n = 0;
    for (const t of TABLES) {
      try {
        const r = D.db.prepare('UPDATE "' + t + '" SET acquired_source=?, source_unknown=1 WHERE acquired_source IS NULL OR TRIM(acquired_source)=?').run(UNKNOWN, '');
        n += Number(r.changes || 0);
      } catch (e) { /* الجدول مش موجود */ }
    }
    try { D.setSetting('acq_unknown_backfill_20261216', D.now()); } catch (e) {}
    return n;
  } catch (e) { return 0; }
}

module.exports = { TABLES, SOURCES, COLS, UNKNOWN, route, route2, normName, resolve, fromSignup, backfillUnknown };
try { backfillUnknown(); } catch (e) {}
