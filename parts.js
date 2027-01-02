'use strict';
// parts.js — قطع الغيار والمخزون بمخازن لكل مالك (UJ-PT-01 · UJ-PT-02 · UJ-PT-03)
//   قرار محمد ٢١ ديسمبر ٢٠٢٦: الملكية للمالك والتسجيل عندنا كسجل.
//   • كل مخزن له مالك: كود طرف، أو DIZIEL لمخازن ديزل. المالك يقدر يعمل أكتر من مخزن.
//   • مخزن ↔ عربيات متعدد-لمتعدد. مخزن بلا عربيات = مخزن عام لصاحب المخزن.
//   • الصنف يتبع مخزن (warehouse_id). نفس الكود في مخزنين = صنفين برصيدين منفصلين.
//   • الرصيد محسوب من الحركات فقط — مفيش رصيد مكتوب.
//   • التنبيه يروح لصاحب المخزن بس. موظفين ديزل: قراءة وسجل، مفيش تنبيه ومفيش تعديل على مخزون مالك.
const D = require('./db');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);
const txt = (v, n) => { const s = String(v == null ? '' : v).trim(); return s ? s.slice(0, n || 120) : null; };
const DIZIEL = 'DIZIEL';

function colsOf(t) { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name); } catch (e) { return []; } }

function ensureWarehouses() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS part_warehouses(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    owner TEXT NOT NULL,
    location TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    note TEXT,
    created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS part_wh_owner ON part_warehouses(owner, active)');
  D.db.exec(`CREATE TABLE IF NOT EXISTS part_warehouse_trucks(
    warehouse_id INTEGER NOT NULL,
    truck TEXT NOT NULL,
    created_at TEXT, created_by TEXT,
    PRIMARY KEY(warehouse_id, truck))`);
}

// الترحيل: نفس الجدول الجديد + نسخ + rename في transaction واحدة
function migrateItems() {
  return D.tx(() => {
    // schema-exempt: ميجريشن مقصود — جدول _new بيتعمل ويتنقل بالـRENAME جوه موديول الترقية، مش جزء من مخطط التثبيت الجديد
    D.db.exec(`CREATE TABLE part_items_new(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      warehouse_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL, name_en TEXT,
      category TEXT, unit TEXT,
      min_qty REAL, reorder_qty REAL,
      location TEXT, supplier TEXT, last_cost REAL,
      active INTEGER NOT NULL DEFAULT 1,
      note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT,
      UNIQUE(warehouse_id, code))`);
    const wh = defaultWarehouseId();
    const old = D.db.prepare('SELECT * FROM part_items').all();
    const ins = D.db.prepare('INSERT INTO part_items_new(id,warehouse_id,code,name,name_en,category,unit,min_qty,reorder_qty,location,supplier,last_cost,active,note,created_at,created_by,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const r of old) ins.run(r.id, wh, r.code, r.name, r.name_en || null, r.category || null, r.unit || null, r.min_qty == null ? null : r.min_qty, r.reorder_qty == null ? null : r.reorder_qty, r.location || null, r.supplier || null, r.last_cost == null ? null : r.last_cost, r.active == null ? 1 : r.active, r.note || null, r.created_at || null, r.created_by || null, r.updated_at || null, r.updated_by || null);
    D.db.exec('DROP TABLE part_items');
    D.db.exec('ALTER TABLE part_items_new RENAME TO part_items');
    return old.length;
  });
}

function defaultWarehouseId() {
  const r = D.db.prepare("SELECT id FROM part_warehouses WHERE code='WH-DIZIEL-1'").get();
  if (r) return r.id;
  const at = D.now();
  const ins = D.db.prepare("INSERT INTO part_warehouses(code,name,owner,active,created_at,created_by) VALUES('WH-DIZIEL-1','مخزن ديزل','" + DIZIEL + "',1,?, 'system')").run(at);
  return ins.lastInsertRowid;
}

let _ready = false;
function ensure() {
  if (_ready) return true;
  ensureWarehouses();
  defaultWarehouseId();
  const ic = colsOf('part_items');
  if (!ic.length) {
    D.db.exec(`CREATE TABLE part_items(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      warehouse_id INTEGER NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL, name_en TEXT,
      category TEXT, unit TEXT,
      min_qty REAL, reorder_qty REAL,
      location TEXT, supplier TEXT, last_cost REAL,
      active INTEGER NOT NULL DEFAULT 1,
      note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT,
      UNIQUE(warehouse_id, code))`);
  } else if (ic.indexOf('warehouse_id') < 0) {
    migrateItems();
  }
  D.db.exec(`CREATE TABLE IF NOT EXISTS part_moves(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    warehouse_id INTEGER NOT NULL DEFAULT 0,
    item TEXT NOT NULL,
    kind TEXT NOT NULL,
    qty REAL NOT NULL,
    unit_cost REAL,
    truck TEXT, operation TEXT, offer TEXT,
    party TEXT, note TEXT, ref TEXT,
    at TEXT NOT NULL, by TEXT)`);
  if (colsOf('part_moves').indexOf('warehouse_id') < 0) {
    D.db.exec('ALTER TABLE part_moves ADD COLUMN warehouse_id INTEGER NOT NULL DEFAULT 0');
  }
  D.db.exec('CREATE INDEX IF NOT EXISTS part_moves_wh ON part_moves(warehouse_id, item, at)');
  _ready = true;
  return true;
}

// ---------- المخازن ----------
function warehouses(includeOff) {
  ensure();
  try { return D.db.prepare('SELECT * FROM part_warehouses' + (includeOff ? '' : ' WHERE active=1') + ' ORDER BY owner, code').all(); } catch (e) { return []; }
}
function warehouseOf(id) { ensure(); try { return D.db.prepare('SELECT * FROM part_warehouses WHERE id=?').get(+id) || null; } catch (e) { return null; } }
function warehouseTrucks(id) { ensure(); try { return D.db.prepare('SELECT truck FROM part_warehouse_trucks WHERE warehouse_id=? ORDER BY truck').all(+id).map((r) => r.truck); } catch (e) { return []; } }

function saveWarehouse(b, u) {
  ensure();
  const code = txt(b.code, 40), name = txt(b.name, 160), owner = txt(b.owner, 40) || (u && u.party) || null;
  if (!code) { const e = new Error('كود المخزن مطلوب'); e.status = 400; throw e; }
  if (!name) { const e = new Error('اسم المخزن مطلوب'); e.status = 400; throw e; }
  if (!owner) { const e = new Error('مالك المخزن مطلوب'); e.status = 400; throw e; }
  const by = (u && u.username) || 'system', at = D.now();
  const ex = D.db.prepare('SELECT * FROM part_warehouses WHERE code=?').get(code);
  if (ex) {
    D.db.prepare('UPDATE part_warehouses SET name=?, owner=?, location=?, active=?, note=?, updated_at=?, updated_by=? WHERE id=?')
      .run(name, owner, txt(b.location, 80), b.active === false ? 0 : 1, txt(b.note, 300), at, by, ex.id);
    D.audit(by, 'part_wh_update', 'part_warehouses', String(ex.id), { code, owner });
    return { id: ex.id, code, updated: true };
  }
  const r = D.db.prepare('INSERT INTO part_warehouses(code,name,owner,location,active,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, name, owner, txt(b.location, 80), b.active === false ? 0 : 1, txt(b.note, 300), at, by);
  D.audit(by, 'part_wh_create', 'part_warehouses', String(r.lastInsertRowid), { code, owner });
  return { id: r.lastInsertRowid, code, created: true };
}

function linkTruck(whId, truck, u, on) {
  ensure();
  const t = txt(truck, 40); if (!t) { const e = new Error('كود العربية مطلوب'); e.status = 400; throw e; }
  const by = (u && u.username) || 'system';
  if (on === false) { D.db.prepare('DELETE FROM part_warehouse_trucks WHERE warehouse_id=? AND truck=?').run(+whId, t); D.audit(by, 'part_wh_unlink', 'part_warehouse_trucks', String(whId), { truck: t }); return { warehouse_id: +whId, truck: t, linked: false }; }
  D.db.prepare('INSERT OR IGNORE INTO part_warehouse_trucks(warehouse_id,truck,created_at,created_by) VALUES(?,?,?,?)').run(+whId, t, D.now(), by);
  D.audit(by, 'part_wh_link', 'part_warehouse_trucks', String(whId), { truck: t });
  return { warehouse_id: +whId, truck: t, linked: true };
}

// ---------- الرصيد: من الحركات فقط، لكل مخزن ----------
function stockOf(whId, code) {
  ensure();
  try {
    const r = D.db.prepare(`SELECT COALESCE(SUM(CASE WHEN kind='in' THEN qty WHEN kind='out' THEN -qty WHEN kind='adjust' THEN qty ELSE 0 END),0) s,
      COALESCE(SUM(CASE WHEN kind='out' THEN qty ELSE 0 END),0) out, COALESCE(SUM(CASE WHEN kind='in' THEN qty ELSE 0 END),0) inn
      FROM part_moves WHERE warehouse_id=? AND item=?`).get(+whId, String(code));
    return { qty: r2(num(r && r.s)), in: r2(num(r && r.inn)), out: r2(num(r && r.out)) };
  } catch (e) { return { qty: 0, in: 0, out: 0 }; }
}
function itemOf(whId, code) { ensure(); try { return D.db.prepare('SELECT * FROM part_items WHERE warehouse_id=? AND code=?').get(+whId, String(code)) || null; } catch (e) { return null; } }

function items(opts) {
  ensure();
  const o = opts || {};
  let rows = [];
  try {
    const wh = o.warehouse_id ? ' AND warehouse_id=' + (+o.warehouse_id) : '';
    rows = D.db.prepare('SELECT * FROM part_items WHERE 1=1' + wh + (o.include_off === true ? '' : ' AND active=1') + ' ORDER BY warehouse_id, code').all();
  } catch (e) { rows = []; }
  return rows.map((it) => {
    const st = stockOf(it.warehouse_id, it.code);
    const min = it.min_qty != null ? +it.min_qty : null;
    return Object.assign({}, it, { stock: st.qty, moved_in: st.in, moved_out: st.out,
      below_min: min != null ? st.qty <= min : null,
      need_order: min != null && st.qty <= min && it.reorder_qty != null ? r2(Math.max(0, +it.reorder_qty - st.qty)) : null });
  });
}

function reorderList(whId) {
  const o = {}; if (whId) o.warehouse_id = whId;
  return items(o).filter((x) => x.below_min === true).map((x) => ({ warehouse_id: x.warehouse_id, code: x.code, name: x.name, name_en: x.name_en, unit: x.unit,
    stock: x.stock, min_qty: x.min_qty, reorder_qty: x.reorder_qty, need_order: x.need_order, supplier: x.supplier, location: x.location }));
}

function saveItem(b, u) {
  ensure();
  const whId = +b.warehouse_id || 0;
  const wh = warehouseOf(whId);
  if (!wh) { const e = new Error('المخزن مطلوب — كل صنف لازم يتبع مخزن'); e.status = 400; throw e; }
  const code = txt(b.code, 40); if (!code) { const e = new Error('كود الصنف مطلوب'); e.status = 400; throw e; }
  const name = txt(b.name, 160); if (!name) { const e = new Error('اسم الصنف مطلوب'); e.status = 400; throw e; }
  const min = b.min_qty === '' || b.min_qty == null ? null : +b.min_qty;
  const reorder = b.reorder_qty === '' || b.reorder_qty == null ? null : +b.reorder_qty;
  if (min != null && !(min >= 0)) { const e = new Error('حد إعادة الطلب لازم يكون صفر أو أكبر'); e.status = 400; throw e; }
  if (reorder != null && !(reorder >= 0)) { const e = new Error('كمية إعادة الطلب لازم تكون صفر أو أكبر'); e.status = 400; throw e; }
  const by = (u && u.username) || 'system', at = D.now();
  const ex = itemOf(whId, code);
  if (ex) {
    D.db.prepare('UPDATE part_items SET name=?,name_en=?,category=?,unit=?,min_qty=?,reorder_qty=?,location=?,supplier=?,note=?,active=?,updated_at=?,updated_by=? WHERE id=?')
      .run(name, txt(b.name_en, 160), txt(b.category, 60), txt(b.unit, 20), min, reorder, txt(b.location, 80), txt(b.supplier, 40), txt(b.note, 300), b.active === false ? 0 : 1, at, by, ex.id);
    D.audit(by, 'part_item_update', 'part_items', String(ex.id), { warehouse_id: whId, code });
    return { id: ex.id, warehouse_id: whId, code, updated: true };
  }
  const r = D.db.prepare('INSERT INTO part_items(warehouse_id,code,name,name_en,category,unit,min_qty,reorder_qty,location,supplier,note,active,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(whId, code, name, txt(b.name_en, 160), txt(b.category, 60), txt(b.unit, 20), min, reorder, txt(b.location, 80), txt(b.supplier, 40), txt(b.note, 300), b.active === false ? 0 : 1, at, by);
  D.audit(by, 'part_item_create', 'part_items', String(r.lastInsertRowid), { warehouse_id: whId, code });
  return { id: r.lastInsertRowid, warehouse_id: whId, code, created: true };
}

function move(b, u) {
  ensure();
  const whId = +b.warehouse_id || 0;
  const wh = warehouseOf(whId);
  if (!wh) { const e = new Error('المخزن مطلوب'); e.status = 400; throw e; }
  const code = txt(b.item || b.code, 40);
  const it = itemOf(whId, code); if (!it) { const e = new Error('الصنف مش موجود في المخزن ده'); e.status = 404; throw e; }
  const kind = String(b.kind || 'out');
  if (['in', 'out', 'adjust'].indexOf(kind) < 0) { const e = new Error('نوع الحركة غير معروف'); e.status = 400; throw e; }
  const qty = +b.qty;
  if (!(qty > 0)) { const e = new Error('الكمية لازم تكون أكبر من صفر'); e.status = 400; throw e; }
  if (kind === 'out') {
    const st = stockOf(whId, code);
    if (qty > st.qty + 1e-9) { const e = new Error('الرصيد المتاح من ' + it.name + ' هو ' + st.qty + ' ' + (it.unit || '') + ' — مش ممكن تصرف ' + qty); e.status = 400; throw e; }
  }
  const truck = txt(b.truck, 40);
  if (truck) {
    const linked = warehouseTrucks(whId);
    if (linked.length && linked.indexOf(truck) < 0) { const e = new Error('العربية ' + truck + ' مش مربوطة بالمخزن ده'); e.status = 400; throw e; }
  }
  const by = (u && u.username) || 'system', at = D.now();
  const r = D.db.prepare('INSERT INTO part_moves(warehouse_id,item,kind,qty,unit_cost,truck,operation,offer,party,note,ref,at,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(whId, code, kind, r2(qty), b.unit_cost != null && +b.unit_cost >= 0 ? r2(+b.unit_cost) : null,
      truck, txt(b.operation, 40), txt(b.offer, 40), txt(b.party, 40), txt(b.note, 300), txt(b.ref, 60), at, by);
  if (kind === 'in' && b.unit_cost != null && +b.unit_cost >= 0) D.db.prepare('UPDATE part_items SET last_cost=? WHERE id=?').run(r2(+b.unit_cost), it.id);
  D.audit(by, 'part_move_' + kind, 'part_moves', String(r.lastInsertRowid), { warehouse_id: whId, item: code, qty: r2(qty), operation: txt(b.operation, 40), truck });
  D.bump();
  const after = stockOf(whId, code);
  const min = it.min_qty != null ? +it.min_qty : null;
  const below = min != null && after.qty <= min;
  if (below) notifyReorder(whId, [code]);
  return { id: r.lastInsertRowid, warehouse_id: whId, item: code, kind, qty: r2(qty), stock: after.qty, below_min: below, min_qty: min };
}

function movesOf(whId, code, limit) {
  ensure();
  const lim = +limit > 0 ? +limit : 200;
  try {
    if (whId && code) return D.db.prepare('SELECT * FROM part_moves WHERE warehouse_id=? AND item=? ORDER BY id DESC LIMIT ?').all(+whId, String(code), lim);
    if (whId) return D.db.prepare('SELECT * FROM part_moves WHERE warehouse_id=? ORDER BY id DESC LIMIT ?').all(+whId, lim);
    if (code) return D.db.prepare('SELECT * FROM part_moves WHERE item=? ORDER BY id DESC LIMIT ?').all(String(code), lim);
    return D.db.prepare('SELECT * FROM part_moves ORDER BY id DESC LIMIT ?').all(lim);
  } catch (e) { return []; }
}

// ---------- التنبيه: لصاحب المخزن بس ----------
function notifyReorder(whId, codes) {
  ensure();
  const wh = warehouseOf(whId);
  if (!wh) return 0;
  try {
    const NT = require('./notify');
    const rows = reorderList(wh.id).filter((x) => !codes || !codes.length || codes.indexOf(x.code) >= 0);
    if (!rows.length) return 0;
    const isDiziel = String(wh.owner) === DIZIEL;
    const ids = isDiziel ? NT.staff(['operations', 'admin']) : NT.party(wh.owner);
    if (!ids || !ids.length) return 0;
    const body = rows.slice(0, 8).map((x) => x.name + ' (' + x.stock + (x.unit ? ' ' + x.unit : '') + ' ≤ ' + x.min_qty + ')').join(' · ');
    return NT.notify(ids, { title: 'قطع غيار وصلت حد إعادة الطلب', body, url: isDiziel ? '/staff/#/parts' : '/portal/#/parts',
      tag: 'parts-reorder-' + wh.id, kind: 'parts', type: 'parts', ref_type: 'parts', ref_code: rows[0].code, silent: false }) || 0;
  } catch (e) { return 0; }
}

// ---------- الصلاحيات ----------
const OWNERISH = (u) => { try { return require('./itperms').isOwner(u) === true; } catch (e) { return false; } };
const STAFF_WRITE = ['admin', 'executive', 'operations'];
const STAFF_READ = STAFF_WRITE.concat(['accountant', 'fin_mgr', 'data', 'followup', 'reports', 'ops_mgr']);
const isStaff = (u) => !!u && (OWNERISH(u) || require('./roles').roleIn(u, STAFF_READ));
const isPortalOwner = (u) => !!u && String(u.role) === 'portal' && !!u.party;
function canRead(u, wh) {
  if (!u) return false;
  if (isStaff(u)) return true;
  if (isPortalOwner(u)) return !wh || String(wh.owner) === String(u.party);
  return false;
}
function canWrite(u, wh) {
  if (!u || !wh) return false;
  if (String(wh.owner) === DIZIEL) return OWNERISH(u) || STAFF_WRITE.indexOf(String(u.role)) >= 0;
  return isPortalOwner(u) && String(u.party) === String(wh.owner);
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'parts') return false;
  const sub = p[1] || '';
  const q = url.searchParams;
  const whId = +(q.get('warehouse') || 0);

  // قايمة المخازن المتاحة للمستخدم
  if (method === 'GET' && sub === 'warehouses') {
    const all = warehouses(q.get('all') === '1').filter((w) => canRead(u, w));
    return send(res, 200, { rows: all.map((w) => Object.assign({}, w, { trucks: warehouseTrucks(w.id), can_write: canWrite(u, w) })) }), true;
  }
  if (method !== 'GET' && method !== 'POST' && method !== 'DELETE') throw nf();

  if (method === 'POST' && sub === 'warehouses') {
    const b = (await readBody(req)) || {};
    if (!isStaff(u)) { if (!isPortalOwner(u)) throw forbid('المخازن لمالك المخزن أو موظفي ديزل'); b.owner = u.party; }
    else if (!b.owner) b.owner = DIZIEL;
    return send(res, 200, saveWarehouse(b, u)), true;
  }
  if ((method === 'POST' || method === 'DELETE') && sub === 'trucks') {
    const b = method === 'POST' ? ((await readBody(req)) || {}) : {};
    const id = +((p[2] || b.warehouse_id) || 0);
    const wh = warehouseOf(id);
    if (!wh) throw nf('المخزن غير موجود');
    if (!canWrite(u, wh)) throw forbid('ربط العربيات لصاحب المخزن');
    return send(res, 200, linkTruck(id, method === 'DELETE' ? (p[3] || b.truck) : b.truck, u, method === 'POST')), true;
  }

  if (method === 'GET') {
    if (sub === 'items' || !sub) {
      const w = whId ? warehouseOf(whId) : null;
      if (whId && !w) throw nf('المخزن غير موجود');
      if (!canRead(u, w)) throw forbid('المخزون للمالك أو موظفي ديزل');
      const _rows = items({ include_off: q.get('all') === '1', warehouse_id: whId || null }).map((it) => {
        const _w = warehouseOf(it.warehouse_id);
        return Object.assign({}, it, { warehouse_name: _w ? _w.name : '', warehouse_owner: _w ? _w.owner : '', can_write: canWrite(u, _w) });
      });
      // 2026-12-24: كان `isStaff(u)` — وصلاحية القراءة كانت بتتحوّل كتابة (المحاسب كان can_write=true).
      // الصح: يقدر يكتب لو عنده صلاحية كتابة على مخزن واحد على الأقل من اللي شايفه.
      return send(res, 200, { rows: _rows, can_write: whId ? canWrite(u, w) : _rows.some((it) => canWrite(u, warehouseOf(it.warehouse_id))) }), true;
    }
    if (sub === 'moves') return send(res, 200, { rows: movesOf(whId, q.get('item'), q.get('limit')) }), true;
    if (sub === 'reorder') return send(res, 200, { rows: reorderList(whId || null) }), true;
    if (sub === 'item') {
      const w = warehouseOf(whId); if (!w) throw nf('المخزن مطلوب');
      if (!canRead(u, w)) throw forbid('المخزون للمالك أو موظفي ديزل');
      const it = itemOf(whId, q.get('code')); if (!it) throw nf('الصنف غير موجود');
      return send(res, 200, { item: it, stock: stockOf(whId, it.code), moves: movesOf(whId, it.code, 50) }), true;
    }
    throw nf();
  }

  const b = (await readBody(req)) || {};
  const targetWh = warehouseOf(+b.warehouse_id || whId);
  if (!targetWh) throw forbid('المخزن مطلوب');
  if (!canWrite(u, targetWh)) throw forbid(String(targetWh.owner) === DIZIEL ? 'تعديل مخزون ديزل للمخزن/العمليات/الإدارة' : 'التعديل لصاحب المخزن بس');
  if (sub === 'items') return send(res, 200, saveItem(Object.assign({}, b, { warehouse_id: targetWh.id }), u)), true;
  if (sub === 'move' || sub === 'issue' || sub === 'receive') {
    if (sub === 'issue') b.kind = 'out'; if (sub === 'receive') b.kind = 'in';
    return send(res, 200, move(Object.assign({}, b, { warehouse_id: targetWh.id }), u)), true;
  }
  if (sub === 'notify-reorder') return send(res, 200, { sent: notifyReorder(targetWh.id) }), true;
  throw nf();
}

ensure();
module.exports = { ensure, stockOf, itemOf, items, reorderList, saveItem, move, movesOf, notifyReorder, canWrite, canRead,
  warehouses, warehouseOf, warehouseTrucks, saveWarehouse, linkTruck, DIZIEL, route };
