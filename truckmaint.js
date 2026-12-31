'use strict';
// ============================================================================
// truckmaint.js — صيانة العربية بالكيلومترات (FM-33 · بند ١٩٧ — ١٨ ديسمبر ٢٠٢٦)
// الفكرة: كل نوع صيانة له مسافة دورية (كم)، والعداد هو اللي بيقول إمتى العربية مستحقة.
//   العداد = آخر قراءة عدّاد مسجلة في نقلات العربية (operations.odo_end).
//   آخر صيانة = آخر صف مسجل لنفس النوع، ومنها next_km = at_km + الدورية.
// كل المسافات إعدادات من الشاشة (settings.maint_intervals) — مفيش رقم مدفون في الكود.
//   GET  /api/truck-maint/<كود العربية>   حالة كل نوع صيانة: آخر صيانة، العداد الحالي، الباقي، مستحقة؟
//   POST /api/truck-maint { truck, kind, at_km, at_date?, note?, cost? }   تسجيل صيانة
// ============================================================================
const D = require('./db');
const PS = require('./permscope');   // PERMS-17: حدود وصول صاحب العربية (UJ-MT-01/02/04)

D.db.exec(`CREATE TABLE IF NOT EXISTS truck_maint (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  truck TEXT NOT NULL,
  kind TEXT NOT NULL,
  at_km REAL,
  at_date TEXT,
  next_km REAL,
  interval_km REAL,
  note TEXT,
  cost REAL,
  by TEXT,
  created_at TEXT NOT NULL)`);
D.db.exec('CREATE INDEX IF NOT EXISTS truck_maint_truck ON truck_maint(truck, kind)');

const DEFAULT_INTERVALS = { 'زيت وفلاتر': 10000, 'فرامل': 20000, 'إطارات': 40000, 'صيانة دورية': 20000 };

function intervals() {
  try { const v = (D.getSettings() || {}).maint_intervals; if (v && typeof v === 'object' && Object.keys(v).length) return v; } catch (e) {}
  return DEFAULT_INTERVALS;
}

// عداد العربية: آخر قراءة عدّاد في نقلاتها (بالتاريخ، وبعدين بالأحدث تسجيلًا)
function odoOf(truck) {
  try {
    const r = D.db.prepare(`SELECT odo_end FROM operations WHERE truck=? AND odo_end IS NOT NULL
      ORDER BY COALESCE(delivery_date, start_date, created_at) DESC, id DESC LIMIT 1`).get(String(truck || ''));
    return r && r.odo_end != null ? +r.odo_end : null;
  } catch (e) { return null; }
}

function lastOf(truck, kind) {
  try { return D.db.prepare('SELECT * FROM truck_maint WHERE truck=? AND kind=? ORDER BY COALESCE(at_km,0) DESC, id DESC LIMIT 1').get(String(truck || ''), String(kind || '')) || null; } catch (e) { return null; }
}

// حالة الصيانة لعربية واحدة
function status(truck) {
  const code = String(truck || '').trim();
  const odo = odoOf(code), iv = intervals(), rows = [];
  for (const [kind, km] of Object.entries(iv)) {
    const last = lastOf(code, kind);
    const next = last && last.next_km != null ? +last.next_km : null;
    const remaining = (next != null && odo != null) ? Math.round((next - odo) * 10) / 10 : null;
    rows.push({ kind, interval_km: +km, last_km: last && last.at_km != null ? +last.at_km : null, last_date: last ? last.at_date : null,
      next_km: next, remaining_km: remaining, due: remaining != null ? remaining <= 0 : false, never: !last });
  }
  rows.sort((a, b) => (b.due ? 1 : 0) - (a.due ? 1 : 0) || (a.remaining_km == null ? 1e9 : a.remaining_km) - (b.remaining_km == null ? 1e9 : b.remaining_km));
  return { truck: code, odo_km: odo, items: rows, due: rows.filter(r => r.due).map(r => r.kind) };
}

// تسجيل صيانة: at_km هو عدّاد العربية وقت الصيانة
function log(b, by) {
  const truck = String((b && b.truck) || '').trim();
  const kind = String((b && b.kind) || '').trim();
  if (!truck) throw bad('اكتب كود العربية');
  if (!kind) throw bad('اختار نوع الصيانة');
  const iv = intervals();
  if (!(kind in iv)) throw bad('نوع صيانة غير معروف: ' + kind + ' — المتاح: ' + Object.keys(iv).join(' · '));
  const atKm = (b.at_km == null || b.at_km === '') ? odoOf(truck) : +b.at_km;
  if (!(atKm > 0)) throw bad('اكتب عدّاد الشاحنة وقت الصيانة (كم) — لا توجد قراءة عدّاد مسجلة على نقلاتها');
  const last = lastOf(truck, kind);
  if (last && last.at_km != null && atKm < +last.at_km) throw bad(`العداد (${atKm}) أقل من آخر صيانة مسجلة (${last.at_km}) — راجع القراءة`);
  const interval = +iv[kind], next = Math.round((atKm + interval) * 10) / 10;
  const atDate = String((b && b.at_date) || '').slice(0, 10) || D.now().slice(0, 10);
  const cost = (b && b.cost != null && b.cost !== '') ? +b.cost : null;
  const i = D.db.prepare('INSERT INTO truck_maint(truck,kind,at_km,at_date,next_km,interval_km,note,cost,by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(truck, kind, atKm, atDate, next, interval, String((b && b.note) || '').slice(0, 400) || null, cost, by || null, D.now());
  try { D.audit(by || 'system', 'truck_maint_log', 'trucks', truck, { kind, at_km: atKm, next_km: next, interval_km: interval, cost }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { id: Number(i.lastInsertRowid), truck, kind, at_km: atKm, next_km: next, interval_km: interval, at_date: atDate };
}

// كل العربيات اللي عليها صيانة مستحقة (للتقرير/التنبيه)
function dueList() {
  let trucks = [];
  try { trucks = D.db.prepare("SELECT DISTINCT truck FROM truck_maint WHERE truck IS NOT NULL AND truck<>''").all().map(r => r.truck); } catch (e) { return []; }
  return trucks.map(t => status(t)).filter(s => s.due.length);
}

function bad(m) { const e = new Error(m); e.status = 400; return e; }

// PERMS-17 (٣٠ ديسمبر ٢٠٢٦): الصيانة للتشغيل والإدارة والحسابات، ولصاحب العربية على عربيته هو بس.
const MAINT_STAFF = ['admin', 'executive', 'operations', 'accountant'];
const isMaintStaff = (u) => !!u && MAINT_STAFF.includes(String(u.role || ''));
// عربيات الطرف صاحب الحساب: ربط المالك النشط + عربيات المورد. مصدرها الداتا (linking) مش الدور.
function mineTrucks(u) {
  const out = new Set(); const code = String((u && u.party) || '').trim(); if (!code) return out;
  try { for (const t of require('./linking').ownerTruckSet(code)) out.add(String(t)); } catch (e) { }
  try { for (const r of D.db.prepare('SELECT code FROM trucks WHERE supplier=?').all(code)) if (r && r.code) out.add(String(r.code)); } catch (e) { }
  return out;
}

async function route(ctx) {
  const { p, method, u, send, readBody, forbid, bad: badFn } = ctx;
  if (p[0] !== 'truck-maint') return false;
  const bad = badFn || ((m) => { throw new Error(m); });
  // PERMS-17 (٣٠ ديسمبر ٢٠٢٦): الراوت كان بيقرا حالة الصيانة من غير أي تسجيل دخول — الحارس الأول هنا.
  if (!u) throw forbid('تسجيل الدخول مطلوب');
  if (method === 'GET' && p[1]) {
    const truck = decodeURIComponent(p[1]);
    if (!isMaintStaff(u) && !PS.hasTruck(u, truck)) throw forbid('حالة صيانة العربية لصاحبها أو للتشغيل');
    return send(ctx.res, 200, status(truck)), true;
  }
  if (method === 'GET' && !p[1]) {
    // OWNER-SCREENS-FROM-DATA (٣١ ديسمبر ٢٠٢٦): شاشة «الصيانة المستحقة» كانت للتشغيل بس، فحساب المالك
    // (role='portal' + ربط عربية في الداتا) كان بياخد ٤٠٣ على شاشته. بقى بيشوف **عربياته هو بس** —
    // نفس قائمة dueList مقصوصة على عربياته، مش فتح للجدول كله.
    if (!isMaintStaff(u)) {
      const mine = mineTrucks(u);
      if (!mine.size) throw forbid('جدول الصيانة المستحقة للتشغيل');
      return send(ctx.res, 200, { due: dueList().filter((r) => mine.has(String(r.truck || ''))), intervals: intervals(), scope: 'mine' }), true;
    }
    return send(ctx.res, 200, { due: dueList(), intervals: intervals() }), true;
  }
  if (method === 'POST' && !p[1]) {
    const b = await readBody(req400(ctx), 4000);
    if (!isMaintStaff(u) && !PS.hasTruck(u, b && b.truck)) throw forbid('تسجيل الصيانة للتشغيل والإدارة والحسابات، أو لصاحب العربية على عربيته');
    return send(ctx.res, 200, { ok: true, row: log(b, u.username), status: status(b.truck) }), true;
  }
  return false;
}
function req400(ctx) { return ctx.req; }

module.exports = { status, log, odoOf, intervals, dueList, route, DEFAULT_INTERVALS };
