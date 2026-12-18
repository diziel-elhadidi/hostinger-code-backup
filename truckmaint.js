'use strict';
// بند ١٩٧ — صيانة العربية بالكيلومترات.
// موديول مستقل: مابيقراش قاعدة ولا سيرفر. بياخد قراءات العداد وقواعد الصيانة ويرجّع المستحق والقادم والتنبيهات.
// التوصيل (وكيل النشر): بعد ما يتعمل جدول الصيانة والعداد، ابعته هنا:
//   build({ truck:'TR-1', current_km: 47500, reading_at: '2026-12-10',
//           rules: [{ kind:'تغيير زيت', every_km: 10000, last_km: 40000 }],
//           today:'2026-12-17', soon_km: 500, stale_days: 30 })
// النتيجة: { items:[{kind, every_km, last_km, next_due_km, remaining_km, status}], alerts, summary, stale }

const STATUS = { due: 'مستحقة', soon: 'قربت', ok: 'سليمة', unknown: 'مش محسوبة' };
const RANK = { due: 0, soon: 1, unknown: 2, ok: 3 };

function n(v) { const x = Number(v); return Number.isFinite(x) ? x : null; }
function txt(v) { return String(v == null ? '' : v).trim(); }
function dayDiff(a, b) {
  if (!a || !b) return null;
  const t1 = Date.parse(txt(a).slice(0, 10) + 'T00:00:00Z'), t2 = Date.parse(txt(b).slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
  return Math.round((t2 - t1) / 864e5);
}

// تسجيل صيانة من غير قراءة عداد مرفوض — ده شرط البند
function validateEntry(entry) {
  const e = entry || {};
  const km = n(e.km);
  if (km == null || km <= 0) return { ok: false, error: 'تسجيل الصيانة لازم يكون مع قراءة عداد (كم أكبر من صفر)' };
  if (e.date && !/^\d{4}-\d{2}-\d{2}$/.test(txt(e.date))) return { ok: false, error: 'تاريخ الصيانة لازم يكون بالشكل 2026-12-17' };
  if (!txt(e.kind)) return { ok: false, error: 'اكتب نوع الصيانة' };
  return { ok: true, entry: { kind: txt(e.kind), km, date: txt(e.date) || null, note: txt(e.note) || '' } };
}


// قراءات العداد من النقلات نفسها: odo_end بيتسجل عند «تم التسليم»، وodo_start عند «وصول للتحميل».
// الأدوات دي موجودة فعلًا في الشجرة (stages.js:75-76 وodo.js)، فمفيش داعي لجدول قراءات جديد للبداية.
function readingsFromOperations(operations) {
  const out = [];
  for (const o of operations || []) {
    const raw = (o && o.odo_end != null && Number(o.odo_end) > 0) ? o.odo_end : (o ? o.odo_start : null);
    const km = Number(raw);
    const at = txt(o && (o.delivery_date || o.start_date)).slice(0, 10);
    if (!Number.isFinite(km) || km <= 0) continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) continue;
    out.push({ km, at, op: txt(o && o.code) || null });
  }
  out.sort((a, b) => a.at.localeCompare(b.at) || a.km - b.km);
  return out;
}

function build(input) {
  const o = input || {};
  const today = txt(o.today) || new Date().toISOString().slice(0, 10);
  const soonKm = n(o.soon_km) == null ? 500 : n(o.soon_km);
  const staleDays = n(o.stale_days) == null ? 30 : n(o.stale_days);
  const rules = Array.isArray(o.rules) ? o.rules : [];

  // القراءة الحالية: الأحدث بين القراءة الممررة وآخر قراءة في السجل
  let currentKm = n(o.current_km);
  let readingAt = txt(o.reading_at) || null;
  let readings = Array.isArray(o.readings) ? o.readings.slice() : [];
  if (!readings.length && Array.isArray(o.operations)) readings = readingsFromOperations(o.operations);
  if (readings.length) {
    readings.sort((a, b) => String(txt(a.at)).localeCompare(String(txt(b.at))));
    const last = readings[readings.length - 1];
    const lk = n(last.km);
    if (lk != null && (currentKm == null || lk >= currentKm)) { currentKm = lk; readingAt = txt(last.at) || readingAt; }
  }

  const staleAge = readingAt ? dayDiff(readingAt, today) : null;
  const stale = staleAge == null ? true : staleAge > staleDays;

  const items = [];
  for (const r of rules) {
    const every = n(r.every_km);
    const kind = txt(r.kind) || 'صيانة';
    const last = n(r.last_km);
    if (!every || every <= 0) { items.push({ kind, every_km: null, last_km: last, next_due_km: null, remaining_km: null, status: 'unknown', reason: 'مفيش مسافة صيانة محددة' }); continue; }
    if (currentKm == null) { items.push({ kind, every_km: every, last_km: last, next_due_km: null, remaining_km: null, status: 'unknown', reason: 'مفيش قراءة عداد' }); continue; }
    const base = last != null && last >= 0 ? last : 0;
    const next = base + every;
    const remaining = next - currentKm;
    const status = remaining <= 0 ? 'due' : remaining <= soonKm ? 'soon' : 'ok';
    items.push({ kind, every_km: every, last_km: last, next_due_km: next, remaining_km: remaining, status, reason: status === 'due' ? 'فاتت بـ ' + Math.abs(remaining) + ' كم' : null });
  }
  items.sort((a, b) => (RANK[a.status] - RANK[b.status]) || ((a.remaining_km == null ? 1e12 : a.remaining_km) - (b.remaining_km == null ? 1e12 : b.remaining_km)));

  const summary = { due: 0, soon: 0, ok: 0, unknown: 0 };
  for (const it of items) summary[it.status]++;

  const alerts = [];
  for (const it of items) {
    if (it.status === 'due') alerts.push({ level: 'red', kind: it.kind, text: 'صيانة «' + it.kind + '» مستحقة — فاتت بـ ' + Math.abs(it.remaining_km) + ' كم' });
    else if (it.status === 'soon') alerts.push({ level: 'amber', kind: it.kind, text: 'صيانة «' + it.kind + '» بعد ' + it.remaining_km + ' كم' });
  }
  if (currentKm == null) alerts.push({ level: 'grey', kind: 'عداد', text: 'مفيش قراءة عداد للعربية — الصيانة مش محسوبة' });
  else if (stale) alerts.push({ level: 'amber', kind: 'عداد', text: readingAt ? 'آخر قراءة عداد من ' + staleAge + ' يوم' : 'مفيش تاريخ لآخر قراءة عداد' });

  return {
    truck: txt(o.truck) || null, today, current_km: currentKm, reading_at: readingAt, reading_age_days: staleAge,
    stale, soon_km: soonKm, stale_days: staleDays, items, alerts, summary, count: items.length
  };
}

// ===================== طبقة التوصيل: الجدول والمسار =====================
// الجدول بيتعمل لوحده أول استخدام — مفيش أي تعديل مطلوب في db.js.
const TZ = 'Africa/Cairo';
const STAFF = ['admin', 'ops_mgr', 'executive', 'operations', 'data'];   // الإدارة والتشغيل ومسؤول الأسطول
const DDL = [
  "CREATE TABLE IF NOT EXISTS truck_maintenance (id INTEGER PRIMARY KEY AUTOINCREMENT, truck_code TEXT NOT NULL, kind TEXT NOT NULL, every_km REAL, km REAL NOT NULL, done_at TEXT, note TEXT, created_by TEXT, created_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_truck_maint ON truck_maintenance(truck_code, kind, km)"
];

function cairoToday(d) {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d || new Date());
  } catch (e) { return new Date().toISOString().slice(0, 10); }
}

let _D = null;
function store() { if (!_D) { _D = require('./db'); ensureTable(_D); } return _D; }
function ensureTable(D) { for (const q of DDL) { try { D.db.exec(q); } catch (e) { if (!/already exists/i.test(String(e && e.message))) console.error('truckmaint DDL:', e.message); } } }

// قواعد الصيانة = آخر صف لكل نوع (الأعلى في العداد، ولو متساوي الأحدث إدخالًا)
function rulesFrom(rows) {
  const last = new Map();
  for (const r of rows || []) {
    const k = txt(r.kind); if (!k) continue;
    const cur = last.get(k);
    const a = n(r.km) || 0, b = cur ? (n(cur.km) || 0) : -1;
    if (!cur || a > b || (a === b && (n(r.id) || 0) >= (n(cur.id) || 0))) last.set(k, r);
  }
  return [...last.values()].map((r) => ({ kind: txt(r.kind), every_km: n(r.every_km), last_km: n(r.km) }));
}

// عرض من بيانات جاهزة — نفس اللي المسار بيرجّعه، وبيتختبر من غير قاعدة بيانات
function viewFrom(data, opts) {
  const o = opts || {};
  const d = data || {};
  const out = build({
    truck: d.truck, current_km: d.current_km, reading_at: d.reading_at,
    readings: d.readings, operations: d.operations,
    rules: rulesFrom(d.rows), today: o.today || cairoToday(),
    soon_km: o.soon_km, stale_days: o.stale_days
  });
  out.log = (d.rows || []).slice().sort((x, y) => (n(y.km) || 0) - (n(x.km) || 0)).slice(0, 20);
  return out;
}

// قراءة البيانات من القاعدة (نفس أعمدة الشجرة: trucks.code و operations.truck و odo_start/odo_end)
function dataFor(D, code) {
  const one = (sql, ...args) => { try { return D.db.prepare(sql).all(...args); } catch (e) { return []; } };
  const rows = one('SELECT * FROM truck_maintenance WHERE truck_code=? ORDER BY km ASC, id ASC', code);
  const operations = one('SELECT code, truck, status, odo_start, odo_end, delivery_date, start_date FROM operations WHERE truck=?', code);
  return { truck: code, rows, operations };
}

async function route(c) {
  const { p, method, u, send, readBody, bad } = c;
  if (!p || p[0] !== 'maint') return false;                 // /api/maint/<code> — مسار مستقل، مفيش تصادم مع /api/trucks
  if (!u) throw bad('سجّل الدخول الأول');
  if (!STAFF.includes(u.role)) throw bad('صيانة العربيات للإدارة والتشغيل ومسؤول الأسطول');
  const code = txt(p[1]);
  if (!code) throw bad('اكتب كود العربية');
  if (p[2]) return false;
  const D = store();
  if (method === 'GET') { send(c.res, 200, viewFrom(dataFor(D, code))); return true; }
  if (method === 'POST') {
    const b = (await readBody(c.req)) || {};
    const v = validateEntry(b);
    if (!v.ok) throw bad(v.error);
    const prev = rulesFrom(dataFor(D, code).rows).find((r) => r.kind === v.entry.kind);
    const every = n(b.every_km) != null ? n(b.every_km) : (prev ? prev.every_km : null);
    D.db.prepare('INSERT INTO truck_maintenance(truck_code,kind,every_km,km,done_at,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?)')
      .run(code, v.entry.kind, every, v.entry.km, v.entry.date, v.entry.note, u.username || '-', new Date().toISOString());
    try { D.audit(u.username, 'truck_maintenance', 'trucks', code, { kind: v.entry.kind, km: v.entry.km }); } catch (e) { }
    send(c.res, 200, viewFrom(dataFor(D, code)));
    return true;
  }
  return false;
}

module.exports = { build, validateEntry, readingsFromOperations, STATUS, rulesFrom, viewFrom, dataFor, ensureTable, cairoToday, route };

