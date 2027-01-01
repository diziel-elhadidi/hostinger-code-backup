'use strict';
// ============================================================================
// vendorcatalog.js — P40 · VENDOR-CATALOG-SELF-UPDATE
//   المزود بيحدّث سعره ومخزونه بنفسه، وتغيير السعر بيعدّي على تدقيق الموظف قبل ما يسري،
//   والمكتب بيوصله إشعار بكل تغيير سعر، وتقرير بكل التغييرات.
//
//   GET  /api/vendor-admin/catalog?party=        كتالوج مزود (الموظف: أي مزود · المزود: كتالوجه)
//   GET  /api/vendor-admin/catalog/pending       تغييرات السعر المستنية تدقيق الموظف
//   POST /api/vendor-admin/catalog               { item, price, stock, unit } — المزود يضيف/يحدّث بنده
//   POST /api/vendor-admin/catalog/approve       { party, item, ok, note? } — تدقيق الموظف
//   GET  /api/vendor-admin/catalog/changes       تقرير تغييرات الأسعار
//
// VENDOR-CATALOG-SELF-UPDATE-PERM: المزود يعدّل **بنده هو بس**؛ التدقيق/الموافقة للموظف (data/operations/admin/executive).
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'data', 'operations'];
const PENDING = 'بانتظار التدقيق', OK = 'معتمد', REJECTED = 'مرفوض';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

// UJ-VENDOR-15/16/17 + UJ-NEW-26 (P40): تصنيف بند المزود — مصدر واحد للأنواع الستة.
// طلب الشراء (vendorpurchase.js) بياخد نفس القايمة من هنا، فمفيش تصنيفين.
const CATEGORIES = ['قطع غيار', 'زيت', 'كاوتش', 'سولار', 'كروت', 'خدمة'];

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  price REAL,
  new_price REAL,
  stock REAL,
  unit TEXT,
  status TEXT NOT NULL DEFAULT '${OK}',
  updated_by TEXT,
  updated_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  note TEXT,
  created_at TEXT,
  UNIQUE(party, item)
)`);
try { if (!D.db.prepare('PRAGMA table_info(vendor_catalog)').all().some((c) => c.name === 'category')) D.db.exec('ALTER TABLE vendor_catalog ADD COLUMN category TEXT'); } catch (e) { }
D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_catalog_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  old_price REAL,
  new_price REAL,
  status TEXT,
  by_user TEXT,
  decided_by TEXT,
  at TEXT
)`);

function vendorRow(code) { return D.db.prepare("SELECT code,name FROM parties WHERE code=? AND type=?").get(clip(code, 40), 'مورد') || null; }
function rowOf(party, item) { return D.db.prepare('SELECT * FROM vendor_catalog WHERE party=? AND item=?').get(clip(party, 40), clip(item, 120)) || null; }
function catalogOf(party, category) {
  const c = clip(category, 40);
  if (c) return D.db.prepare('SELECT * FROM vendor_catalog WHERE party=? AND category=? ORDER BY item').all(clip(party, 40), c);
  return D.db.prepare('SELECT * FROM vendor_catalog WHERE party=? ORDER BY item').all(clip(party, 40));
}
function pendingList() { return D.db.prepare('SELECT * FROM vendor_catalog WHERE status=? ORDER BY updated_at DESC').all(PENDING); }

function notifyStaff(party, item, oldPrice, newPrice) {
  try {
    const NT = require('./notify'); const M = require('./meta');
    const ids = NT.staff(STAFF) || [];
    if (ids.length) NT.safe(() => NT.notify(ids, { title: 'تغيير سعر من مزود', body: (vendorRow(party) || {}).name + ' • ' + item + ': ' + oldPrice + ' ← ' + newPrice, tag: 'vendor-price-' + party + '-' + item, type: 'billing', url: '/staff/#/vendor-catalog' }));
    return ids.length;
  } catch (e) { return 0; }
}

// المزود بيحدّث بنده: أول إضافة معتمدة، وتغيير السعر بيروح للتدقيق
function upsert(body, u) {
  const party = clip(body && body.party, 40) || clip(u && u.party, 40);
  if (!party) throw err('كود المزود مطلوب');
  if (u.role === 'portal' && String(u.party || '') !== String(party)) throw forbid('المزود يعدّل بند كتالوجه هو بس');
  if (!vendorRow(party)) throw nf('مزود غير موجود: ' + party);
  const item = clip(body && body.item, 120);
  if (item.length < 2) throw err('اسم البند مطلوب');
  const price = num(body && body.price);
  if (!(price > 0)) throw err('السعر يجب أن يكون رقم أكبر من صفر');
  const stock = body && body.stock != null && body.stock !== '' ? num(body.stock) : null;
  if (stock != null && !(stock >= 0)) throw err('المخزون رقم صفر أو أكبر');
  const unit = clip(body && body.unit, 20) || null;
  const category = clip(body && body.category, 40) || (rowOf(party, item) || {}).category || null;
  if (category && !CATEGORIES.includes(category)) throw err('تصنيف البند لازم يكون: ' + CATEGORIES.join(' · '));
  const now = D.now(); const cur = rowOf(party, item);
  const isVendor = u.role === 'portal';
  if (!cur) {
    D.db.prepare('INSERT INTO vendor_catalog(party,item,price,new_price,stock,unit,status,updated_by,updated_at,created_at,category) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
      .run(party, item, price, null, stock, unit, isVendor ? PENDING : OK, u.username || null, now, now, category);
    D.db.prepare('INSERT INTO vendor_catalog_changes(party,item,old_price,new_price,status,by_user,at) VALUES(?,?,?,?,?,?,?)').run(party, item, null, price, isVendor ? PENDING : OK, u.username || null, now);
    if (isVendor) notifyStaff(party, item, '—', price);
    return { ok: true, created: true, item: rowOf(party, item) };
  }
  // السعر نفسه: تحديث مباشر للمخزون فقط. السعر الجديد بيروح للتدقيق
  if (price === Number(cur.price)) {
    D.db.prepare('UPDATE vendor_catalog SET stock=?, unit=?, category=?, updated_by=?, updated_at=? WHERE id=?').run(stock, unit || cur.unit, category, u.username || null, now, cur.id);
    return { ok: true, stock_only: true, item: rowOf(party, item) };
  }
  D.db.prepare('UPDATE vendor_catalog SET new_price=?, stock=?, unit=?, category=?, status=?, updated_by=?, updated_at=? WHERE id=?')
    .run(price, stock, unit || cur.unit, category, isVendor ? PENDING : OK, u.username || null, now, cur.id);
  if (!isVendor) D.db.prepare('UPDATE vendor_catalog SET price=?, new_price=NULL WHERE id=?').run(price, cur.id);
  D.db.prepare('INSERT INTO vendor_catalog_changes(party,item,old_price,new_price,status,by_user,at) VALUES(?,?,?,?,?,?,?)').run(party, item, cur.price, price, isVendor ? PENDING : OK, u.username || null, now);
  if (isVendor) notifyStaff(party, item, cur.price, price);
  return { ok: true, price_pending: isVendor, item: rowOf(party, item) };
}

function decide(body, u) {
  if (!STAFF.includes(u.role)) throw forbid('تدقيق تغييرات أسعار المزودين للموظف');
  const party = clip(body && body.party, 40), item = clip(body && body.item, 120);
  const row = rowOf(party, item); if (!row) throw nf('بند غير موجود في الكتالوج');
  if (row.status !== PENDING) throw err('البند مش بانتظار تدقيق');
  const now = D.now(); const okv = body && body.ok === true;
  const newp = row.new_price != null ? row.new_price : row.price;   // بند جديد: السعر نفسه هو المعتمد
  if (okv) D.db.prepare('UPDATE vendor_catalog SET price=?, new_price=NULL, status=?, approved_by=?, approved_at=?, note=?, updated_at=? WHERE id=?').run(newp, OK, u.username || null, now, clip(body && body.note, 200) || null, now, row.id);
  else D.db.prepare('UPDATE vendor_catalog SET status=?, new_price=NULL, approved_by=?, approved_at=?, note=?, updated_at=? WHERE id=?').run(REJECTED, u.username || null, now, clip(body && body.note, 300) || null, now, row.id);
  D.db.prepare('INSERT INTO vendor_catalog_changes(party,item,old_price,new_price,status,by_user,decided_by,at) VALUES(?,?,?,?,?,?,?,?)').run(party, item, row.price, newp, okv ? OK : REJECTED, row.updated_by, u.username || null, now);
  try { D.audit(u.username || 'system', okv ? 'vendor_price_approve' : 'vendor_price_reject', 'parties', party, { item, price: row.new_price }); } catch (e) { }
  return { ok: true, item: rowOf(party, item) };
}

function changes() {
  const rows = D.db.prepare('SELECT * FROM vendor_catalog_changes ORDER BY id DESC').all();
  return { rows, totals: { changes: rows.length, pending: rows.filter((x) => x.status === PENDING).length, approved: rows.filter((x) => x.status === OK).length, rejected: rows.filter((x) => x.status === REJECTED).length } };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'catalog') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const staff = STAFF.includes(u.role);
  if (method === 'GET' && p[2] === 'pending') { if (!staff) throw forbid('تدقيق الأسعار للموظف'); send(ctx.res, 200, { rows: pendingList() }); return true; }
  if (method === 'GET' && p[2] === 'changes') { if (!staff) throw forbid('تقرير تغييرات الأسعار للموظف'); send(ctx.res, 200, changes()); return true; }
  if (method === 'GET' && !p[2]) {
    const q = ctx.url && ctx.url.searchParams; const party = q && q.get('party') || (u.role === 'portal' ? u.party : null);
    if (!party) throw err('party مطلوب');
    if (!staff && String(u.party || '') !== String(party)) throw forbid('كتالوج مزود تاني للموظف بس');
    const cat = q && q.get('category');
    if (cat && !CATEGORIES.includes(String(cat))) throw err('تصنيف غير معروف: ' + cat);
    send(ctx.res, 200, { party, category: cat || null, rows: catalogOf(party, cat) }); return true;
  }
  if (method === 'POST' && !p[2]) { send(ctx.res, 200, upsert(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'approve') { send(ctx.res, 200, decide(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, upsert, decide, catalogOf, pendingList, changes, rowOf, STAFF, PENDING, OK, REJECTED, CATEGORIES };
