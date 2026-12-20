'use strict';
/* ============================================================================
   truckphotos.js — صور العربية (UJ-AQO-7)
   الصور بتتخزن كمرفقات موجودة (attachments) وبتتربط بالعربية بزاوية معروفة،
   فمقدر نعرف بالظبط إيه الناقص بدل «فيه صور ولا لأ».
   ============================================================================ */
const D = require('./db');

const ANGLES = [
  { key: 'front', ar: 'أمامي', en: 'Front' },
  { key: 'rear', ar: 'خلفي', en: 'Rear' },
  { key: 'right', ar: 'جانبي يمين', en: 'Right side' },
  { key: 'left', ar: 'جانبي شمال', en: 'Left side' },
  { key: 'plate', ar: 'لوحة الأرقام', en: 'Plate' },
  { key: 'odometer', ar: 'العداد', en: 'Odometer' },
];
const REQUIRED = ['front', 'rear', 'right', 'left', 'plate'];
const nowISO = () => { try { return D.now(); } catch (e) { return new Date().toISOString(); } };
const labelOf = (k) => (ANGLES.find((a) => a.key === k) || {}).ar || k;

D.db.exec(`CREATE TABLE IF NOT EXISTS truck_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  truck TEXT NOT NULL,
  angle TEXT NOT NULL,
  attachment_id INTEGER,
  note TEXT,
  at TEXT NOT NULL,
  by_user TEXT
)`);
try { D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS truck_photos_u ON truck_photos(truck, angle)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'truckphotos.js:30' }); } catch (e2) {} }

// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
const truckOf = (code) => { try { return D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };

function add({ truck, angle, attachment_id, note, by, bad, nf }) {
  const t = truckOf(truck); if (!t) throw nf('العربية غير موجودة');
  const a = String(angle || '');
  if (!ANGLES.some((x) => x.key === a)) throw bad('زاوية غير معروفة — استخدم: ' + ANGLES.map((x) => x.ar).join(' · '));
  const att = Number(attachment_id) || null;
  if (att) {
    const has = (() => { try { return !!D.db.prepare('SELECT id FROM attachments WHERE id=?').get(att); } catch (e) { return false; } })();
    if (!has) throw bad('المرفق غير موجود');
  }
  const at = nowISO();
  // زاوية واحدة لكل عربية: الصورة الأحدث بتحل محل القديمة
  D.db.prepare('INSERT INTO truck_photos(truck,angle,attachment_id,note,at,by_user) VALUES(?,?,?,?,?,?) ON CONFLICT(truck,angle) DO UPDATE SET attachment_id=excluded.attachment_id, note=excluded.note, at=excluded.at, by_user=excluded.by_user')
    .run(String(truck), a, att, String(note || '').slice(0, 200) || null, at, String(by || ''));
  try { D.audit(by, 'truck_photo', 'truck_photos', String(truck) + '/' + a, { attachment_id: att }); } catch (e) {}
  return { ok: true, truck: String(truck), angle: a, angle_label: labelOf(a), at };
}

function list(truck) {
  const rows = (() => { try { return D.db.prepare('SELECT * FROM truck_photos WHERE truck=? ORDER BY angle').all(String(truck)); } catch (e) { return []; } })();
  return rows.map((r) => ({ angle: r.angle, angle_label: labelOf(r.angle), attachment_id: r.attachment_id, note: r.note || '', at: r.at, by: r.by_user || '' }));
}

// إيه الناقص على العربية
function gaps(truck) {
  const have = new Set(list(truck).filter((r) => r.attachment_id).map((r) => r.angle));
  const missing = REQUIRED.filter((a) => !have.has(a));
  return {
    truck: String(truck), plate: (truckOf(truck) || {}).head_plate || '',
    have: REQUIRED.filter((a) => have.has(a)).map(labelOf),
    missing: missing.map(labelOf), missing_keys: missing,
    complete: missing.length === 0,
    percent: Math.round(((REQUIRED.length - missing.length) / REQUIRED.length) * 100),
  };
}

// لوحة الستاف: كل عربية ونسبة اكتمال صورها
function board(limit) {
  let trucks = [];
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { trucks = D.db.prepare('SELECT code,head_plate,status FROM trucks ORDER BY code LIMIT ?').all(Math.min(Math.max(+limit || 200, 1), 500)); } catch (e) { trucks = []; }
  return trucks.map((t) => { const g = gaps(t.code); return { truck: t.code, plate: t.head_plate, status: t.status, percent: g.percent, complete: g.complete, missing: g.missing }; });
}

// UJ-OWNER-13-4: بوابة الاعتماد — صور العربية الإجبارية لازم تكتمل قبل اعتماد العربية.
// بترجع الناقص بالاسم (مش «فيه صور ولا لأ») والسبب جاهز للرسالة.
function approvalGate(entity, code) {
  const e = String(entity || '');
  if (e !== 'trucks') return { ok: true, entity: e, missing: [], missing_keys: [], why: '' };   // المقطورة: طقم الصور بالزوايا لسه للعربية بس
  const g = gaps(code);
  return {
    ok: g.complete, entity: 'trucks', truck: g.truck, plate: g.plate,
    missing: g.missing, missing_keys: g.missing_keys, percent: g.percent,
    why: g.complete ? '' : 'صور العربية ناقصة قبل الاعتماد: ' + g.missing.join('، ') + ' (' + g.percent + '٪ مكتمل)'
  };
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'truck-photos') return false;
  if (!u) throw forbid('سجّل الدخول');
  const role = String(u.role || '');
  const staff = ['admin', 'executive', 'data', 'operations', 'ops_mgr'].includes(role);
  if (method === 'GET' && !p[1]) return send(ctx.res, 200, { angles: ANGLES, required: REQUIRED, trucks: board(ctx.url && ctx.url.searchParams.get('limit')) }), true;
  if (method === 'GET' && p[1] === 'gaps' && p[2]) return send(ctx.res, 200, gaps(p[2])), true;
  if (method === 'GET' && p[1]) return send(ctx.res, 200, { truck: p[1], photos: list(p[1]), gaps: gaps(p[1]) }), true;
  if (method === 'POST' && !p[1]) {
    const b = (await readBody(ctx.req, 6000)) || {};
    if (!staff && !b.truck) throw forbid('حدد العربية');
    return send(ctx.res, 200, add({ truck: b.truck, angle: b.angle, attachment_id: b.attachment_id, note: b.note, by: u.username, bad, nf })), true;
  }
  throw nf('مسار صور العربية غير معروف');
}

module.exports = { ANGLES, REQUIRED, add, list, gaps, board, approvalGate, route };
