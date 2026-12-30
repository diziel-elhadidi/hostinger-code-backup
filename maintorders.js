'use strict';
// ============================================================================
// maintorders.js — UJ-MT-03 (2026-12-20): أمر صيانة.
// المشكلة: الموجود truckmaint.js بيسجل صيانة بالكيلومترات (تاريخ فقط)، مفيش «أمر صيانة»
//   له مسار: يتفتح على عربية → يتنفذ عند ورشة → تكلفته تتعتمد → يتقفل.
// الحل: كيان مستقل maint_orders + مسارحالة، والاعتماد المالي بشرط بشري (دور مالي، ومش اللي فتح الأمر).
//   مفيش أي قيد مالي تلقائي: عند القفل بنرجّع «المصروف المقترح» والمحاسب بيسجله بنفسه.
//   القفل بينادي truckmaint.log عشان تاريخ الصيانة بالكيلومترات يفضل مصدر واحد.
//   GET  /api/maint-orders?status=&truck=      قايمة أوامر الصيانة
//   GET  /api/maint-orders/report              تقرير: تكلفة لكل عربية + متوسط زمن القفل + الأنواع
//   GET  /api/maint-orders/:code               أمر واحد + سجله
//   POST /api/maint-orders                     فتح أمر { truck, kind, description?, vendor?, odometer_km?, opened_at? }
//   POST /api/maint-orders/:code/start|submit|approve|cancel
// ============================================================================
const D = require('./db');
const K = require('./compute');

const OPEN = ['مفتوح', 'قيد التنفيذ', 'بانتظار الاعتماد'];
const ALL = OPEN.concat(['منتهي', 'ملغي']);
const MONEY_ROLES = ['admin', 'executive', 'fin_mgr', 'acc_mgr', 'accountant'];   // مين يعتمد تكلفة الصيانة
const WRITE_ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'fleet_mgr', 'fleet_data', 'accountant', 'fin_mgr', 'acc_mgr'];
const READ_ROLES = WRITE_ROLES.concat(['reviewer', 'reports', 'data']);
// UJ-MT-03 (٣٠ ديسمبر ٢٠٢٦): الطرف (مالك/وكيل) بيفتح أمر صيانة على عربيته هو بس، والاعتماد المالي يفضل للموظف.
const PARTY_ROLES = ['portal', 'agent'];
const TRUCK_IN_MAINT = 'في صيانة';   // meta.js: truck_status
function partySide(u) {
  if (!u) return null;
  if (u.role === 'agent') return { side: 'agent', code: u.party };
  if (u.role !== 'portal') return null;
  let type = '';
  try { const r = D.db.prepare('SELECT type FROM parties WHERE code=?').get(String(u.party || '')); type = String((r && r.type) || ''); } catch (e) {}
  return { side: (type.indexOf('وكيل') >= 0) ? 'agent' : 'owner', code: u.party };
}
function myTrucks(u) {
  const s = partySide(u); if (!s || !s.code) return [];
  try { return (require('./caracct').trucksOf(s.side, s.code) || []).map(String); } catch (e) { return []; }
}
function partyOwns(u, truck) { return myTrucks(u).indexOf(String(truck || '')) >= 0; }
function settingVal(k) { try { const r = D.db.prepare('SELECT value FROM settings WHERE key=?').get(String(k)); return r ? r.value : null; } catch (e) { return null; } }
function receiptRequired() { const v = settingVal('maint_order_receipt_required'); return v == null ? true : !(String(v) === 'لا' || String(v) === 'off' || String(v) === '0'); }
function setTruckMaint(truck, orderCode, u) {
  try {
    const t = D.db.prepare('SELECT status FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND code=?').get(String(truck || ''));
    if (!t) return;
    const prev = String(t.status || '');
    if (prev === TRUCK_IN_MAINT) return;
    D.db.prepare('UPDATE maint_orders SET truck_status_before=? WHERE code=?').run(prev, String(orderCode));
    D.update('trucks', truck, { status: TRUCK_IN_MAINT }, (u && u.username) || 'system');
  } catch (e) { console.error('[swallow-fixed] maintorders.setTruckMaint —', e && e.message); }
}
function clearTruckMaint(r, u) {
  try {
    if (!r || !r.truck) return;
    D.update('trucks', r.truck, { status: String(r.truck_status_before || 'متاحة') }, (u && u.username) || 'system');
  } catch (e) { console.error('[swallow-fixed] maintorders.clearTruckMaint —', e && e.message); }
}


D.db.exec(`CREATE TABLE IF NOT EXISTS maint_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  truck TEXT NOT NULL,
  kind TEXT NOT NULL,
  description TEXT,
  vendor TEXT,
  vendor_name TEXT,
  odometer_km REAL,
  parts_cost REAL DEFAULT 0,
  labor_cost REAL DEFAULT 0,
  other_cost REAL DEFAULT 0,
  total_cost REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'مفتوح',
  opened_at TEXT,
  opened_by TEXT,
  started_at TEXT,
  submitted_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  closed_at TEXT,
  cancel_reason TEXT,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS maint_orders_truck ON maint_orders(truck, status)');
// UJ-DISP-11-3 (٢١ ديسمبر): أمر الصيانة بيتفتح من الحادث/العطل نفسه — العمود بيربط الاتنين
try { if (!D.db.prepare('PRAGMA table_info(maint_orders)').all().some((c) => c.name === 'incident')) D.db.exec('ALTER TABLE maint_orders ADD COLUMN incident TEXT'); } catch (e) {
    console.error('[swallow-fixed] maintorders.js:52 — الكتابة فشلت:', e && e.message);
}

// UJ-MT-03 (٣٠ ديسمبر ٢٠٢٦): الإيصال اللي بيقفل الأمر، وحالة العربية قبل الأمر عشان ترجع زي ما كانت.
try { if (!D.db.prepare('PRAGMA table_info(maint_orders)').all().some((c) => c.name === 'receipt_doc')) D.db.exec('ALTER TABLE maint_orders ADD COLUMN receipt_doc TEXT'); } catch (e) {
    console.error('[swallow-fixed] maintorders.js:receipt_doc — الكتابة فشلت:', e && e.message);
}
try { if (!D.db.prepare('PRAGMA table_info(maint_orders)').all().some((c) => c.name === 'truck_status_before')) D.db.exec('ALTER TABLE maint_orders ADD COLUMN truck_status_before TEXT'); } catch (e) {
    console.error('[swallow-fixed] maintorders.js:truck_status_before — الكتابة فشلت:', e && e.message);
}
D.db.exec(`CREATE TABLE IF NOT EXISTS maint_order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, at TEXT NOT NULL,
  kind TEXT NOT NULL, from_status TEXT, to_status TEXT, note TEXT, by TEXT, by_name TEXT
)`);

const num = (v) => { if (v === '' || v == null) return 0; const n = Number(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, '')); return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN; };
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 400);
const today = () => K.todayISO();
const who = (u) => (u && (u.name || u.username)) || '';
const err = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };

function nextCode() {
  const r = D.db.prepare("SELECT code FROM maint_orders WHERE code LIKE 'MO-%' ORDER BY id DESC LIMIT 1").get();
  const n = r ? (parseInt(String(r.code).slice(3), 10) || 0) + 1 : 1;
  return 'MO-' + String(n).padStart(4, '0');
}
function truckExists(code) {
  try { return !!D.db.prepare('SELECT 1 FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND code=?').get(String(code || '')); } catch (e) { return false; }
}
function log(code, kind, from, to, note, u) {
  D.db.prepare('INSERT INTO maint_order_events(code,at,kind,from_status,to_status,note,by,by_name) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, D.now(), kind, from || null, to || null, note || null, (u && u.username) || 'system', who(u) || 'النظام');
}
function get(code) { return D.db.prepare('SELECT * FROM maint_orders WHERE code=?').get(String(code || '')) || null; }
function events(code) { return D.db.prepare('SELECT * FROM maint_order_events WHERE code=? ORDER BY id').all(String(code || '')); }

function create(b, u) {
  const truck = clip(b && b.truck, 40);
  if (!truck) throw err('اكتب كود العربية');
  if (!truckExists(truck)) throw err('العربية ' + truck + ' مش موجودة في الأسطول');
  if (PARTY_ROLES.includes(u && u.role) && !partyOwns(u, truck)) throw forbid('أمر الصيانة على عربياتك بس');
  const kind = clip(b && b.kind, 80);
  if (!kind) throw err('اكتب نوع الصيانة');
  const code = nextCode();
  const parts = num(b && b.parts_cost), labor = num(b && b.labor_cost), other = num(b && b.other_cost);
  for (const [k, v] of [['قطع الغيار', parts], ['المصنعية', labor], ['مصاريف أخرى', other]]) if (!Number.isFinite(v) || v < 0) throw err('تكلفة ' + k + ' غير صحيحة');
  const total = Math.round((parts + labor + other) * 100) / 100;
  const opened = clip(b && b.opened_at, 10) || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opened)) throw err('تاريخ فتح الأمر لازم يكون YYYY-MM-DD');
  D.db.prepare(`INSERT INTO maint_orders(code,truck,kind,description,vendor,vendor_name,odometer_km,parts_cost,labor_cost,other_cost,total_cost,status,opened_at,opened_by,note,created_at,updated_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(code, truck, kind, clip(b && b.description, 500) || null,
    clip(b && b.vendor, 40) || null, clip(b && b.vendor_name, 120) || null,
    (b && b.odometer_km != null && b.odometer_km !== '') ? num(b.odometer_km) : null,
    parts, labor, other, total, 'مفتوح', opened, (u && u.username) || null, clip(b && b.note, 400) || null, D.now(), D.now());
  log(code, 'open', null, 'مفتوح', clip(b && b.description, 200), u);
  setTruckMaint(truck, code, u);
  try { D.audit((u && u.username) || 'system', 'maint_order_open', 'trucks', truck, { code, kind, total }); } catch (e) { }
  return get(code);
}

// UJ-DISP-11-3: العربية اتخبطت أو اتعطلت — أمر الصيانة بيتفتح من الحادث، والعربية بتتجاب منه
// (من النقلة المرتبطة، أو من لوحة العربية، أو تتحدد بإيد). مفيش أمر مكرر مفتوح على نفس الحادث.
function fromIncident(incidentCode, b, u) {
  const code = clip(incidentCode, 40);
  let inc = null; try { inc = D.db.prepare('SELECT * FROM incidents WHERE code=?').get(code) || null; } catch (e) { inc = null; }
  if (!inc) throw nf('الحادث غير موجود');
  let truck = clip(b && b.truck, 40);
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  if (!truck && inc.operation) { try { const o = D.db.prepare('SELECT truck FROM operations WHERE code=?').get(String(inc.operation)); truck = clip(o && o.truck, 40); } catch (e) {} }
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  if (!truck && inc.plate) { try { const t = D.db.prepare('SELECT code FROM trucks WHERE head_plate=?').get(String(inc.plate)); truck = clip(t && t.code, 40); } catch (e) {} }
  if (!truck) throw err('حدد العربية — الحادث مش مربوط بعربية ولا بنقلة');
  if (!truckExists(truck)) throw err('العربية ' + truck + ' مش موجودة في الأسطول');
  const open = D.db.prepare("SELECT code FROM maint_orders WHERE incident=? AND status IN ('مفتوح','قيد التنفيذ','بانتظار الاعتماد') ORDER BY id DESC LIMIT 1").get(code);
  if (open) throw err('فيه أمر صيانة مفتوح على الحادث ده (' + open.code + ')');
  const kind = clip(b && b.kind, 80) || (String(inc.type || '') === 'حادث' ? 'حادث' : 'عطل');
  const desc = clip(b && b.description, 500) || [inc.title, inc.details].filter(Boolean).join(' — ').slice(0, 500) || ('حادث ' + code);
  const order = create(Object.assign({}, b, { truck, kind, description: desc, opened_at: clip(inc.date, 10) || undefined }), u);
  D.db.prepare('UPDATE maint_orders SET incident=? WHERE code=?').run(code, order.code);
  log(order.code, 'from_incident', null, 'مفتوح', code, u);
  try { D.audit((u && u.username) || 'system', 'maint_order_from_incident', 'incidents', code, { order: order.code, truck }); } catch (e) { }
  return Object.assign({}, get(order.code), { incident: code });
}

// مدة توقف العربية على الأمر: من فتحه لحد قفله (أو لحد دلوقتي لو لسه مفتوح)
function downtimeHours(r) {
  if (!r || !r.opened_at) return null;
  const from = Date.parse(String(r.opened_at).length === 10 ? r.opened_at + 'T00:00:00Z' : r.opened_at);
  const to = r.closed_at ? Date.parse(String(r.closed_at).length === 10 ? r.closed_at + 'T00:00:00Z' : r.closed_at) : Date.now();
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from) return null;
  return Math.round(((to - from) / 3600000) * 10) / 10;
}

function move(code, action, b, u) {
  const r = get(code); if (!r) throw nf('أمر الصيانة غير موجود');
  const from = String(r.status || '');
  if (PARTY_ROLES.includes(u && u.role)) {
    if (action === 'approve') throw forbid('اعتماد تكلفة الصيانة للحسابات والإدارة');
    if (!partyOwns(u, r.truck)) throw forbid('أمر الصيانة على عربياتك بس');
  }
  if (!OPEN.includes(from)) throw err('الأمر ' + r.code + ' حالته «' + from + '» — مقفول ومايتحركش');
  if (action === 'start') {
    if (from !== 'مفتوح') throw err('الأمر بدأ خلاص');
    D.db.prepare("UPDATE maint_orders SET status='قيد التنفيذ', started_at=?, updated_at=? WHERE code=?").run(D.now(), D.now(), r.code);
    log(r.code, 'start', from, 'قيد التنفيذ', clip(b && b.note, 200), u); return get(r.code);
  }
  if (action === 'submit') {
    if (from !== 'قيد التنفيذ' && from !== 'مفتوح') throw err('الأمر مش في حالة تسمح بالتقديم للاعتماد');
    const parts = (b && b.parts_cost != null && b.parts_cost !== '') ? num(b.parts_cost) : Number(r.parts_cost) || 0;
    const labor = (b && b.labor_cost != null && b.labor_cost !== '') ? num(b.labor_cost) : Number(r.labor_cost) || 0;
    const other = (b && b.other_cost != null && b.other_cost !== '') ? num(b.other_cost) : Number(r.other_cost) || 0;
    for (const [k, v] of [['قطع الغيار', parts], ['المصنعية', labor], ['مصاريف أخرى', other]]) if (!Number.isFinite(v) || v < 0) throw err('تكلفة ' + k + ' غير صحيحة');
    const total = Math.round((parts + labor + other) * 100) / 100;
    if (total <= 0) throw err('التكلفة الإجمالية لازم تكون أكبر من صفر قبل التقديم للاعتماد');
    const receipt = clip(b && b.receipt_doc, 120) || r.receipt_doc || null;
    D.db.prepare("UPDATE maint_orders SET status='بانتظار الاعتماد', parts_cost=?, labor_cost=?, other_cost=?, total_cost=?, receipt_doc=?, submitted_at=?, updated_at=? WHERE code=?")
      .run(parts, labor, other, total, receipt, D.now(), D.now(), r.code);
    log(r.code, 'submit', from, 'بانتظار الاعتماد', 'الإجمالي ' + total, u); return get(r.code);
  }
  if (action === 'approve') {
    if (from !== 'بانتظار الاعتماد') throw err('الأمر مااتقدمش للاعتماد — قدّمه الأول بتكلفته');
    if (!u || !MONEY_ROLES.includes(u.role)) throw forbid('اعتماد تكلفة الصيانة للحسابات والإدارة');
    if (String(r.opened_by || '') === String(u.username || '')) throw forbid('اللي فتح أمر الصيانة مايعتمدش تكلفته بنفسه');
    if (receiptRequired() && !String(r.receipt_doc || '').trim()) throw err('أمر الصيانة مايتقفلش من غير إيصال — ارفع الإيصال في (receipt_doc) الأول');
    const at = D.now();
    D.db.prepare("UPDATE maint_orders SET status='منتهي', approved_by=?, approved_at=?, closed_at=?, updated_at=? WHERE code=?").run(u.username, at, at, at, r.code);
    clearTruckMaint(r, u);
    log(r.code, 'approve', from, 'منتهي', 'اعتماد تكلفة ' + (r.total_cost || 0), u);
    // تاريخ الصيانة بالكيلومترات: مصدر واحد (truckmaint) — لو النوع معروف والعداد متسجل
    let maint_row = null;
    try {
      const TM = require('./truckmaint');
      const iv = TM.intervals() || {};
      if (r.kind && (r.kind in iv) && Number(r.odometer_km) > 0) maint_row = TM.log({ truck: r.truck, kind: r.kind, at_km: Number(r.odometer_km), at_date: String(at).slice(0, 10), cost: Number(r.total_cost) || null, note: 'أمر صيانة ' + r.code }, u.username);
    } catch (e) { maint_row = null; }
    try { D.audit(u.username, 'maint_order_approve', 'trucks', r.truck, { code: r.code, total: r.total_cost }); } catch (e) { }
    // مفيش قيد مالي تلقائي: المصروف المقترح للمحاسب
    return Object.assign(get(r.code), { maint_row, suggested_expense: { category: 'صيانة', truck: r.truck, amount: Number(r.total_cost) || 0, details: 'أمر صيانة ' + r.code + ' — ' + r.kind, requires_human_post: true } });
  }
  if (action === 'cancel') {
    const why = clip(b && b.reason, 300);
    if (!why) throw err('اكتب سبب إلغاء أمر الصيانة');
    D.db.prepare("UPDATE maint_orders SET status='ملغي', cancel_reason=?, closed_at=?, updated_at=? WHERE code=?").run(why, D.now(), D.now(), r.code);
    clearTruckMaint(r, u);
    log(r.code, 'cancel', from, 'ملغي', why, u);
    try { D.audit((u && u.username) || 'system', 'maint_order_cancel', 'trucks', r.truck, { code: r.code, reason: why }); } catch (e) { }
    return get(r.code);
  }
  throw nf('إجراء غير معروف: ' + action);
}

function list(q) {
  const o = q || {};
  let rows = D.db.prepare('SELECT * FROM maint_orders ORDER BY id DESC LIMIT 500').all();
  if (o.status) rows = rows.filter((r) => r.status === o.status);
  if (o.truck) rows = rows.filter((r) => String(r.truck) === String(o.truck));
  if (o.open) rows = rows.filter((r) => OPEN.includes(String(r.status)));
  return rows;
}

// يوم/ثانية القاهرة لأي ختم وقت — عشان نقارن يوم الفتح (يوم قاهرة) بختم الاعتماد (UTC)
function cairoDaySec(v) {
  const d = new Date(v);
  if (!Number.isFinite(d.getTime())) return null;
  try {
    const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d).reduce((a, x) => (a[x.type] = x.value, a), {});
    return { day: p.year + '-' + p.month + '-' + p.day, sec: ((+p.hour % 24) * 3600) + (+p.minute * 60) + (+p.second) };
  } catch (e) { return null; }
}
function daysBetween(a, b) {
  const A = Date.parse(String(a).slice(0, 10) + 'T00:00:00Z'), B = Date.parse(String(b).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(A) || !Number.isFinite(B)) return 0;
  return Math.round((B - A) / 86400000);
}

// تقرير: تكلفة لكل عربية، متوسط زمن القفل (من الفتح للاعتماد)، والأنواع الأكثر
function report(q) {
  const o = q || {};
  const from = clip(o.from, 10), to = clip(o.to, 10);
  const rows = D.db.prepare('SELECT * FROM maint_orders').all().filter((r) => {
    const d = String(r.opened_at || r.created_at || '').slice(0, 10);
    return (!from || d >= from) && (!to || d <= to);
  });
  const byTruck = {}, byKind = {};
  let cost = 0, closed = 0, open = 0, hours = 0, hoursN = 0;
  for (const r of rows) {
    const t = byTruck[r.truck] || (byTruck[r.truck] = { truck: r.truck, orders: 0, open: 0, cost: 0 });
    t.orders++;
    if (OPEN.includes(String(r.status))) { t.open++; open++; } else if (r.status === 'منتهي') { closed++; t.cost = Math.round((t.cost + (Number(r.total_cost) || 0)) * 100) / 100; cost = Math.round((cost + (Number(r.total_cost) || 0)) * 100) / 100; }
    if (r.status === 'منتهي' && r.approved_at && r.opened_at) {
      // 2026-12-21: opened_at يوم قاهرة ('YYYY-MM-DD') وapproved_at ختم UTC — الطرح المباشر بينهم
      // بيدي ساعات سالبة لأي اعتماد بين ١٠ م و١٢ م UTC (١٢–٢ ص القاهرة)، فالمؤشر كان null.
      // بنحوّل الاعتماد ليوم/ثانية القاهرة ونقيس من منتصف يوم الفتح.
      const cp = cairoDaySec(r.approved_at);
      const open = String(r.opened_at).slice(0, 10);
      const h = cp ? ((daysBetween(open, cp.day) * 86400) + cp.sec) / 3600 : NaN;
      if (Number.isFinite(h) && h >= 0) { hours += h; hoursN++; }
    }
    if (r.status === 'منتهي') { const k = byKind[r.kind] || (byKind[r.kind] = { kind: r.kind, n: 0, cost: 0 }); k.n++; k.cost = Math.round((k.cost + (Number(r.total_cost) || 0)) * 100) / 100; }
  }
  return {
    from: from || null, to: to || null, orders: rows.length, open, closed,
    cost_total: Math.round(cost * 100) / 100,
    avg_hours_to_approve: hoursN ? Math.round((hours / hoursN) * 10) / 10 : null,
    by_truck: Object.values(byTruck).sort((a, b) => b.cost - a.cost || b.orders - a.orders),
    by_kind: Object.values(byKind).sort((a, b) => b.n - a.n),
  };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'maint-orders') return false;
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (!READ_ROLES.includes(u.role) && !PARTY_ROLES.includes(u.role)) throw forbid('أوامر الصيانة للتشغيل والأسطول والحسابات والإدارة');
  if (method === 'GET' && p[1] === 'report') { send(ctx.res, 200, report(Object.fromEntries((ctx.url && ctx.url.searchParams) || []))); return true; }
  if (method === 'GET' && !p[1]) {
    const q = ctx.url && ctx.url.searchParams;
    let rows = list({ status: q && q.get('status'), truck: q && q.get('truck'), open: q && q.get('open') === '1' });
    if (partySide(u)) { const mine = myTrucks(u); rows = rows.filter((r) => mine.indexOf(String(r.truck)) >= 0); }
    send(ctx.res, 200, { rows });
    return true;
  }
  if (method === 'GET' && p[1]) { const r = get(decodeURIComponent(p[1])); if (!r) throw nf('أمر الصيانة غير موجود'); send(ctx.res, 200, Object.assign(r, { events: events(r.code), downtime_hours: downtimeHours(r) })); return true; }
  if (method === 'POST' && p[1] === 'from-incident' && p[2]) {   // UJ-DISP-11-3: أمر صيانة من الحادث
    if (!WRITE_ROLES.includes(u.role)) throw forbid('فتح أمر صيانة للتشغيل والأسطول');
    send(ctx.res, 200, fromIncident(decodeURIComponent(p[2]), await readBody(ctx.req), u)); return true;
  }
  if (method === 'POST' && !p[1]) {
    if (!WRITE_ROLES.includes(u.role) && !PARTY_ROLES.includes(u.role)) throw forbid('فتح أمر صيانة للتشغيل والأسطول');
    send(ctx.res, 200, create(await readBody(ctx.req), u)); return true;
  }
  if (method === 'POST' && p[1] && p[2]) {
    if (!WRITE_ROLES.includes(u.role) && !PARTY_ROLES.includes(u.role)) throw forbid('تحريك أمر صيانة للتشغيل والأسطول');
    send(ctx.res, 200, move(decodeURIComponent(p[1]), String(p[2]), await readBody(ctx.req), u)); return true;
  }
  return false;
}

module.exports = { create, fromIncident, downtimeHours, move, get, list, report, events, nextCode, OPEN, ALL, MONEY_ROLES, route, partySide, myTrucks, partyOwns, receiptRequired, setTruckMaint, clearTruckMaint, PARTY_ROLES };
