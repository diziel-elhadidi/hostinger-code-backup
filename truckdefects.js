'use strict';
/* ============================================================================
   truckdefects.js — سجل أعطال لكل عربية (UJ-TRUCK-17) وربطه بدفعة الصيانة (UJ-TRUCK-18)
   • العطل: نوعه، التاريخ، الورشة، التكلفة، الحالة، ومرفق (صورة/فاتورة).
   • على عربيات المالك/الوكيل هو بس — عربيات الغير للوكيل ممنوعة (نفس قاعدة دفعة الصيانة).
   • التكلفة بتظهر في كشف حساب العربية من caracct.summary (دفعات صيانة + أعطال).
   ============================================================================ */
const D = require('./db');

const STATUS = ['مفتوح', 'قيد الإصلاح', 'تم الإصلاح', 'ملغي'];
const KINDS = ['ميكانيكا', 'كهرباء', 'إطارات', 'فرامل', 'موتور', 'جيربوكس', 'شاسيه', 'تبريد', 'جسم/سمكرة', 'أخرى'];

D.db.exec(`CREATE TABLE IF NOT EXISTS truck_defects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  truck TEXT NOT NULL,
  kind TEXT NOT NULL,
  date TEXT NOT NULL,
  workshop TEXT,
  cost REAL,
  status TEXT NOT NULL DEFAULT 'مفتوح',
  note TEXT,
  attachment_id INTEGER,
  by_kind TEXT,
  by_code TEXT,
  created_at TEXT NOT NULL,
  closed_at TEXT,
  closed_by TEXT,
  void INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT
)`);
D.db.exec('CREATE INDEX IF NOT EXISTS truck_defects_truck ON truck_defects(truck, void, date)');

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);

function plateOf(code) { try { const t = D.getRow('trucks', code) || {}; return t.head_plate || ''; } catch (e) { return ''; } }

function view(r) {
  let att = null;
  if (r.attachment_id) { try { const a = D.db.prepare('SELECT id,name,mime,size,created_at FROM attachments WHERE id=?').get(+r.attachment_id); if (a) att = { id: a.id, name: a.name, mime: a.mime, size: a.size, at: a.created_at }; } catch (e) { att = null; } }
  return { id: r.id, truck: r.truck, plate: plateOf(r.truck), kind: r.kind, date: r.date, workshop: r.workshop || '', cost: r.cost == null ? null : r.cost, status: r.status, status_label: r.status, note: r.note || '', attachment: att, closed_at: r.closed_at || null, created_at: r.created_at };
}

// نطاق العربية: نفس نطاق حساب العربية (المالك/الوكيل) — المصدر الواحد caracct.trucksOf
function scopeOf(side, code) { const CA = require('./caracct'); return new Set(CA.trucksOf(side, code).map((t) => t.code)); }

function list({ side, code, truck, status, limit }) {
  const mine = scopeOf(side, code); if (truck && !mine.has(String(truck))) return null;
  const rows = D.db.prepare('SELECT * FROM truck_defects WHERE void=0 ORDER BY date DESC, id DESC LIMIT 800').all()
    .filter((r) => mine.has(r.truck) && (!truck || r.truck === String(truck)) && (!status || r.status === status));
  return rows.slice(0, Math.min(Math.max(+limit || 200, 1), 500)).map(view);
}

function add({ side, code, body, bad, nf }) {
  const mine = scopeOf(side, code);
  const truck = clip(body.truck, 30); if (!mine.has(truck)) throw nf('هذه المركبة ليست على حسابك');
  const kind = clip(body.kind, 40); if (!kind) throw bad('اكتب نوع العطل');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? String(body.date) : new Date().toISOString().slice(0, 10);
  const cost = body.cost == null || body.cost === '' ? null : +body.cost;
  if (cost != null && !(cost >= 0 && cost < 1e9)) throw bad('التكلفة لازم تكون رقم أكبر من أو يساوي صفر');
  const status = STATUS.includes(String(body.status || '')) ? String(body.status) : 'مفتوح';
  let attachment_id = null;
  if (body.attachment_id) {
    const a = D.db.prepare("SELECT id FROM attachments WHERE id=? AND entity='trucks' AND ref_code=?").get(+body.attachment_id, truck);
    if (!a) throw bad('المرفق ليس على هذه السيارة');
    attachment_id = a.id;
  }
  const id = Number(D.db.prepare('INSERT INTO truck_defects(truck,kind,date,workshop,cost,status,note,attachment_id,by_kind,by_code,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)')
    .run(truck, kind, date, clip(body.workshop, 120) || null, cost == null ? null : r2(cost), status, clip(body.note, 300) || null, attachment_id, side, code, D.now()).lastInsertRowid);
  D.audit(code, 'truck_defect', 'trucks', truck, { id, kind, cost, status });
  return { id, defect: view(D.db.prepare('SELECT * FROM truck_defects WHERE id=?').get(id)) };
}

function update({ side, code, id, body, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM truck_defects WHERE id=?').get(+id);
  const mine = scopeOf(side, code);
  if (!r || r.void || !mine.has(r.truck)) throw nf('العطل غير موجود');
  const patch = {};
  if (body.status && STATUS.includes(String(body.status))) { patch.status = String(body.status); if (patch.status === 'تم الإصلاح') { patch.closed_at = D.now(); patch.closed_by = code; } }
  if (body.cost !== undefined) { const c = body.cost === '' || body.cost == null ? null : +body.cost; if (c != null && !(c >= 0 && c < 1e9)) throw bad('التكلفة غير صحيحة'); patch.cost = c == null ? null : r2(c); }
  if (body.workshop !== undefined) patch.workshop = clip(body.workshop, 120) || null;
  if (body.note !== undefined) patch.note = clip(body.note, 300) || null;
  if (body.kind) patch.kind = clip(body.kind, 40);
  const keys = Object.keys(patch); if (!keys.length) throw bad('مفيش حاجة تتعدل');
  D.db.prepare('UPDATE truck_defects SET ' + keys.map((k) => k + '=?').join(', ') + ' WHERE id=?').run(...keys.map((k) => patch[k]), r.id);
  D.audit(code, 'truck_defect_update', 'trucks', r.truck, { id: r.id, patch });
  return { ok: true, defect: view(D.db.prepare('SELECT * FROM truck_defects WHERE id=?').get(r.id)) };
}

function voidDefect({ side, code, id, reason, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM truck_defects WHERE id=?').get(+id);
  const mine = scopeOf(side, code);
  if (!r || !mine.has(r.truck)) throw nf('العطل غير موجود'); if (r.void) throw bad('العطل ملغي بالفعل');
  const why = clip(reason, 200); if (why.length < 3) throw bad('اكتب سبب الإلغاء');
  D.db.prepare('UPDATE truck_defects SET void=1, void_reason=? WHERE id=?').run(why, r.id);
  D.audit(code, 'truck_defect_void', 'trucks', r.truck, { id: r.id, reason: why });
  return { ok: true };
}

// إجمالي تكاليف الأعطال لعربية في فترة (يدخل في كشف حساب العربية)
function costsOf(truck, from, to) {
  try {
    // قرار main (٢٠ ديسمبر ٢٠٢٦): العطل اللي له دفعة صيانة مربوطة بيتحسب من الدفعة بس — منعًا لتحسيب نفس الفلوس مرتين
    const r = D.db.prepare("SELECT COALESCE(SUM(cost),0) s, COUNT(*) n FROM truck_defects WHERE truck=? AND void=0 AND date BETWEEN ? AND ? AND id NOT IN (SELECT breakdown_id FROM repair_payments WHERE breakdown_id IS NOT NULL AND void=0)").get(String(truck), from || '0000-01-01', to || '9999-12-31');
    return { total: r2(+((r && r.s) || 0)), count: +((r && r.n) || 0) };
  } catch (e) { return { total: 0, count: 0 }; }
}

module.exports = { STATUS, KINDS, list, add, update, voidDefect, costsOf, view, scopeOf };
