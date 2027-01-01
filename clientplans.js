'use strict';
// ============================================================================
// clientplans.js — باقات اشتراك للعميل (بند: باقات اشتراك للعميل)
//   الباقة: اسم عربي وإنجليزي، سعر، دورة، أولوية، وتقارير مشمولة.
//   الاشتراك بيربط عميل بباقة لمدة. الأثر:
//     • الأولوية: العميل المشترك بأعلى باقة بيتقدم في الترتيب (priorityOf / sortByPriority).
//     • التقارير: reportsFor بترجّع التقارير المشمولة في باقات العميل السارية.
//   مفيش سعر ولا باقة افتراضية في الكود: الباقات بتتعمل من شاشة الإدارة بقيمها.
//   ومفيش اشتراك من غير باقة موجودة وتواريخ سليمة.
//
//   GET  /api/client-plans/packages                 الباقات
//   POST /api/client-plans/packages {code,name_ar,name_en,price,currency,cycle,priority_rank,reports,active}
//   GET  /api/client-plans?client=&date=            اشتراكات العميل + أولويته + تقاريره
//   POST /api/client-plans/subscribe {client,package,from_date,to_date}
//   POST /api/client-plans/cancel {id}
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit, getSettings: d.getSettings };
  try { ensure(); } catch (e) { console.error('clientplans.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS plan_packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name_ar TEXT NOT NULL, name_en TEXT NOT NULL,
    price REAL, currency TEXT, cycle TEXT, priority_rank INTEGER, reports TEXT, active INTEGER NOT NULL DEFAULT 1,
    note TEXT, created_at TEXT, updated_at TEXT)`);
  x.db.exec(`CREATE TABLE IF NOT EXISTS client_plan_subs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, client TEXT NOT NULL, package TEXT NOT NULL,
    from_date TEXT, to_date TEXT, state TEXT NOT NULL DEFAULT 'ساري', by TEXT, at TEXT)`);
  x.db.exec('CREATE INDEX IF NOT EXISTS ix_client_plan_subs ON client_plan_subs(client, state)');
}
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();
const day = (v) => { const s = v ? String(v).slice(0, 10) : ''; return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; };
const today = () => new Date().toISOString().slice(0, 10);

function packages(onlyActive) {
  const x = DB(); ensure();
  try { return x.db.prepare('SELECT * FROM plan_packages' + (onlyActive ? ' WHERE active=1' : '') + ' ORDER BY priority_rank IS NULL, priority_rank, id').all().map(p => Object.assign({}, p, { reports: parseReports(p.reports) })); } catch (e) { return []; }
}
function parseReports(v) { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }

function savePackage(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const code = String(input.code || '').trim().toUpperCase();
  const ar = String(input.name_ar || '').trim(), en = String(input.name_en || '').trim();
  if (!code) { const e = new Error('كود الباقة مطلوب'); e.status = 400; throw e; }
  if (!ar || !en) { const e = new Error('اسم الباقة بالعربي والإنجليزي مطلوب (الاتنين)'); e.status = 400; throw e; }
  if (input.price == null || String(input.price).trim() === '') { const e = new Error('سعر الباقة مطلوب — مفيش سعر افتراضي في النظام'); e.status = 400; throw e; }
  const price = Number(input.price);
  if (!Number.isFinite(price) || price < 0) { const e = new Error('سعر الباقة يجب أن يكون رقم صفر أو أكثر'); e.status = 400; throw e; }
  const rank = input.priority_rank == null || String(input.priority_rank).trim() === '' ? null : Number(input.priority_rank);
  if (rank != null && (!Number.isFinite(rank) || rank < 1)) { const e = new Error('ترتيب الأولوية رقم صحيح من ١ (الأعلى)'); e.status = 400; throw e; }
  const reports = Array.isArray(input.reports) ? input.reports.map(String).filter(Boolean) : parseReports(input.reports);
  const at = nowIso(x);
  const row = x.db.prepare('SELECT id FROM plan_packages WHERE code=?').get(code);
  if (row) {
    x.db.prepare('UPDATE plan_packages SET name_ar=?,name_en=?,price=?,currency=?,cycle=?,priority_rank=?,reports=?,active=?,note=?,updated_at=? WHERE id=?')
      .run(ar, en, price, input.currency || 'EGP', input.cycle || null, rank, JSON.stringify(reports), input.active === false || input.active === 0 ? 0 : 1, input.note || null, at, row.id);
  } else {
    x.db.prepare('INSERT INTO plan_packages(code,name_ar,name_en,price,currency,cycle,priority_rank,reports,active,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(code, ar, en, price, input.currency || 'EGP', input.cycle || null, rank, JSON.stringify(reports), input.active === false || input.active === 0 ? 0 : 1, input.note || null, at, at);
  }
  try { x.audit((user && (user.username || user.name)) || 'system', 'plan_package_save', 'plan_packages', code, { price, rank, reports }); } catch (e) { }
  return { ok: true, code, created: !row };
}

function subscribe(input, user) {
  const x = DB(); ensure();
  input = input || {};
  const client = String(input.client || '').trim();
  const pkg = String(input.package || '').trim().toUpperCase();
  if (!client) { const e = new Error('العميل مطلوب'); e.status = 400; throw e; }
  const p = x.db.prepare('SELECT * FROM plan_packages WHERE code=?').get(pkg);
  if (!p) { const e = new Error('الباقة غير موجودة: ' + pkg); e.status = 400; throw e; }
  if (!p.active) { const e = new Error('الباقة موقوفة — مش ينفع اشتراك جديد'); e.status = 400; throw e; }
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  let party = null; try { party = x.db.prepare('SELECT code FROM parties WHERE code=?').get(client); } catch (e) { party = { code: client }; }
  if (!party) { const e = new Error('العميل غير موجود: ' + client); e.status = 400; throw e; }
  const from = day(input.from_date) || today();
  const to = input.to_date == null || String(input.to_date).trim() === '' ? null : day(input.to_date);
  if (input.to_date != null && String(input.to_date).trim() !== '' && !to) { const e = new Error('تاريخ النهاية مش مفهوم'); e.status = 400; throw e; }
  if (to && to < from) { const e = new Error('تاريخ النهاية قبل البداية'); e.status = 400; throw e; }
  const at = nowIso(x);
  const r = x.db.prepare("INSERT INTO client_plan_subs(client,package,from_date,to_date,state,by,at) VALUES(?,?,?,?,'ساري',?,?)")
    .run(client, pkg, from, to, String((user && (user.username || user.name)) || 'system'), at);
  try { x.audit((user && (user.username || user.name)) || 'system', 'client_plan_subscribe', 'client_plan_subs', client, { package: pkg, from, to }); } catch (e) { }
  return { ok: true, id: Number(r.lastInsertRowid), client, package: pkg, from_date: from, to_date: to };
}

function cancel(id, user) {
  const x = DB(); ensure();
  const r = x.db.prepare('SELECT * FROM client_plan_subs WHERE id=?').get(Number(id));
  if (!r) { const e = new Error('الاشتراك غير موجود'); e.status = 404; throw e; }
  x.db.prepare("UPDATE client_plan_subs SET state='ملغي' WHERE id=?").run(r.id);
  try { x.audit((user && (user.username || user.name)) || 'system', 'client_plan_cancel', 'client_plan_subs', r.client, { package: r.package }); } catch (e) { }
  return { ok: true, id: r.id, state: 'ملغي' };
}

// الاشتراكات السارية لعميل في تاريخ (من غير تاريخ = النهاردة)
function activeSubs(client, date) {
  const x = DB(); ensure();
  const d = day(date) || today();
  try {
    return x.db.prepare("SELECT s.*, p.name_ar, p.name_en, p.price, p.currency, p.cycle, p.priority_rank, p.reports FROM client_plan_subs s JOIN plan_packages p ON p.code=s.package WHERE s.client=? AND s.state='ساري' AND (s.from_date IS NULL OR s.from_date<=?) AND (s.to_date IS NULL OR s.to_date>=?) ORDER BY p.priority_rank IS NULL, p.priority_rank")
      .all(String(client), d, d).map(r => Object.assign({}, r, { reports: parseReports(r.reports) }));
  } catch (e) { return []; }
}
// الأولوية: أقل رقم = أعلى. عميل من غير باقة = null (آخر الترتيب)
function priorityOf(client, date) {
  const subs = activeSubs(client, date);
  const ranked = subs.filter(s => s.priority_rank != null);
  if (!ranked.length) return null;
  const best = ranked.reduce((a, b) => (Number(a.priority_rank) <= Number(b.priority_rank) ? a : b));
  return { rank: Number(best.priority_rank), package: best.package, name_ar: best.name_ar, name_en: best.name_en };
}
// ترتيب قايمة عملاء: الأعلى باقة الأول، واللي مش مشترك آخر الترتيب (الترتيب الأصلي بيتحفظ جوه كل مجموعة)
function sortByPriority(list, clientOf, date) {
  const keyed = (list || []).map((item, i) => ({ item, i, p: priorityOf(clientOf ? clientOf(item) : item, date) }));
  keyed.sort((a, b) => {
    const ra = a.p == null ? Infinity : a.p.rank, rb = b.p == null ? Infinity : b.p.rank;
    return ra === rb ? a.i - b.i : ra - rb;
  });
  return keyed.map(k => k.item);
}
function reportsFor(client, date) {
  const out = new Set();
  for (const s of activeSubs(client, date)) for (const r of (s.reports || [])) out.add(r);
  return [...out].sort();
}

function overview(client, date) {
  const d = day(date) || today();
  const subs = client ? activeSubs(client, d) : [];
  return { date: d, client: client || null, packages: packages(true), active: subs, priority: client ? priorityOf(client, d) : null, reports: client ? reportsFor(client, d) : [] };
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'client-plans') return false;
  const role = String((u && u.role) || '');
  const SEE = ['admin', 'reviewer', 'executive', 'sales', 'sales_mgr', 'fin_mgr', 'accountant', 'acc_mgr'];
  const ADMIN = ['admin', 'executive', 'fin_mgr'];
  if (!SEE.includes(role)) throw forbid('باقات العملاء للمبيعات والإدارة');
  const url = new URL(req.url, 'https://x');
  if (method === 'GET' && p[1] === 'packages') return send(res, 200, { count: packages(false).length, packages: packages(false) }), true;
  if (method === 'POST' && p[1] === 'packages') { if (!ADMIN.includes(role)) throw forbid('إنشاء الباقات للإدارة والمالية'); const b = await readBody(req); return send(res, 200, savePackage(b, u)), true; }
  if (method === 'POST' && p[1] === 'subscribe') { if (!ADMIN.includes(role)) throw forbid('الاشتراك للإدارة والمالية'); const b = await readBody(req); return send(res, 200, subscribe(b, u)), true; }
  if (method === 'POST' && p[1] === 'cancel') { if (!ADMIN.includes(role)) throw forbid('إلغاء الاشتراك للإدارة والمالية'); const b = await readBody(req); return send(res, 200, cancel(b && b.id, u)), true; }
  if (method === 'GET' && !p[1]) return send(res, 200, overview(url.searchParams.get('client') || '', url.searchParams.get('date') || '')), true;
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, packages, savePackage, subscribe, cancel, activeSubs, priorityOf, sortByPriority, reportsFor, overview };
