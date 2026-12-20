'use strict';
/* ============================================================================
   truckphotos.js — صور العربية والمقطورة (UJ-AQO-7 · UJ-OWNER-13-4)
   الصور بتتخزن كمرفقات موجودة (attachments) وبتتربط بالوحدة (عربية/مقطورة) بزاوية معروفة،
   فمقدر نعرف بالظبط إيه الناقص بدل «فيه صور ولا لأ».
   نفس طقم الزوايا للعربية والمقطورة — الوحدة بس اللي بتختلف (subject).
   بوابة الاعتماد بتشتغل بمفتاح settings.truck_photos_required (افتراضي مقفول):
   مقفول = الشاشة بتوري الناقص وتحذّر، ومفتوح = مفيش اعتماد والصور ناقصة.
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
// الوحدات اللي بتتصور: نفس الطقم، وجدول مختلف
const SUBJECTS = {
  trucks: { key: 'trucks', ar: 'العربية', one: 'عربية', table: 'trucks', plate: 'head_plate', entity: 'trucks' },
  trailers: { key: 'trailers', ar: 'المقطورة', one: 'مقطورة', table: 'trailers', plate: 'plate', entity: 'trailers' }
};
const subjectOf = (s) => (SUBJECTS[String(s || 'trucks')] ? String(s || 'trucks') : 'trucks');
const nowISO = () => { try { return D.now(); } catch (e) { return new Date().toISOString(); } };
const labelOf = (k) => (ANGLES.find((a) => a.key === k) || {}).ar || k;

D.db.exec(`CREATE TABLE IF NOT EXISTS truck_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL DEFAULT 'trucks',
  truck TEXT NOT NULL,
  angle TEXT NOT NULL,
  attachment_id INTEGER,
  note TEXT,
  at TEXT NOT NULL,
  by_user TEXT
)`);
// قاعدة قديمة من غير subject: بنضيف العمود ونوسّع الفهرس عشان العربية والمقطورة ما يتلخبطوش
try { const cols = D.db.prepare('PRAGMA table_info(truck_photos)').all().map((r) => r.name); if (cols.indexOf('subject') < 0) D.db.exec("ALTER TABLE truck_photos ADD COLUMN subject TEXT NOT NULL DEFAULT 'trucks'"); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'truckphotos.js:subject' }); } catch (e2) {} }
try { D.db.exec('DROP INDEX IF EXISTS truck_photos_u'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'truckphotos.js:drop-index' }); } catch (e2) {} }
try { D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS truck_photos_sub ON truck_photos(subject, truck, angle)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'truckphotos.js:30' }); } catch (e2) {} }

// TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
const rowOf = (subject, code) => { const S = SUBJECTS[subjectOf(subject)]; try { return D.db.prepare('SELECT * FROM ' + S.table + ' WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };

// المفتاح: إجباري ولا لسه عرض بس
function enforce() {
  try { return (D.getSettings() || {}).truck_photos_required === true; } catch (e) { return false; }
}

function add({ truck, subject, angle, attachment_id, note, by, bad, nf }) {
  const sub = subjectOf(subject);
  const S = SUBJECTS[sub];
  const t = rowOf(sub, truck);
  if (!t) throw nf(S.ar + ' غير موجودة');
  const a = String(angle || '');
  if (!ANGLES.some((x) => x.key === a)) throw bad('زاوية غير معروفة — استخدم: ' + ANGLES.map((x) => x.ar).join(' · '));
  const att = Number(attachment_id) || null;
  if (att) {
    const has = (() => { try { return !!D.db.prepare('SELECT id FROM attachments WHERE id=?').get(att); } catch (e) { return false; } })();
    if (!has) throw bad('المرفق غير موجود');
  }
  const at = nowISO();
  // زاوية واحدة لكل وحدة: الصورة الأحدث بتحل محل القديمة
  D.db.prepare('INSERT INTO truck_photos(subject,truck,angle,attachment_id,note,at,by_user) VALUES(?,?,?,?,?,?,?) ON CONFLICT(subject,truck,angle) DO UPDATE SET attachment_id=excluded.attachment_id, note=excluded.note, at=excluded.at, by_user=excluded.by_user')
    .run(sub, String(truck), a, att, String(note || '').slice(0, 200) || null, at, String(by || ''));
  try { D.audit(by, 'truck_photo', 'truck_photos', sub + '/' + String(truck) + '/' + a, { attachment_id: att }); } catch (e) {}
  return { ok: true, subject: sub, truck: String(truck), angle: a, angle_label: labelOf(a), at };
}

function list(truck, subject) {
  const sub = subjectOf(subject);
  const rows = (() => { try { return D.db.prepare('SELECT * FROM truck_photos WHERE subject=? AND truck=? ORDER BY angle').all(sub, String(truck)); } catch (e) { return []; } })();
  return rows.map((r) => ({ angle: r.angle, angle_label: labelOf(r.angle), attachment_id: r.attachment_id, note: r.note || '', at: r.at, by: r.by_user || '' }));
}

// إيه الناقص على الوحدة
function gaps(truck, subject) {
  const sub = subjectOf(subject);
  const S = SUBJECTS[sub];
  const have = new Set(list(truck, sub).filter((r) => r.attachment_id).map((r) => r.angle));
  const missing = REQUIRED.filter((a) => !have.has(a));
  return {
    subject: sub, truck: String(truck), plate: (rowOf(sub, truck) || {})[S.plate] || '',
    have: REQUIRED.filter((a) => have.has(a)).map(labelOf),
    missing: missing.map(labelOf), missing_keys: missing,
    complete: missing.length === 0,
    percent: Math.round(((REQUIRED.length - missing.length) / REQUIRED.length) * 100)
  };
}

// لوحة الستاف: كل وحدة ونسبة اكتمال صورها
function board(limit, subject) {
  const sub = subjectOf(subject);
  const S = SUBJECTS[sub];
  let rows = [];
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  try { rows = D.db.prepare('SELECT code,' + S.plate + ' AS plate,status FROM ' + S.table + ' ORDER BY code LIMIT ?').all(Math.min(Math.max(+limit || 200, 1), 500)); } catch (e) { rows = []; }
  return rows.map((t) => { const g = gaps(t.code, sub); return { subject: sub, truck: t.code, plate: t.plate, status: t.status, percent: g.percent, complete: g.complete, missing: g.missing }; });
}

// UJ-OWNER-13-4: بوابة الاعتماد — صور الوحدة الإجبارية لازم تكتمل قبل اعتمادها.
// بترجع الناقص بالاسم (مش «فيه صور ولا لأ») والسبب جاهز للرسالة.
function approvalGate(entity, code) {
  const sub = subjectOf(entity);
  const S = SUBJECTS[sub];
  const g = gaps(code, sub);
  return {
    ok: g.complete, subject: sub, entity: sub, truck: g.truck, plate: g.plate,
    missing: g.missing, missing_keys: g.missing_keys, percent: g.percent, enforce: enforce(),
    why: g.complete ? '' : 'صور ' + S.ar + ' ناقصة قبل الاعتماد: ' + g.missing.join('، ') + ' (' + g.percent + '٪ مكتمل)'
  };
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf, url } = ctx;
  if (p[0] !== 'truck-photos') return false;
  if (!u) throw forbid('سجّل الدخول');
  const role = String(u.role || '');
  const staff = ['admin', 'executive', 'data', 'operations', 'ops_mgr'].includes(role);
  const q = (url && url.searchParams) || new URLSearchParams();
  const sub = subjectOf(q.get('subject'));
  if (method === 'GET' && !p[1]) return send(ctx.res, 200, {
    angles: ANGLES, required: REQUIRED, enforce: enforce(),
    subjects: Object.keys(SUBJECTS).map((k) => ({ key: k, ar: SUBJECTS[k].ar })),
    trucks: board(q.get('limit'), 'trucks'), trailers: board(q.get('limit'), 'trailers')
  }), true;
  if (method === 'GET' && p[1] === 'gaps' && p[2]) return send(ctx.res, 200, gaps(p[2], sub)), true;
  if (method === 'GET' && p[1]) return send(ctx.res, 200, { subject: sub, truck: p[1], photos: list(p[1], sub), gaps: gaps(p[1], sub), enforce: enforce() }), true;
  if (method === 'POST' && !p[1]) {
    const b = (await readBody(ctx.req, 6000)) || {};
    const s2 = subjectOf(b.subject || q.get('subject'));
    if (!staff && !b.truck) throw forbid('حدد الوحدة');
    return send(ctx.res, 200, add({ truck: b.truck, subject: s2, angle: b.angle, attachment_id: b.attachment_id, note: b.note, by: u.username, bad, nf })), true;
  }
  throw nf('مسار صور الوحدات غير معروف');
}

module.exports = { ANGLES, REQUIRED, SUBJECTS, subjectOf, add, list, gaps, board, enforce, approvalGate, route };
