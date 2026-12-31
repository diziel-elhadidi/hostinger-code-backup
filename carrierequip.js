'use strict';
// ============================================================================
// carrierequip.js — عدادات معدات تأمين الحمولة عند الناقلين (بند ١٤ — ١٨ ديسمبر ٢٠٢٦)
// الفكرة اللي البند بيقولها: المعدات دي **بتاعة الناقل ومش أصول لينا** — إحنا بنسجلها ونتحقق منها
// (العدد، آخر فحص، مين فحص، وصلاحية الفحص)، مش بنحسبها في أصول ديزل ولا في قيمتها.
//   GET  /api/carrier-equipment/<كود الناقل>    حالة المعدات: العدد، آخر فحص، صالح ولا محتاج إعادة فحص
//   GET  /api/carrier-equipment                 كل الناقلين اللي عندهم فحص منتهي أو ناقص
//   POST /api/carrier-equipment { supplier, items:[{kind, qty}], note? }   تسجيل فحص
// الأنواع وصلاحية الفحص إعدادات من الشاشة (settings.equip_kinds · settings.equip_check_days).
// ============================================================================
const D = require('./db');

D.db.exec(`CREATE TABLE IF NOT EXISTS carrier_equipment (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier TEXT NOT NULL,
  kind TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 0,
  checked_at TEXT NOT NULL,
  checked_by TEXT,
  valid_until TEXT,
  status TEXT,
  note TEXT,
  created_at TEXT NOT NULL)`);
D.db.exec('CREATE INDEX IF NOT EXISTS carrier_equipment_sup ON carrier_equipment(supplier, kind)');

const DEFAULT_KINDS = ['أحزمة تثبيت', 'مشمعات (طرابيل)', 'أختام رصاص', 'طفايات حريق', 'مثلث تحذير', 'حمالات (وايرات)'];
const DEFAULT_DAYS = 180;

function kinds() {
  try { const v = (D.getSettings() || {}).equip_kinds; if (Array.isArray(v) && v.length) return v.map(String); } catch (e) {}
  return DEFAULT_KINDS.slice();
}
function checkDays() {
  try { const v = +(D.getSettings() || {}).equip_check_days; if (v > 0) return v; } catch (e) {}
  return DEFAULT_DAYS;
}
function addDays(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

// آخر فحص لكل نوع عند الناقل
function lastOf(supplier, kind) {
  try { return D.db.prepare('SELECT * FROM carrier_equipment WHERE supplier=? AND kind=? ORDER BY checked_at DESC, id DESC LIMIT 1').get(String(supplier || ''), String(kind || '')) || null; } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'carrierequip.js:41' }); } catch (x) {} return null;}
}

// حالة المعدات عند ناقل: كل نوع، العدد، آخر فحص، صالح لحد إمتى، وناقص ولا لأ
function status(supplier, today) {
  const sup = String(supplier || '').trim(), day = String(today || D.now().slice(0, 10)).slice(0, 10);
  const rows = kinds().map((kind) => {
    const last = lastOf(sup, kind);
    const qty = last ? +last.qty || 0 : 0;
    const validUntil = last ? (last.valid_until || addDays(String(last.checked_at).slice(0, 10), checkDays())) : null;
    const expired = validUntil ? validUntil < day : false;
    return { kind, qty, checked_at: last ? last.checked_at : null, checked_by: last ? last.checked_by : null, valid_until: validUntil,
      expired, missing: qty <= 0, ok: qty > 0 && !expired };
  });
  return { supplier: sup, today: day, items: rows, ok: rows.every(r => r.ok), problems: rows.filter(r => !r.ok).map(r => r.kind) };
}

// تسجيل فحص: كل نوع بعدد — الفحص بيسجل صف لكل نوع، والعدد الجديد هو المرجع
function check(b, by) {
  const sup = String((b && b.supplier) || '').trim();
  if (!sup) throw bad('اكتب كود الناقل');
  const list = Array.isArray(b && b.items) ? b.items : [];
  if (!list.length) throw bad('اكتب عدد المعدات لكل نوع');
  const known = kinds(), at = String((b && b.at_date) || '').slice(0, 10) || D.now().slice(0, 10), days = checkDays();
  const saved = [];
  for (const it of list) {
    const kind = String((it && it.kind) || '').trim();
    if (!known.includes(kind)) throw bad('نوع معدة غير معروف: ' + kind + ' — المتاح: ' + known.join(' · '));
    const qty = +((it && it.qty) != null ? it.qty : 0);
    if (!(qty >= 0)) throw bad('عدد غير صحيح للنوع: ' + kind);
    const valid = addDays(at, days);
    D.db.prepare('INSERT INTO carrier_equipment(supplier,kind,qty,checked_at,checked_by,valid_until,status,note,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(sup, kind, qty, at, by || null, valid, qty > 0 ? 'مسجل' : 'ناقص', String((b && b.note) || '').slice(0, 300) || null, D.now());
    saved.push({ kind, qty, valid_until: valid });
  }
  try { D.audit(by || 'system', 'carrier_equipment_check', 'parties', sup, { items: saved, days, note: String((b && b.note) || '').slice(0, 200) || undefined }); } catch (e) {}
  try { D.bump(); } catch (e) {}
  return { supplier: sup, at_date: at, valid_until: addDays(at, days), saved };
}

// كل الناقلين اللي عليهم مشكلة (ناقص أو فحص منتهي)
function problemList() {
  let sups = [];
  try { sups = D.db.prepare("SELECT DISTINCT supplier FROM carrier_equipment WHERE supplier IS NOT NULL AND supplier<>''").all().map(r => r.supplier); } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'carrierequip.js:84' }); } catch (x) {} return [];}
  return sups.map(s => status(s)).filter(x => !x.ok);
}

function bad(m) { const e = new Error(m); e.status = 400; return e; }

async function route(ctx) {
  const { res, p, method, u, send, readBody, forbid, bad: badFn } = ctx;
  if (p[0] !== 'carrier-equipment') return false;
  const bad = badFn || ((m) => { throw new Error(m); });
  if (method === 'GET' && p[1]) return send(res, 200, status(decodeURIComponent(p[1]))), true;
  if (method === 'GET' && !p[1]) return send(res, 200, { problems: problemList(), kinds: kinds(), check_days: checkDays() }), true;
  if (method === 'POST' && !p[1]) {
    if (!u || !['admin', 'executive', 'operations', 'accountant'].includes(u.role)) throw forbid('تسجيل فحص المعدات للتشغيل والإدارة والحسابات');
    const b = await readBody(ctx.req, 6000);
    const out = check(b, u.username);
    return send(res, 200, { ok: true, saved: out, status: status(b.supplier) }), true;
  }
  return false;
}

module.exports = { status, check, problemList, kinds, checkDays, route, DEFAULT_KINDS, DEFAULT_DAYS };
