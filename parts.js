'use strict';
// parts.js — قطع الغيار والمخزون (بنود UJ-PT-01 · UJ-PT-02 · UJ-PT-03)
//   ١) مخزون قطع الغيار: صنف بكود واسم ورصيد محسوب من الحركات (مفيش رصيد مكتوب بإيد).
//   ٢) حركة صرف قطعة: صرف مربوط بعربية/نقلة، بيتسجل باسم اللي صرف ووقته، وبيقلل الرصيد.
//   ٣) حد إعادة الطلب: لكل صنف حد أدنى وكمية إعادة — الاتنين من بيانات الصنف اللي بيدخلها المخزن،
//      مش أرقام مكتوبة في الكود. الصنف اللي رصيده وصل الحد بيظهر في قايمة الطلب ويتبعت تنبيه للمسؤولين.
// مفيش أي إجراء مالي تلقائي: تكلفة القطعة بتتسجل على الحركة للتقارير، ومفيش قيد ولا صرف فلوس من هنا.
const D = require('./db');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const txt = (v, n) => { const s = String(v == null ? '' : v).trim(); return s ? s.slice(0, n || 120) : null; };

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS part_items(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL, name_en TEXT,
    category TEXT, unit TEXT,
    min_qty REAL, reorder_qty REAL,
    location TEXT, supplier TEXT, last_cost REAL,
    active INTEGER NOT NULL DEFAULT 1,
    note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS part_moves(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item TEXT NOT NULL,
    kind TEXT NOT NULL,              -- in | out | adjust
    qty REAL NOT NULL,
    unit_cost REAL,
    truck TEXT, operation TEXT, offer TEXT,
    party TEXT, note TEXT, ref TEXT,
    at TEXT NOT NULL, by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS part_moves_item ON part_moves(item, at)');
  D.db.exec('CREATE INDEX IF NOT EXISTS part_moves_op ON part_moves(operation)');
  return true;
}

// ---------- الرصيد: من الحركات فقط ----------
function stockOf(code) {
  ensure();
  try {
    const r = D.db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='in' THEN qty WHEN kind='out' THEN -qty WHEN kind='adjust' THEN qty ELSE 0 END),0) s,
      COALESCE(SUM(CASE WHEN kind='out' THEN qty ELSE 0 END),0) out, COALESCE(SUM(CASE WHEN kind='in' THEN qty ELSE 0 END),0) inn
      FROM part_moves WHERE item=?`).get(String(code));
    return { qty: r2(num(r && r.s)), in: r2(num(r && r.inn)), out: r2(num(r && r.out)) };
  } catch (e) { return { qty: 0, in: 0, out: 0 }; }
}
function itemOf(code) { ensure(); try { return D.db.prepare('SELECT * FROM part_items WHERE code=?').get(String(code)) || null; } catch (e) { return null; } }
function items(opts) {
  ensure();
  const o = opts || {};
  let rows = [];
  try { rows = D.db.prepare(`SELECT * FROM part_items${o.include_off === true ? '' : ' WHERE active=1'} ORDER BY code`).all(); } catch (e) { rows = []; }
  return rows.map((it) => {
    const st = stockOf(it.code);
    const min = it.min_qty != null ? +it.min_qty : null;
    return Object.assign({}, it, { stock: st.qty, moved_in: st.in, moved_out: st.out,
      below_min: min != null ? st.qty <= min : null,
      need_order: min != null && st.qty <= min && it.reorder_qty != null ? r2(Math.max(0, +it.reorder_qty - st.qty)) : null });
  });
}
// بند ٣: حد إعادة الطلب
function reorderList() {
  return items({}).filter((x) => x.below_min === true).map((x) => ({ code: x.code, name: x.name, name_en: x.name_en, unit: x.unit,
    stock: x.stock, min_qty: x.min_qty, reorder_qty: x.reorder_qty, need_order: x.need_order, supplier: x.supplier, location: x.location }));
}

// ---------- إضافة/تعديل صنف ----------
function saveItem(b, u) {
  ensure();
  const code = txt(b.code, 40); if (!code) { const e = new Error('كود الصنف مطلوب'); e.status = 400; throw e; }
  const name = txt(b.name, 160); if (!name) { const e = new Error('اسم الصنف مطلوب'); e.status = 400; throw e; }
  const min = b.min_qty === '' || b.min_qty == null ? null : +b.min_qty;
  const reorder = b.reorder_qty === '' || b.reorder_qty == null ? null : +b.reorder_qty;
  if (min != null && !(min >= 0)) { const e = new Error('حد إعادة الطلب لازم يكون صفر أو أكبر'); e.status = 400; throw e; }
  if (reorder != null && !(reorder >= 0)) { const e = new Error('كمية إعادة الطلب لازم تكون صفر أو أكبر'); e.status = 400; throw e; }
  const by = (u && u.username) || 'system', at = D.now();
  const ex = itemOf(code);
  const row = { name, name_en: txt(b.name_en, 160), category: txt(b.category, 60), unit: txt(b.unit, 20), min_qty: min, reorder_qty: reorder,
    location: txt(b.location, 80), supplier: txt(b.supplier, 40), note: txt(b.note, 300), active: b.active === false ? 0 : 1 };
  if (ex) {
    D.db.prepare('UPDATE part_items SET name=?,name_en=?,category=?,unit=?,min_qty=?,reorder_qty=?,location=?,supplier=?,note=?,active=?,updated_at=?,updated_by=? WHERE code=?')
      .run(row.name, row.name_en, row.category, row.unit, row.min_qty, row.reorder_qty, row.location, row.supplier, row.note, row.active, at, by, code);
    D.audit(by, 'part_item_update', 'part_items', code, { before: { min_qty: ex.min_qty, reorder_qty: ex.reorder_qty }, after: { min_qty: min, reorder_qty: reorder } });
    D.bump(); return { code, updated: true };
  }
  D.db.prepare('INSERT INTO part_items(code,name,name_en,category,unit,min_qty,reorder_qty,location,supplier,note,active,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, row.name, row.name_en, row.category, row.unit, row.min_qty, row.reorder_qty, row.location, row.supplier, row.note, row.active, at, by);
  D.audit(by, 'part_item_create', 'part_items', code, { name: row.name, min_qty: min });
  D.bump(); return { code, created: true };
}

// ---------- بند ٢: حركة صرف/توريد ----------
function move(b, u) {
  ensure();
  const code = txt(b.item || b.code, 40);
  const it = itemOf(code);
  if (!it) { const e = new Error('الصنف غير موجود — اعمل الصنف الأول'); e.status = 404; throw e; }
  const kind = ['in', 'out', 'adjust'].includes(String(b.kind)) ? String(b.kind) : 'out';
  const qty = +b.qty;
  if (!(qty > 0)) { const e = new Error('الكمية لازم تكون أكبر من صفر'); e.status = 400; throw e; }
  if (kind === 'out') {
    const st = stockOf(code);
    if (qty > st.qty + 1e-9) { const e = new Error('الرصيد المتاح من ' + it.name + ' هو ' + st.qty + ' ' + (it.unit || '') + ' — مش ممكن تصرف ' + qty); e.status = 400; throw e; }
  }
  const by = (u && u.username) || 'system', at = D.now();
  const r = D.db.prepare('INSERT INTO part_moves(item,kind,qty,unit_cost,truck,operation,offer,party,note,ref,at,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, kind, r2(qty), b.unit_cost != null && +b.unit_cost >= 0 ? r2(+b.unit_cost) : null,
      txt(b.truck, 40), txt(b.operation, 40), txt(b.offer, 40), txt(b.party, 40), txt(b.note, 300), txt(b.ref, 60), at, by);
  if (kind === 'in' && b.unit_cost != null && +b.unit_cost >= 0) D.db.prepare('UPDATE part_items SET last_cost=? WHERE code=?').run(r2(+b.unit_cost), code);
  D.audit(by, 'part_move_' + kind, 'part_moves', String(r.lastInsertRowid), { item: code, qty: r2(qty), operation: txt(b.operation, 40), truck: txt(b.truck, 40) });
  D.bump();
  const after = stockOf(code);
  const min = it.min_qty != null ? +it.min_qty : null;
  const below = min != null && after.qty <= min;
  if (below) notifyReorder([code]);
  return { id: r.lastInsertRowid, item: code, kind, qty: r2(qty), stock: after.qty, below_min: below, min_qty: min };
}
function movesOf(code, limit) {
  ensure();
  try { return code ? D.db.prepare('SELECT * FROM part_moves WHERE item=? ORDER BY id DESC LIMIT ?').all(String(code), +limit > 0 ? +limit : 200)
    : D.db.prepare('SELECT * FROM part_moves ORDER BY id DESC LIMIT ?').all(+limit > 0 ? +limit : 200); } catch (e) { return []; }
}

// ---------- تنبيه المخزن (بند ٣): مرة واحدة لكل صنف في اليوم بنفس الرصيد المنخفض ----------
function notifyReorder(codes) {
  const list = (codes && codes.length ? codes : reorderList().map((x) => x.code));
  if (!list.length) return 0;
  try {
    const NT = require('./notify');
    const rows = reorderList().filter((x) => !codes || !codes.length || codes.includes(x.code));
    if (!rows.length) return 0;
    const ids = NT.staff(['operations', 'admin']);
    if (!ids.length) return 0;
    const body = rows.slice(0, 8).map((x) => x.name + ' (' + x.stock + (x.unit ? ' ' + x.unit : '') + ' ≤ ' + x.min_qty + ')').join(' · ');
    return NT.notify(ids, { title: 'قطع غيار وصلت حد إعادة الطلب', body, url: '/staff/#/parts', tag: 'parts-reorder', kind: 'parts', type: 'parts', ref_type: 'parts', ref_code: rows[0].code }) || 0;
  } catch (e) { return 0; }
}

// ---------- الصلاحيات ----------
const OWNERISH = (u) => { try { return require('./itperms').isOwner(u) === true; } catch (e) { return false; } };
const canWrite = (u) => !!u && (OWNERISH(u) || ['admin', 'executive', 'operations'].includes(String(u.role)));
const canRead = (u) => !!u && (canWrite(u) || ['accountant', 'fin_mgr', 'data', 'followup', 'reports'].includes(String(u.role)));

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'parts') return false;
  if (!canRead(u)) throw forbid('المخزون للمخزن والعمليات والإدارة والمالية');
  const W = () => { if (!canWrite(u)) throw forbid('تعديل المخزون للمخزن/العمليات والإدارة'); };
  const sub = p[1] || '';
  if (method === 'GET') {
    if (sub === 'items' || !sub) return send(res, 200, { rows: items({ include_off: url.searchParams.get('all') === '1' }), can_write: canWrite(u) }), true;
    if (sub === 'moves') return send(res, 200, { rows: movesOf(url.searchParams.get('item'), url.searchParams.get('limit')) }), true;
    if (sub === 'reorder') return send(res, 200, { rows: reorderList() }), true;
    if (sub === 'item') { const it = itemOf(url.searchParams.get('code')); if (!it) throw nf('الصنف غير موجود'); return send(res, 200, { item: it, stock: stockOf(it.code), moves: movesOf(it.code, 50) }), true; }
    throw nf();
  }
  if (method !== 'POST') throw nf();
  W();
  const b = (await readBody(req)) || {};
  if (sub === 'items') return send(res, 200, saveItem(b, u)), true;
  if (sub === 'move' || sub === 'issue' || sub === 'receive') {
    if (sub === 'issue') b.kind = 'out'; if (sub === 'receive') b.kind = 'in';
    return send(res, 200, move(b, u)), true;
  }
  if (sub === 'notify-reorder') return send(res, 200, { sent: notifyReorder() }), true;
  throw nf();
}

ensure();
module.exports = { ensure, stockOf, itemOf, items, reorderList, saveItem, move, movesOf, notifyReorder, canWrite, canRead, route };
