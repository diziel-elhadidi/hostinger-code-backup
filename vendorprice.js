'use strict';
// ============================================================================
// vendorprice.js — P40 · VENDOR-PRICE-BY-REGION-CUSTOMER
//   قوايم أسعار المزود: سعر افتراضي، وسعر حسب المنطقة، وسعر حسب عميل بعينه.
//   دالة سعر واحدة (resolve) بترجع السعر حسب أولوية **معلنة**: العميل يتقدّم على المنطقة،
//   والمنطقة على الافتراضي؛ ولو فيه أكتر من قاعدة بنفس التخصيص، الأولوية الرقمية الأعلى هي اللي بتحكم.
//
//   GET  /api/vendor-admin/prices?party=          قوايم المزود
//   POST /api/vendor-admin/prices                 { party, item, scope_type, scope_value?, price, priority? }
//   POST /api/vendor-admin/prices/delete          { id }
//   GET  /api/vendor-admin/prices/resolve?party=&item=&customer=&region=
//   GET  /api/vendor-admin/prices/report          تقرير القوايم والفروقات
// ============================================================================
const D = require('./db');

const STAFF = ['admin', 'executive', 'data', 'operations', 'sales'];
const SCOPES = { customer: 3, region: 2, default: 1 };

const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 120);
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };

D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_price_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party TEXT NOT NULL,
  item TEXT NOT NULL,
  scope_type TEXT NOT NULL,
  scope_value TEXT,
  price REAL NOT NULL,
  unit TEXT,
  priority INTEGER NOT NULL DEFAULT 10,
  active INTEGER NOT NULL DEFAULT 1,
  set_by TEXT,
  set_at TEXT,
  updated_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS vpr_lookup ON vendor_price_rules(party, item, active)');

function vendorRow(code) { return D.db.prepare("SELECT code,name FROM parties WHERE code=? AND type=?").get(clip(code, 40), 'مورد') || null; }
function rulesOf(party) { return D.db.prepare('SELECT * FROM vendor_price_rules WHERE party=? AND active=1 ORDER BY item, scope_type, priority DESC').all(clip(party, 40)); }

// دالة السعر الواحدة: أعلى تخصيص بيفوز، وبعدين الأولوية الرقمية، وبعدين الأحدث
function resolve(party, item, ctx) {
  const c = ctx || {};
  const all = D.db.prepare('SELECT * FROM vendor_price_rules WHERE party=? AND item=? AND active=1').all(clip(party, 40), clip(item, 120));
  const match = all.filter((r) => {
    if (r.scope_type === 'customer') return !!c.customer && String(r.scope_value) === String(c.customer);
    if (r.scope_type === 'region') return !!c.region && String(r.scope_value) === String(c.region);
    if (r.scope_type === 'default') return true;
    return false;
  });
  if (!match.length) return null;
  match.sort((a, b) => (SCOPES[b.scope_type] - SCOPES[a.scope_type]) || (b.priority - a.priority) || (b.id - a.id));
  const w = match[0];
  return { party: w.party, item: w.item, price: w.price, unit: w.unit || null, scope_type: w.scope_type, scope_value: w.scope_value, priority: w.priority, rule_id: w.id, candidates: match.length };
}

function setRule(body, u) {
  const party = clip(body && body.party, 40) || clip(u && u.party, 40);
  if (!party) throw err('كود المزود مطلوب');
  const isStaff = STAFF.includes(u.role);
  if (!isStaff && !(u.role === 'portal' && String(u.party || '') === String(party))) throw forbid('قوايم أسعار مزود تاني للموظف بس');
  if (!vendorRow(party)) throw nf('مزود غير موجود: ' + party);
  const item = clip(body && body.item, 120);
  if (item.length < 2) throw err('اسم البند مطلوب');
  const scope = clip(body && body.scope_type, 20) || 'default';
  if (!SCOPES[scope]) throw err('نوع القايمة: customer أو region أو default');
  const value = scope === 'default' ? null : clip(body && body.scope_value, 80);
  if (scope !== 'default' && !value) throw err('قيمة النطاق مطلوبة (عميل أو منطقة)');
  const price = num(body && body.price);
  if (!(price > 0)) throw err('السعر يجب أن يكون رقم أكبر من صفر');
  const priority = body && body.priority != null ? Number(body.priority) : 10;
  if (!Number.isFinite(priority) || priority < 0 || priority > 100) throw err('الأولوية رقم من ٠ لـ١٠٠');
  const now = D.now();
  const cur = D.db.prepare('SELECT * FROM vendor_price_rules WHERE party=? AND item=? AND scope_type=? AND COALESCE(scope_value,\'\')=? AND active=1').get(party, item, scope, value || '');
  if (cur) D.db.prepare('UPDATE vendor_price_rules SET price=?, unit=?, priority=?, set_by=?, updated_at=? WHERE id=?').run(price, clip(body && body.unit, 20) || cur.unit, Math.round(priority), u.username || null, now, cur.id);
  else D.db.prepare('INSERT INTO vendor_price_rules(party,item,scope_type,scope_value,price,unit,priority,active,set_by,set_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(party, item, scope, value, price, clip(body && body.unit, 20) || null, Math.round(priority), 1, u.username || null, now, now);
  try { D.audit(u.username || 'system', 'vendor_price_rule_set', 'parties', party, { item, scope, value, price, priority }); } catch (e) { }
  return resolve(party, item, { customer: scope === 'customer' ? value : null, region: scope === 'region' ? value : null });
}

function removeRule(body, u) {
  const id = Number(body && body.id);
  const row = D.db.prepare('SELECT * FROM vendor_price_rules WHERE id=?').get(id);
  if (!row) throw nf('قاعدة غير موجودة');
  const isStaff = STAFF.includes(u.role);
  if (!isStaff && !(u.role === 'portal' && String(u.party || '') === String(row.party))) throw forbid('حذف قاعدة لمزود تاني للموظف بس');
  D.db.prepare('UPDATE vendor_price_rules SET active=0, updated_at=? WHERE id=?').run(D.now(), id);
  return { ok: true, deleted: id };
}

function report() {
  const rows = D.db.prepare('SELECT * FROM vendor_price_rules WHERE active=1 ORDER BY party, item, scope_type, priority DESC').all();
  const byItem = new Map();
  for (const r of rows) { const k = r.party + '|' + r.item; if (!byItem.has(k)) byItem.set(k, []); byItem.get(k).push(r); }
  const diffs = [];
  for (const [k, list] of byItem) {
    if (list.length < 2) continue;
    const prices = [...new Set(list.map((x) => x.price))];
    if (prices.length > 1) diffs.push({ party: list[0].party, item: list[0].item, prices, winner: list.slice().sort((a, b) => (SCOPES[b.scope_type] - SCOPES[a.scope_type]) || (b.priority - a.priority))[0] });
  }
  return { rows, diffs, totals: { rules: rows.length, items: byItem.size, items_with_diff: diffs.length } };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'vendor-admin' || p[1] !== 'prices') return false;
  if (!u) throw forbid('يتطلب تسجيل الدخول');
  const staff = STAFF.includes(u.role);
  if (method === 'GET' && p[2] === 'report') { if (!staff) throw forbid('تقرير القوايم للموظف'); send(ctx.res, 200, report()); return true; }
  if (method === 'GET' && p[2] === 'resolve') {
    const q = ctx.url && ctx.url.searchParams;
    const party = q && q.get('party'), item = q && q.get('item');
    if (!party || !item) throw err('party و item مطلوبين');
    if (!staff && String(u.party || '') !== String(party)) throw forbid('سعر مزود تاني للموظف بس');
    send(ctx.res, 200, resolve(party, item, { customer: q.get('customer'), region: q.get('region') }) || { price: null, reason: 'مفيش قاعدة مطابقة' });
    return true;
  }
  if (method === 'GET' && !p[2]) {
    const q = ctx.url && ctx.url.searchParams; const party = (q && q.get('party')) || (u.role === 'portal' ? u.party : null);
    if (!party) throw err('party مطلوب');
    if (!staff && String(u.party || '') !== String(party)) throw forbid('قوايم مزود تاني للموظف بس');
    send(ctx.res, 200, { party, rows: rulesOf(party) }); return true;
  }
  if (method === 'POST' && !p[2]) { send(ctx.res, 200, setRule(await readBody(ctx.req), u)); return true; }
  if (method === 'POST' && p[2] === 'delete') { send(ctx.res, 200, removeRule(await readBody(ctx.req), u)); return true; }
  return false;
}

module.exports = { route, setRule, removeRule, resolve, rulesOf, report, SCOPES, STAFF };
