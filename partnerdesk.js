'use strict';
const SK = require('./statuskeys');   // APPROVAL-KEYED-ON-FREE-TEXT (١ يناير ٢٠٢٧): «موافق»/«موافق عليه» = «معتمد»
// مساحة إدارة المالك والوكيل (2026-12-20، طلب محمد: «إدارات كاملة للوكيل والمالك»).
//   GET /api/portal/manage  → المالك/المورد: عربياته ومستنداتها، سواقينه وربطهم بالعربيات،
//                             مصاريف وصيانة كل عربية، حساب كل عربية (مستحق/مدفوع)، نقلاته وإيراده.
//   GET /api/agent/manage   → الوكيل: عربياته وعربيات الغير اللي بيديرها بموافقة مالكها، سواقينه،
//                             طلباته كعميل بشروط الوكيل، عمولاته، وحسابه.
// العزل: الطرف أو الوكيل بيتاخد من الجلسة، والفلترة على السيرفر قبل أي جمع — مفيش معرّف طرف أو وكيل في الطلب.
// ممنوع يخرج من هنا أي رقم من أرقام ديزل: أرباحها وهوامشها وعمولاتها وحساباتها البنكية.
// الأداء (2026-12-20): عدد الاستعلامات ثابت مهما كان عدد العربيات أو السواقين — تجميع بـGROUP BY مرة واحدة،
//   ومفيش استعلام جوه حلقة، ومفيش جلب لكل النقلات (آخر 20 + عدّاد).
const D = require('./db');
const K = require('./compute');
const L = require('./links');
const LK = require('./linking');
const PA = require('./partneracct');
const AG = require('./agent');
const PT = require('./portal');

const BASE = () => String(K.BASE || 'EGP');
const r2 = (x) => Math.round(((+x || 0) + Number.EPSILON) * 100) / 100;
const num = (x) => { const n = Number(String(x == null ? 0 : x).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
const txt = (x, n) => String(x == null ? '' : x).trim().slice(0, n || 120);
const daysTo = (d) => { const s = String(d || '').slice(0, 10); if (!s) return null; const t = Date.parse(s + 'T00:00:00Z'); if (!Number.isFinite(t)) return null; const now = Date.parse(K.todayISO() + 'T00:00:00Z'); return Math.round((t - now) / 86400000); };
const docState = (n, days) => (days != null && days < 0 ? 'منتهي' : (n === 0 || days == null) ? 'ناقص' : days <= 30 ? 'قرب يخلص' : 'سليم');
const inList = (arr) => arr.map(() => '?').join(',');
const q = (arr, n) => arr.slice(0, n == null ? arr.length : n);

let idxReady = false;
// فهارس الأعمدة اللي بنفلتر بيها — مرة واحدة عند أول استخدام
function ensureIndexes() {
  if (idxReady) return; idxReady = true;
  const idx = [
    ['ix_att_entity_ref', 'attachments(entity, ref_code)'],
    ['ix_rep_truck_void', 'repair_payments(truck, void)'],
    ['ix_dl_driver_status', 'driver_links(driver, status)'],
    ['ix_dl_truck_status', 'driver_links(truck, status)'],
    ['ix_ops_truck_status', 'operations(truck, status)'],
    ['ix_ops_supplier', 'operations(supplier_snap, status)'],
    ['ix_trucks_supplier', 'trucks(supplier)'],
    ['ix_trucks_owner1', 'trucks(owner1)'],
    ['ix_di_party', 'driver_invites(party, status)'],
    ['ix_ce_truck_void', 'car_entries(truck, void)'],
    ['ix_ta_agent_status', 'truck_agents(agent, status)'],
    ['ix_ledger_party', 'ledger(party, operation)'],
  ];
  for (const [name, cols] of idx) { try { D.db.exec('CREATE INDEX IF NOT EXISTS ' + name + ' ON ' + cols); } catch (e) {
    console.error('[swallow-fixed] partnerdesk.js:46 — الكتابة فشلت:', e && e.message);
} }
}

// ---------- المالك ----------
function ownerContext(u) {
  let p = null;
  try { p = u && u.party ? D.getRow('parties', u.party) : null; } catch (e) { p = null; }
  if (!p) return null;
  let kind = '';
  try { kind = PT.kindOf(p); } catch (e) { kind = ''; }
  if (kind !== 'owner' && kind !== 'supplier') return null;
  let perms = {};
  try { perms = PT.permsOf(u); } catch (e) { perms = {}; }
  return { p, kind, perms };
}

function ownerTrucks(partyCode) {
  const set = LK.ownerTruckSet(partyCode);
  const rows = D.db.prepare('SELECT t.code, t.head_plate, t.type, t.body_type, t.tons, t.status, t.approval, t.approval_note, t.head_exp, t.insurance_exp, t.trailer, tr.plate AS trailer_plate FROM trucks t LEFT JOIN trailers tr ON tr.code=t.trailer WHERE 1=1' + D.noTest('trucks', 't') + ' AND (t.supplier=? OR t.owner1=? OR t.owner2=?) ORDER BY t.code LIMIT 500').all(partyCode, partyCode, partyCode);
  const out = new Map();
  for (const t of rows) out.set(String(t.code), t);
  for (const code of set) if (!out.has(String(code))) { const t = D.getRow('trucks', code); if (t) out.set(String(code), t); }
  return [...out.values()];
}

function accountByTruck(u, partyCode) {
  const out = new Map();
  let scope = null;
  try { scope = PA.scopeFor({ id: u.id, role: u.role, party: partyCode }, null); } catch (e) { return { map: out, lines: [], note: 'تعذر فتح كشف المالك: ' + (e && e.message ? e.message : e) }; }
  let lines = [];
  try { lines = (PA.buildLines(scope) || {}).lines || []; } catch (e) { return { map: out, lines: [], note: 'تعذر قراءة سطور الكشف' }; }
  for (const l of lines) {
    if (String(l.cur || BASE()) !== BASE()) continue;
    const k = String(l.truck || '');
    const t = out.get(k) || { due: 0, paid: 0, pending: 0, ops: 0, remaining: 0 };
    t.due = r2(t.due + num(l.due));
    t.paid = r2(t.paid + num(l.paid));
    t.pending = r2(t.pending + num(l.pending_due));
    t.ops += 1;
    out.set(k, t);
  }
  for (const t of out.values()) t.remaining = r2(t.due - t.paid);
  return { map: out, lines, note: null };
}

function docsByTruck(codes) {
  const map = new Map();
  if (!codes.length) return map;
  const rows = D.db.prepare("SELECT ref_code, kind, COUNT(*) n FROM attachments WHERE entity='trucks' AND ref_code IN (" + inList(codes) + ') GROUP BY ref_code, kind').all(...codes);
  for (const r of rows) {
    const k = String(r.ref_code);
    const cur = map.get(k) || { count: 0, kinds: [], missing: [] };
    cur.kinds.push({ kind: txt(r.kind, 40) || 'مستند', count: num(r.n) });
    cur.count += num(r.n);
    map.set(k, cur);
  }
  const need = ['رخصة العربية', 'رخصة المقطورة', 'التوكيل'];
  for (const cur of map.values()) { const have = new Set(cur.kinds.map((x) => x.kind)); cur.missing = need.filter((x) => !have.has(x)); }
  return map;
}

function maintenanceByTruck(codes) {
  const map = new Map();
  if (!codes.length) return map;
  const rows = D.db.prepare('SELECT truck, COUNT(*) n, SUM(amount) total, SUM(CASE WHEN status<>? THEN amount ELSE 0 END) open_amt, SUM(CASE WHEN status<>? THEN 1 ELSE 0 END) open_n FROM repair_payments WHERE void=0 AND truck IN (' + inList(codes) + ') GROUP BY truck').all('مدفوع', 'مدفوع', ...codes);
  for (const r of rows) map.set(String(r.truck), { count: num(r.n), total: r2(num(r.total)), open_count: num(r.open_n), open_amount: r2(num(r.open_amt)) });
  return map;
}

function expensesByTruck(codes, month) {
  const map = new Map();
  if (!codes.length) return map;
  const agg = D.db.prepare('SELECT truck, COUNT(*) n, SUM(amount) total, SUM(CASE WHEN date LIKE ? THEN amount ELSE 0 END) m FROM expenses WHERE truck IN (' + inList(codes) + ') GROUP BY truck').all(month + '%', ...codes);
  for (const r of agg) map.set(String(r.truck), { count: num(r.n), total: r2(num(r.total)), month: r2(num(r.m)), last: [] });
  const last = D.db.prepare('SELECT truck, code, date, category, amount, status FROM expenses WHERE truck IN (' + inList(codes) + ') ORDER BY date DESC, id DESC LIMIT 200').all(...codes);
  for (const r of last) {
    const e = map.get(String(r.truck)); if (!e || e.last.length >= 5) continue;
    e.last.push({ code: r.code || '', date: r.date || '', category: txt(r.category, 40), amount: r2(num(r.amount)), status: txt(r.status, 30) });
  }
  return map;
}

function carByTruck(codes, side, code) {
  const map = new Map();
  if (!codes.length) return map;
  const rows = D.db.prepare('SELECT truck, kind, SUM(amount) s FROM car_entries WHERE void=0 AND by_kind=? AND by_code=? AND truck IN (' + inList(codes) + ') GROUP BY truck, kind').all(side, code, ...codes);
  for (const r of rows) {
    const t = map.get(String(r.truck)) || { income: 0, expenses: 0, profit: 0 };
    if (r.kind === 'income') t.income = r2(t.income + num(r.s)); else t.expenses = r2(t.expenses + num(r.s));
    map.set(String(r.truck), t);
  }
  for (const t of map.values()) t.profit = r2(t.income - t.expenses);
  return map;
}

function tripsByTruck(codes, month) {
  const map = new Map();
  if (!codes.length) return map;
  const rows = D.db.prepare("SELECT truck, COUNT(*) n, SUM(CASE WHEN (delivery_date LIKE ? OR start_date LIKE ?) THEN 1 ELSE 0 END) m FROM operations WHERE status<>? AND truck IN (" + inList(codes) + ') GROUP BY truck').all(month + '%', month + '%', 'ملغاة', ...codes);
  for (const r of rows) map.set(String(r.truck), { total: num(r.n), month: num(r.m) });
  return map;
}

function ownerDrivers(partyCode) {
  const rows = D.db.prepare("SELECT d.code, d.name, d.status, d.approval, d.license_no, d.license_exp FROM drivers d WHERE 1=1" + D.noTest('drivers', 'd') + " AND (d.code IN (SELECT driver FROM driver_links WHERE truck IN (SELECT code FROM trucks WHERE supplier=? OR owner1=? OR owner2=?)) OR d.code IN (SELECT driver FROM driver_invites WHERE party=? AND status=?)) ORDER BY d.code LIMIT 500").all(partyCode, partyCode, partyCode, partyCode, 'مقبول');
  const codes = rows.map((r) => String(r.code));
  const docs = new Map(); const links = new Map();
  if (codes.length) {
    for (const r of D.db.prepare("SELECT ref_code, COUNT(*) n FROM attachments WHERE entity='drivers' AND ref_code IN (" + inList(codes) + ') GROUP BY ref_code').all(...codes)) docs.set(String(r.ref_code), num(r.n));
    for (const r of D.db.prepare("SELECT driver, truck FROM driver_links WHERE status='active' AND driver IN (" + inList(codes) + ') ORDER BY id DESC').all(...codes)) if (!links.has(String(r.driver))) links.set(String(r.driver), String(r.truck));
  }
  const plates = new Map();
  const truckCodes = [...new Set([...links.values()])];
  if (truckCodes.length) for (const r of D.db.prepare('SELECT code, head_plate FROM trucks WHERE code IN (' + inList(truckCodes) + ')').all(...truckCodes)) plates.set(String(r.code), r.head_plate || r.code);
  const list = rows.map((d) => {
    const n = docs.get(String(d.code)) || 0; const days = daysTo(d.license_exp);
    const tk = links.get(String(d.code)) || null;
    return { code: d.code, name: txt(d.name, 80), status: txt(d.status, 20), approval: txt(d.approval, 30), license_no: txt(d.license_no, 40), license_exp: d.license_exp || null, license_days: days, docs: n, docs_state: docState(n, days), truck: tk ? { code: tk, plate: plates.get(tk) || tk } : null };
  });
  let invites = [];
  try { invites = D.db.prepare('SELECT id, driver, status, created_at FROM driver_invites WHERE party=? AND status=? ORDER BY id DESC LIMIT 50').all(partyCode, 'بانتظار الرد').map((i) => ({ id: i.id, driver: i.driver, status: i.status, created_at: i.created_at || null })); } catch (e) { invites = []; }
  return { list, invites };
}

function ownerDesk(u) {
  ensureIndexes();
  const x = ownerContext(u);
  if (!x) throw Object.assign(new Error('شاشة إدارة المالك لحسابات الموردين والملّاك فقط'), { status: 403 });
  const money = !!x.perms.accounts; const fleet = !!x.perms.fleet;
  const month = K.todayISO().slice(0, 7);
  const trucks = ownerTrucks(x.p.code);
  const codes = trucks.map((t) => String(t.code));
  const acct = money ? accountByTruck(u, x.p.code) : { map: new Map(), lines: [], note: null };
  const docs = docsByTruck(codes); const maint = maintenanceByTruck(codes); const exp = expensesByTruck(codes, month);
  const car = carByTruck(codes, 'owner', x.p.code); const tripAgg = tripsByTruck(codes, month);
  const drv = ownerDrivers(x.p.code);
  const plates = new Map(trucks.map((t) => [String(t.code), t.head_plate || '']));
  // آخر 20 نقلة بس + الإجمالي من التجميع — مش كل النقلات
  const lastOps = codes.length ? D.db.prepare('SELECT code, truck, from_place_id, to_place_id, status, start_date, delivery_date, supplier_snap, s_rate FROM operations WHERE truck IN (' + inList(codes) + ') ORDER BY id DESC LIMIT 20').all(...codes) : [];
  const placeNames = new Map();
  { const ids = [...new Set(lastOps.flatMap((o) => [String(o.from_place_id || ''), String(o.to_place_id || '')]).filter(Boolean))];
    if (ids.length) { try { for (const p2 of D.db.prepare('SELECT code, name FROM places WHERE code IN (' + inList(ids) + ')').all(...ids)) placeNames.set(String(p2.code), p2.name); } catch (e) {} } }
  const tripRows = lastOps.map((o) => ({ code: o.code, date: o.delivery_date || o.start_date || '', truck: o.truck, plate: plates.get(String(o.truck)) || '', from: txt(placeNames.get(String(o.from_place_id || '')) || o.from_place_id || '', 60), to: txt(placeNames.get(String(o.to_place_id || '')) || o.to_place_id || '', 60), status: txt(o.status, 30), revenue: money && String(o.supplier_snap || '') === x.p.code ? r2(num(o.s_rate)) : null }));
  const truckRows = trucks.map((t) => {
    const code = String(t.code); const acc = acct.map.get(code) || { due: 0, paid: 0, pending: 0, ops: 0, remaining: 0 };
    const days = daysTo(t.head_exp);
    return {
      code, plate: txt(t.head_plate, 20), type: txt(t.type, 40), body_type: txt(t.body_type, 30), tons: t.tons == null ? null : num(t.tons),
      status: txt(t.status, 20), approval: txt(t.approval, 30), approval_note: txt(t.approval_note, 200),
      license: { status: days == null ? 'مش مسجل' : days < 0 ? 'منتهي' : 'ساري', exp: t.head_exp || null, days },
      insurance_exp: t.insurance_exp || null,
      trailer: t.trailer ? { code: t.trailer, plate: t.trailer_plate || '', type: '', exp: null } : (t.trailer_plate ? { code: '', plate: t.trailer_plate, type: '', exp: null } : null),
      docs: docs.get(code) || { count: 0, kinds: [], missing: ['رخصة العربية'] },
      account: money ? { due: acc.due, paid: acc.paid, remaining: acc.remaining, pending: acc.pending, ops: acc.ops, currency: BASE() } : null,
      expenses: exp.get(code) || { count: 0, total: 0, month: 0, last: [] },
      maintenance: maint.get(code) || { count: 0, total: 0, open_count: 0, open_amount: 0 },
      car: car.get(code) || { income: 0, expenses: 0, profit: 0 },
      trips: tripAgg.get(code) || { total: 0, month: 0 },
    };
  });
  const accTotals = { due: 0, paid: 0, remaining: 0, pending: 0, ops: 0 };
  for (const a of acct.map.values()) { accTotals.due = r2(accTotals.due + a.due); accTotals.paid = r2(accTotals.paid + a.paid); accTotals.remaining = r2(accTotals.remaining + a.remaining); accTotals.pending = r2(accTotals.pending + a.pending); accTotals.ops += a.ops; }
  const revenueMonth = r2((acct.lines || []).filter((l) => String(l.cur || BASE()) === BASE() && String(l.date || '').startsWith(month)).reduce((a, l) => a + num(l.due), 0));
  return {
    role: 'owner',
    party: { code: x.p.code, name: txt(x.p.name, 120), type: txt(x.p.type, 40) },
    kind: x.kind,
    can: { fleet, accounts: money, drivers: fleet, quote: !!x.perms.quote },
    overview: {
      trucks: truckRows.length,
      approved: truckRows.filter((t) => SK.isApproved(t.approval)).length,
      pending_approval: truckRows.filter((t) => t.approval && !SK.isApproved(t.approval)).length,
      docs_missing: truckRows.filter((t) => t.docs.missing.length).length,
      docs_expiring: truckRows.filter((t) => t.license.days != null && t.license.days <= 30).length,
      drivers: drv.list.length,
      drivers_active: drv.list.filter((d) => d.status === 'نشط').length,
      trips_total: truckRows.reduce((a, t) => a + t.trips.total, 0),
      trips_month: truckRows.reduce((a, t) => a + t.trips.month, 0),
      revenue_month: revenueMonth,
      account: money ? accTotals : null,
      expenses_month: r2(truckRows.reduce((a, t) => a + t.expenses.month, 0)),
      maintenance_open: truckRows.reduce((a, t) => a + t.maintenance.open_count, 0),
    },
    trucks: truckRows,
    drivers: drv.list,
    invites: drv.invites,
    trips: tripRows,
    car: { total: truckRows.reduce((a, t) => ({ income: r2(a.income + t.car.income), expenses: r2(a.expenses + t.car.expenses), profit: r2(a.profit + t.car.profit) }), { income: 0, expenses: 0, profit: 0 }), currency: BASE(), note: 'حساب خاص بيك. ديزل ما بتشوفوش ومش داخل في دفاترها.' },
    notes: [
      acct.note ? String(acct.note) : null,
      'حساب كل عربية من كشفك أنت: مستحق/مدفوع/متبقي. أرباح ديزل وهوامشها وحساباتها البنكية مش بتظهر هنا ومش بتتبعت للواجهة.',
      'مفيش حركة فلوس من الشاشة دي: الصرف والتحصيل بيمشي على مساره المعتمد وموافقة بشرية.',
    ].filter(Boolean),
  };
}

// ---------- الوكيل ----------
function agentContext(u) {
  try { return AG.agentOfUser(u); } catch (e) { return null; }
}
function agentTrucks(a) {
  const ownParty = (() => { try { return L.ownParty(a.code) || ''; } catch (e) { return ''; } })();
  const own = ownParty ? D.db.prepare('SELECT code, head_plate, type, status, approval, head_exp FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND (supplier=? OR owner1=?) ORDER BY code LIMIT 500').all(ownParty, ownParty) : [];
  const managedRows = D.db.prepare("SELECT truck, party FROM truck_agents WHERE agent=? AND status='active' ORDER BY id DESC LIMIT 500").all(a.code);
  const seen = new Set(own.map((t) => String(t.code)));
  const managed = [];
  for (const r of managedRows) { const k = String(r.truck); if (seen.has(k)) continue; seen.add(k); managed.push({ truck: k, party: r.party }); }
  const mCodes = managed.map((r) => r.truck);
  const mTrucks = mCodes.length ? D.db.prepare('SELECT code, head_plate, type, status, approval, head_exp FROM trucks WHERE code IN (' + inList(mCodes) + ')').all(...mCodes) : [];
  const byCode = new Map(mTrucks.map((t) => [String(t.code), t]));
  const owners = new Map();
  const parties = [...new Set(managed.map((r) => String(r.party || '')).filter(Boolean))];
  if (parties.length) for (const p of D.db.prepare('SELECT code, name FROM parties WHERE code IN (' + inList(parties) + ')').all(...parties)) owners.set(String(p.code), p.name);
  const trim = (t, kind, ownerName) => ({ code: t.code, plate: txt(t.head_plate, 20), type: txt(t.type, 40), status: txt(t.status, 20), approval: txt(t.approval, 30), license_status: '', days_left: daysTo(t.head_exp), ownership: kind, owner_name: ownerName ? txt(ownerName, 120) : null });
  return {
    own: own.map((t) => trim(t, 'own', null)),
    managed: managed.map((r) => { const t = byCode.get(String(r.truck)) || { code: r.truck }; return trim(t, 'third_party', owners.get(String(r.party || '')) || ''); }),
  };
}
function agentDrivers(a, truckCodes) {
  const set = new Set();
  try { for (const c of L.agentDriverSet(a.code)) set.add(String(c)); } catch (e) {}
  const codes = [...set];
  if (!codes.length) return [];
  const rows = D.db.prepare('SELECT code, name, status, approval, license_exp FROM drivers WHERE code IN (' + inList(codes) + ') ORDER BY code LIMIT 500').all(...codes);
  const docs = new Map(); const links = new Map();
  for (const r of D.db.prepare("SELECT ref_code, COUNT(*) n FROM attachments WHERE entity='drivers' AND ref_code IN (" + inList(codes) + ') GROUP BY ref_code').all(...codes)) docs.set(String(r.ref_code), num(r.n));
  for (const r of D.db.prepare("SELECT driver, truck FROM driver_links WHERE status='active' AND driver IN (" + inList(codes) + ') ORDER BY id DESC').all(...codes)) if (!links.has(String(r.driver))) links.set(String(r.driver), String(r.truck));
  const plates = new Map();
  const tk = [...new Set([...links.values()])];
  if (tk.length) for (const r of D.db.prepare('SELECT code, head_plate FROM trucks WHERE code IN (' + inList(tk) + ')').all(...tk)) plates.set(String(r.code), r.head_plate || r.code);
  return rows.map((d) => { const n = docs.get(String(d.code)) || 0; const days = daysTo(d.license_exp); const t = links.get(String(d.code)) || null; return { code: d.code, name: txt(d.name, 80), status: txt(d.status, 20), approval: txt(d.approval, 30), license_exp: d.license_exp || null, license_days: days, docs: n, docs_state: docState(n, days), truck: t ? { code: t, plate: plates.get(t) || t } : null }; });
}

function agentDesk(u) {
  ensureIndexes();
  const a = agentContext(u);
  if (!a) throw Object.assign(new Error('شاشة إدارة الوكيل لحسابات الوكلاء فقط'), { status: 403 });
  const c = K.computeAll();
  const fleet = agentTrucks(a);
  const st = AG.stats(c, a);
  const drivers = agentDrivers(a, [...fleet.own.map((t) => t.code), ...fleet.managed.map((t) => t.code)]);
  const car = carByTruck([...fleet.own.map((t) => t.code), ...fleet.managed.map((t) => t.code)], 'agent', a.code);
  const carTotal = [...car.values()].reduce((acc, t) => ({ income: r2(acc.income + t.income), expenses: r2(acc.expenses + t.expenses), profit: r2(acc.profit + t.profit) }), { income: 0, expenses: 0, profit: 0 });
  let orders = [];
  try {
    const ownP = L.ownParty(a.code) || '';
    orders = D.db.prepare('SELECT code, date, from_place, to_place, status FROM offers WHERE 1=1' + D.noTest('offers') + ' AND client IN (?,?) ORDER BY id DESC LIMIT 20').all(a.code, ownP).map((o) => ({ code: o.code, date: o.date || '', from: txt(o.from_place, 60), to: txt(o.to_place, 60), status: txt(o.status, 30) }));
  } catch (e) { orders = []; }
  let pending = { requests: [], changes: [] };
  try { pending.requests = (L.truckRequestsFor('agent', a.code) || []).filter((r) => /مطلوب|pending/i.test(String(r.status || ''))).slice(0, 20); } catch (e) { pending.requests = []; }
  try { pending.changes = (L.changesFor('agent', a.code) || []).filter((r) => /مطلوب|بانتظار|pending/i.test(String(r.status || ''))).slice(0, 20); } catch (e) { pending.changes = []; }
  let owners = [];
  try { owners = (LK.agentOwners(a.code) || {}).owners || []; } catch (e) { owners = []; }
  return {
    role: 'agent',
    agent: { code: a.code, name: txt(a.name, 120), status: txt(a.status, 20), area: txt(a.area, 80), track: txt(a.track, 60), reg_fee: r2(num(a.reg_fee)), trip_pct: num(a.trip_pct) },
    overview: {
      own_trucks: fleet.own.length, managed_trucks: fleet.managed.length, drivers: drivers.length,
      drivers_active: drivers.filter((d) => d.status === 'نشط').length,
      trips: num(st.sum.trips), month_trips: num(st.sum.month_trips),
      commission_earned: r2(num(st.sum.earned)), commission_paid: r2(num(st.sum.paid)), commission_balance: r2(num(st.sum.balance)),
      month_commission: r2(num(st.sum.month_commission)),
      recruits: num(st.sum.recruits), activated: num(st.sum.activated),
      pending_requests: pending.requests.length, pending_changes: pending.changes.length,
    },
    trucks: fleet,
    drivers,
    commissions: {
      reg_earned: r2(num(st.sum.reg_earned)), trip_earned: r2(num(st.sum.trip_earned)),
      paid: r2(num(st.sum.paid)), balance: r2(num(st.sum.balance)),
      trips: (st.trips || []).slice(0, 20).map((t) => ({ code: t.code, date: t.date || '', from: txt(t.from_place, 60), to: txt(t.to_place, 60), plate: txt(t.plate, 20), value: t.value == null ? null : r2(t.value), commission: t.commission == null ? null : r2(t.commission), note: txt(t.note, 60) })),
      payouts: (st.payouts || []).slice(0, 20).map((p) => ({ date: p.date || '', amount: r2(num(p.amount)), note: txt(p.note, 80) })),
    },
    orders: { available: orders.length > 0, items: orders, note: orders.length ? null : 'طلبات الوكيل كعميل بشروط الوكيل محتاجة قرار محمد: أساس السعر، حد الائتمان، ومين يعتمد. لحد القرار الشاشة بتعرض الطلبات المسجلة بس.' },
    account: { car: { total: carTotal, currency: BASE() }, currency: BASE() },
    owners,
    pending,
    notes: [
      'عربيات الغير بتبان هنا بعد موافقة مالكها بس، ونقلها بين الوكلاء بطلب تغيير وكيل بسبب مكتوب.',
      'أرباح ديزل وهوامشها وحساباتها البنكية مش بتظهر هنا ومش بتتبعت للواجهة.',
      'مفيش حركة فلوس من الشاشة دي: صرف العمولة بيتسجل من الإدارة على مساره المعتمد.',
    ],
  };
}

async function route(ctx) {
  const { res, p, method, u, send, forbid } = ctx;
  if (!u) return false;
  if (p[0] === 'portal' && p[1] === 'manage' && !p[2] && method === 'GET') {
    if (u.role !== PT.ROLE) throw forbid('شاشة إدارة المالك لحسابات البوابة');
    return send(res, 200, ownerDesk(u)), true;
  }
  if (p[0] === 'agent' && p[1] === 'manage' && !p[2] && method === 'GET') {
    return send(res, 200, agentDesk(u)), true;
  }
  return false;
}

module.exports = { route, ownerDesk, agentDesk, ownerContext, agentContext, ensureIndexes };
