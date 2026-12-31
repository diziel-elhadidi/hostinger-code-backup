'use strict';
// ============================================================================
// marketplace.js — UJ-NEW-26 (ذاكرة ديزل — صف 1790)
//   بوابة بيع/سوق منتجات (قطع غيار · زيت · كاوتش · سولار · كروت · خدمة).
//
//   **طبقة فوق الموجود — مش نسخة تانية:**
//     · العرض من `vendor_catalog` (vendorcatalog.js): البند المعتمد بسعره ومخزونه وتصنيفه.
//     · الشراء بيعمل صف في `vendor_purchase_requests` عن طريق `vendorpurchase.create` —
//       نفس مسار المزود وقراره (مطلوب → مقبول/مرفوض → متمم)، فمفيش طلب شراء تاني.
//   الصلاحية من `account_role_links` (vendorroles.js): `merchant` يعرض، `buyer` يشتري — مقفولة افتراضيًا.
//
//   GET  /api/market/listings?kind=&party=&q=   المعروض للبيع (المعتمد بس، ومخزون > 0)
//   GET  /api/market/kinds                      التصنيفات الستة (مصدر واحد: vendorcatalog.CATEGORIES)
//   POST /api/market/order                      { party, item, truck, qty?, note? } → طلب شراء
//   GET  /api/market/orders?status=             طلبات المشتري هو (requested_by من الجلسة)
// ============================================================================
const D = require('./db');
const VR = require('./vendorroles');
const VC = require('./vendorcatalog');
const VP = require('./vendorpurchase');

const STAFF = ['admin', 'executive', 'data', 'operations', 'accountant'];
const OK = 'معتمد';

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);

function can(user, perm) {
  if (!user) return false;
  if (STAFF.includes(user.role)) return true;
  if (user.role === perm) return true;                        // دور مباشر على الحساب (buyer/merchant)
  try { return VR.allows(Number(user.id), perm); } catch (e) { return false; }
}

// المعروض: كتالوج المزود المعتمد بس — البند اللي لسه بانتظار التدقيق أو مرفوض مايظهرش
function listings(q) {
  const kind = clip(q && q.kind, 40), party = clip(q && q.party, 40), text = clip(q && q.q, 80);
  const where = ['status=?'], args = [OK];
  if (kind) { where.push('category=?'); args.push(kind); }
  if (party) { where.push('party=?'); args.push(party); }
  if (text) { where.push('item LIKE ?'); args.push('%' + text + '%'); }
  let rows = [];
  try { rows = D.db.prepare('SELECT party,item,category,price,stock,unit,status,updated_at FROM vendor_catalog WHERE ' + where.join(' AND ') + ' ORDER BY category, item').all(...args); } catch (e) { rows = []; }
  return rows
    .filter((r) => r.stock == null || Number(r.stock) > 0)
    .map((r) => {
      let vendor = '';
      try { vendor = (D.db.prepare('SELECT name FROM parties WHERE code=?').get(r.party) || {}).name || ''; } catch (e) { }
      return { party: r.party, vendor, item: r.item, kind: r.category || '', price: Number(r.price) || 0, stock: r.stock == null ? null : Number(r.stock), unit: r.unit || '', updated_at: r.updated_at || null };
    });
}

// الشراء: بيتحول لطلب شراء على نفس مسار المزود — مفيش مسار تاني
function order(body, u) {
  if (!can(u, 'market')) throw forbid('الشراء من السوق لدور المشتري');
  const party = clip(body && body.party, 40), item = clip(body && body.item, 120);
  if (!party || !item) throw err('party و item مطلوبين');
  const row = D.db.prepare('SELECT * FROM vendor_catalog WHERE party=? AND item=?').get(party, item);
  if (!row) throw nf('البند مش في كتالوج المزود: ' + item);
  if (row.status !== OK) throw err('البند لسه مش معتمد للبيع: ' + row.status);
  if (row.stock != null && Number(row.stock) <= 0) throw err('البند خلص من المخزون: ' + item);
  // الطلب بيتكتب على طرف المزود (زي مسار المزود بالظبط)، والمشتري بيتسجل في requested_by.
  // من غير كده partyOf(u) بيفرض طرف المشتري على الطلب — وده يخالف إن الطلب على المزود.
  const asVendor = Object.assign({}, u, { party, role: 'portal' });
  const req = VP.create({ party, item, kind: row.category || VC.CATEGORIES[0], truck: body && body.truck, qty: body && body.qty, note: body && body.note }, asVendor);
  return Object.assign({}, req, { listing: { price: Number(row.price) || 0, unit: row.unit || '' } });
}

// طلبات المشتري هو — requested_by هو اللي بيتسجل في vendorpurchase
function myOrders(u, q) {
  if (!u) throw forbid('محتاج تسجيل دخول');
  const status = clip(q && q.status, 40);
  const who = String(u.username || '');
  let rows = [];
  try {
    rows = status
      ? D.db.prepare('SELECT * FROM vendor_purchase_requests WHERE requested_by=? AND status=? ORDER BY id DESC').all(who, status)
      : D.db.prepare('SELECT * FROM vendor_purchase_requests WHERE requested_by=? ORDER BY id DESC').all(who);
  } catch (e) { rows = []; }
  return rows;
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'market') return false;
  const q = (() => { try { return Object.fromEntries(new URL(String(ctx.req && ctx.req.url || ''), 'http://x').searchParams); } catch (e) { return {}; } })();
  if (method === 'GET' && !p[1]) { send(ctx.res, 200, { ok: true, listings: listings(q), kinds: VC.CATEGORIES }); return true; }
  if (method === 'GET' && p[1] === 'listings') { send(ctx.res, 200, { ok: true, listings: listings(q) }); return true; }
  if (method === 'GET' && p[1] === 'kinds') { send(ctx.res, 200, { ok: true, kinds: VC.CATEGORIES }); return true; }
  if (method === 'GET' && p[1] === 'orders') { send(ctx.res, 200, { ok: true, orders: myOrders(u, q) }); return true; }
  if (method === 'POST' && p[1] === 'order') { send(ctx.res, 200, order(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, listings, order, myOrders, can, STAFF };
