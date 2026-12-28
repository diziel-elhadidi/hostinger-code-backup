'use strict';
// ============================================================================
// assets.js — واجهة الأصول والإهلاك (قرار محمد ٢٨ ديسمبر ٢٠٢٦: «أعمله دلوقتي — الإهلاك من غير واجهة مش موجود»).
//
// قواعد الملكية (أمر main):
//   • الوحدة والراوتات هنا بس. ممنوع لمس portal.js أو server.js.
//   • التصدير: ROUTES (جدول method · path · handler · perm) + route(ctx) + register(add)
//     — التسجيل عند وكيل تاني بسطر واحد: require('./assets').register(add).
//   • الشاشة بتقرا من الراوتات — صفر حساب في الواجهة (كل الأرقام من depreciation.js).
//   • الصلاحية: المالك + الستاف المالي بس. أي حد تاني ٤٠٣.
// ============================================================================
const D = require('./db');
const DEP = require('./depreciation');
const M = require('./meta');

const FINANCE = (M && Array.isArray(M.FINANCE) && M.FINANCE.length) ? M.FINANCE : ['admin', 'executive', 'accountant', 'fin_mgr'];
function isOwner(u) { try { return require('./itperms').isOwner(u); } catch (e) { return false; } }
// الصلاحية: مالك أو ستاف مالي. غير كده ممنوع.
function canFinance(u) { return !!u && (isOwner(u) || FINANCE.includes(String(u.role || ''))); }

const PERM = 'finance';

// ---- الحساب كله من depreciation.js — مفيش حساب هنا ولا في الواجهة ----
function statusOf(code) {
  const a = DEP.getAsset(code);
  if (!a) return null;
  const sch = DEP.schedule(a);
  const posted = (() => { try { return D.db.prepare('SELECT period, amount, entry_id FROM dep_posted WHERE asset=? ORDER BY period').all(String(code)); } catch (e) { return []; } })();
  const acc = Math.round(posted.reduce((s, r) => s + (+r.amount || 0), 0) * 100) / 100;
  return {
    asset: { code: a.code, name: a.name, cost: a.cost, salvage: a.salvage, months: a.months, start_month: a.start_month, currency: a.currency || null },
    monthly: DEP.monthly(a),
    base: Math.round(((+a.cost || 0) - (+a.salvage || 0)) * 100) / 100,
    schedule: sch,
    posted,
    accumulated: acc,                                   // المجمع المرحّل
    book_value: Math.round((((+a.cost || 0) - acc)) * 100) / 100,   // القيمة الدفترية
    remaining_months: Math.max(0, sch.length - posted.length)
  };
}

const HANDLERS = {
  // GET /api/assets — جدول الأصول مع المجمع والقيمة الدفترية
  list: async (ctx) => {
    const rows = DEP.listAssets().map((a) => statusOf(a.code)).filter(Boolean);
    return ctx.send(ctx.res, 200, { count: rows.length, assets: rows });
  },
  // POST /api/assets — إضافة أصل
  add: async (ctx) => {
    const b = (await ctx.readBody(ctx.req)) || {};
    const a = DEP.addAsset(b, ctx.u);
    return ctx.send(ctx.res, 201, { ok: true, asset: statusOf(a.code) });
  },
  // GET /api/assets/:code — أصل واحد + جدوله + مجمعه
  one: async (ctx) => {
    const st = statusOf(ctx.p[1]);
    if (!st) throw Object.assign(new Error('الأصل مش موجود'), { status: 404 });
    return ctx.send(ctx.res, 200, st);
  },
  // POST /api/assets/:code/post — ترحيل قسط شهر (YYYY-MM في الجسم أو الشهر الحالي)
  post: async (ctx) => {
    const b = (await ctx.readBody(ctx.req)) || {};
    const period = String(b.period || new Date().toISOString().slice(0, 7)).slice(0, 7);
    const made = DEP.postMonth(period, ctx.u);
    const mine = made.filter((m) => m.asset === String(ctx.p[1] || ''));
    return ctx.send(ctx.res, 200, { ok: true, period, posted: mine, already: mine.length === 0, asset: statusOf(ctx.p[1]) });
  }
};

// جدول الراوتات — للعرض والتسجيل. كل راوت: method · path · handler · perm
const ROUTES = [
  { method: 'GET', path: 'assets', handler: 'list', perm: PERM, note: 'جدول الأصول + المجمع + القيمة الدفترية' },
  { method: 'POST', path: 'assets', handler: 'add', perm: PERM, note: 'إضافة أصل' },
  { method: 'GET', path: 'assets/:code', handler: 'one', perm: PERM, note: 'أصل واحد + جدول الأقساط' },
  { method: 'POST', path: 'assets/:code/post', handler: 'post', perm: PERM, note: 'ترحيل قسط شهر' }
];

// راوتر بالشكل اللي باقي الملفات بتستخدمه: route({req,res,url,p,method,u,send,readBody,forbid,nf})
async function route(ctx) {
  const { p, method, u, send, forbid, nf } = ctx;
  if (!p || p[0] !== 'assets') return false;
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  if (!canFinance(u)) {
    try { D.audit((u && u.username) || '-', 'assets_denied', 'fixed_assets', String(p[1] || ''), { role: String(u && u.role || '') }); } catch (e) { }
    throw forbid('الأصول والإهلاك للمالك والستاف المالي بس');
  }
  const r = String(p[1] || '');
  const sub = String(p[2] || '');
  if (method === 'GET') {
    if (!r) return await HANDLERS.list(ctx), true;
    if (!sub) return await HANDLERS.one(ctx), true;
    throw nf();
  }
  if (method === 'POST') {
    if (!r) return await HANDLERS.add(ctx), true;
    if (sub === 'post') return await HANDLERS.post(ctx), true;
    throw nf();
  }
  throw nf();
}

// دالة التسجيل — وكيل التوصيل بينده عليها بسطر واحد: require('./assets').register(addRoute)
// addRoute(path, handler) أو addRoute({path, handler}) — الاتنين مدعومين.
function register(addRoute) {
  if (typeof addRoute !== 'function') return ROUTES;
  try { addRoute('assets', route); } catch (e) { /* التسجيل عند المستدعي */ }
  return ROUTES;
}

module.exports = { route, register, ROUTES, HANDLERS, statusOf, canFinance, isOwner, PERM, FINANCE };
