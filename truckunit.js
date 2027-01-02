'use strict';
// truckunit.js — الوحدة التشغيلية (قرار محمد ٢٩ ديسمبر ٢٠٢٦، ١:١٨ص عبر main)
//   القاعدة: الوحدة التشغيلية = **قاطرة + مقطورة + سائق بكود واحد**.
//   • السائق لو اتغير ⇒ الكود ثابت (الكود مبني على العربية والمقطورة، مش على السواق).
//   • القاطرة أو المقطورة لو اتبدلت ⇒ كود جديد.
//   • مفيش تشغيل من غير سائق (الحارس موجود في assigngate، وهنا بنضمن وجود سواق للوحدة).
//   • التريلا والجرار مايشتغلوش من غير مقطورة مربوطة (TRUCK-TWO-PLATES-REQUIRED).
//   النوع المسموح (قرار ٢٩ ديسمبر ١:٠٩ص): جامبو · تريلا · جرار — أي قيمة تانية عيب.
const D = require('./db');

const TYPES = ['جامبو', 'تريلا', 'جرار'];
const NEEDS_TRAILER = ['تريلا', 'جرار'];
const norm = (v) => String(v == null ? '' : v).replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
const canonType = (v) => { const n = norm(v); if (n === norm('جامبو')) return 'جامبو'; if (n === norm('تريلا') || n === 'ترله' || n === norm('ترلة')) return 'تريلا'; if (n === norm('جرار')) return 'جرار'; return String(v == null ? '' : v).trim(); };
const needsTrailer = (type) => NEEDS_TRAILER.map(norm).includes(norm(canonType(type)));
// TRUCK-TYPE-GATE-SECOND-LIST (٢ يناير ٢٠٢٧، قرار main): قايمة تانية غير typecode كانت بترفض
// أسماء الجسم اللي في الأسطول («جوانب» · «ستائر» · «مسطح»). القبول بقى من المصدر الواحد (typecode)،
// وcanonType/needsTrailer زي ما هما — متطلبات المقطورة ما اتغيّرتش في بند قبول.
const allowedType = (type) => {
  try { if (require('./typecode').codeOf(type)) return true; } catch (e) { /* لو typecode وقع، نرجع للقايمة المحلية */ }
  return TYPES.map(norm).includes(norm(canonType(type)));
};

// TRUCK-TYPE-BODY-CONFUSED (٣١ ديسمبر ٢٠٢٦): الـ١٢ عربية على برود مسجلين بأنواع أجسام
// (ستائر · جوانب · مسطح · مبردة) في خانة «نوع العربية». قرار محمد: النوع = جامبو · تريلا · جرار،
// والجسم في حقل الجسم. الدالة دي بتفحص أي نوع جاي من شاشة/API وبترفض الجسم في خانة النوع.
const BODY_WORDS = ['ستائر', 'ستارة', 'جوانب', 'مسطح', 'مبردة', 'مبرد', 'حاوية', 'حاويات', 'صندوق', 'قلاب', 'لوبد', 'فرش', 'صهريج', 'ناقلة', 'سيارات', 'مفتوحة', 'مفتوح'];
function typeGuard(v) {
  const raw = String(v == null ? '' : v).trim();
  if (!raw) return { ok: false, code: 'TYPE_REQUIRED', message: 'نوع العربية مطلوب: جامبو · تريلا · جرار.' };
  const c = canonType(raw);
  if (allowedType(c)) return { ok: true, type: c, value: raw };
  // قيم مركبة قديمة بتبدأ بنوع معتمد («تريلا فرش (سطحة)») — مسموحة، النوع هو الجزء الأول
  const first = norm(raw).split(' ')[0];
  if (TYPES.map(norm).includes(first)) return { ok: true, type: canonType(first), value: raw, composite: true };
  const isBody = BODY_WORDS.some((w) => norm(raw).includes(norm(w)));
  if (isBody) return { ok: false, code: 'TYPE_IS_BODY', message: 'نوع العربية لازم يكون جامبو أو تريلا أو جرار. «' + raw + '» ده نوع جسم — سجّله في خانة الجسم (body_type) مش في النوع.' };
  return { ok: false, code: 'TYPE_UNKNOWN', message: 'نوع العربية «' + raw + '» مش معتمد. المسموح: جامبو · تريلا · جرار.' };
}

let _ready = false;
function ensure() {
  if (_ready) return;
  try { D.db.exec("CREATE TABLE IF NOT EXISTS operating_units (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, truck TEXT NOT NULL, trailer TEXT, driver TEXT, first_op TEXT, created_at TEXT, created_by TEXT)"); } catch (e) { }
  try { D.db.exec("ALTER TABLE operations ADD COLUMN unit_code TEXT"); } catch (e) { /* موجود */ }
  try { D.db.exec("CREATE INDEX IF NOT EXISTS ix_ops_unit_code ON operations(unit_code)"); } catch (e) { }
  _ready = true;
}

function truckOf(code) {
  try { return D.db.prepare('SELECT code, head_plate, type, trailer, status, created_at, updated_at FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}
function trailerOf(code) {
  try { return D.db.prepare('SELECT code, plate, type, status FROM trailers WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}

// مقطورة من غير نوع: النوع بيتنسخ من نوع القاطرة المرتبطة بيها (مصدر واحد بدل ما يفضل فاضي)
function ensureTrailerType(trailerCode, fallbackType, user) {
  const t = trailerOf(trailerCode);
  if (!t) return null;
  if (String(t.type || '').trim()) return t.type;
  const ty = canonType(fallbackType || '');
  if (!ty) return '';
  try {
    D.db.prepare('UPDATE trailers SET type=? WHERE code=? AND (type IS NULL OR TRIM(type)=\'\')').run(ty, String(trailerCode));
    D.audit((user && (user.username || user)) || 'system', 'trailer_type_backfill', 'trailers', String(trailerCode), { type: ty });
  } catch (e) { }
  return ty;
}

// فحص القاطرة قبل أي تشغيل: النوع معروف + المقطورة موجودة ومربوطة لو النوع محتاجها
function checkTruck(truckCode) {
  ensure();
  const tr = truckOf(truckCode);
  if (!tr) return { ok: false, code: 'TRUCK_NOT_FOUND', why: 'الشاحنة غير موجودة في السجل: ' + String(truckCode || '—') };
  const type = canonType(tr.type);
  if (!allowedType(type)) return { ok: false, code: 'TRUCK_TYPE_UNKNOWN', why: 'نوع الشاحنة «' + String(tr.type || '—') + '» مش من الأنواع المعتمدة (جامبو · تريلا · جرار) — اضبط النوع قبل التشغيل.' };
  if (!needsTrailer(type)) return { ok: true, type: type, truck: tr, trailer: null };
  const tc = String(tr.trailer || '').trim();
  if (!tc) return { ok: false, code: 'NO_TRAILER', type: type, truck: tr, why: 'العربية ' + (tr.head_plate || tr.code) + ' نوعها ' + type + ' ومفيش مقطورة مربوطة — الوحدة التشغيلية قاطرة + مقطورة، مفيش تشغيل من غير مقطورة.' };
  const tl = trailerOf(tc);
  if (!tl) return { ok: false, code: 'TRAILER_NOT_FOUND', type: type, truck: tr, why: 'المقطورة المربوطة (' + tc + ') مش موجودة في سجل المقطورات.' };
  // TRAILER-TYPE-MANDATORY (قرار محمد ٢٩ ديسمبر): مقطورة بلا نوع = وحدة ناقصة ⇒ منع، ومفيش تعبئة أوتوماتيك.
  if (!String(tl.type || '').trim()) return { ok: false, code: 'TRAILER_TYPE_MISSING', type: type, truck: tr, trailer: tl, why: 'المقطورة ' + (tl.plate || tl.code) + ' من غير نوع — نوع المقطورة إجباري قبل التشغيل.' };
  return { ok: true, type: type, truck: tr, trailer: tl };
}

// كود الوحدة: مبني على القاطرة والمقطورة — يتجمد مع تغيير السائق، ويتجدد لو اتحاد من الاتنين اتغير
function unitCode(truckCode, trailerCode) {
  const a = String(truckCode || '').trim();
  const b = String(trailerCode || '').trim();
  if (!a) return '';
  return 'U-' + a + (b ? '-' + b : '');
}

// أول إسناد: بيتولد كود الوحدة ويتسجل، والكود بيتحفظ على النقلة.
// تغيير السواق مايغيّرش الكود · تغيير القاطرة/المقطورة بيولّد كود جديد.
function assign(opCode, opts) {
  ensure();
  const o = opts || {};
  const code = String(opCode || '');
  if (!code) return { ok: false, why: 'NO_OPERATION' };
  let row = null;
  try { row = D.db.prepare('SELECT code, truck, trailer_code, driver, unit_code FROM operations WHERE code=?').get(code); } catch (e) { row = null; }
  if (!row) return { ok: false, why: 'NOT_FOUND' };
  const truck = String(o.truck != null ? o.truck : (row.truck || '')).trim();
  const trailer = String(o.trailer != null ? o.trailer : (row.trailer_code || '')).trim();
  const driver = String(o.driver != null ? o.driver : (row.driver || '')).trim();
  if (!truck) return { ok: false, why: 'NO_TRUCK' };
  if (!driver) return { ok: false, why: 'NO_DRIVER', message: 'مفيش تشغيل من غير سائق — الوحدة التشغيلية قاطرة + مقطورة + سائق.' };
  const want = unitCode(truck, trailer);
  const cur = String(row.unit_code || '').trim();
  if (cur === want) {
    // نفس الوحدة: بنحدّث السواق الحالي عليها (الكود ثابت مع تغيير السواق)
    try { D.db.prepare('UPDATE operating_units SET driver=? WHERE code=?').run(driver, want); } catch (e) { }
    return { ok: true, code: want, unchanged: true, truck, trailer, driver };
  }
  try {
    const now = new Date().toISOString();
    D.db.prepare('INSERT INTO operating_units(code,truck,trailer,driver,first_op,created_at,created_by) VALUES(?,?,?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET driver=excluded.driver')
      .run(want, truck, trailer || null, driver, code, now, String((o.user && (o.user.username || o.user)) || 'system'));
    D.db.prepare('UPDATE operations SET unit_code=? WHERE code=?').run(want, code);
    D.audit(String((o.user && (o.user.username || o.user)) || 'system'), 'operating_unit_code', 'operations', code, { from: cur || null, to: want, truck, trailer: trailer || null, driver });
  } catch (e) {
    return { ok: false, why: 'WRITE_FAILED', message: String((e && e.message) || e) };
  }
  return { ok: true, code: want, changed: !!cur, truck, trailer, driver };
}

// تعبئة نوع المقطورات الفاضي من نوع القاطرة المرتبطة بيها — مرة واحدة، وبأثر تدقيق
function backfillTrailerTypes() {
  ensure();
  let rows = [];
  try { rows = D.db.prepare("SELECT code, type FROM trailers WHERE type IS NULL OR TRIM(type)=''").all(); } catch (e) { rows = []; }
  const out = { filled: 0, skipped: 0, items: [] };
  for (const t of rows) {
    let truck = null;
    try { truck = D.db.prepare('SELECT code, type FROM trucks WHERE trailer=? LIMIT 1').get(String(t.code)); } catch (e) { truck = null; }
    const ty = truck ? canonType(truck.type) : '';
    if (!ty || !allowedType(ty)) { out.skipped++; out.items.push({ trailer: t.code, why: 'NO_LINKED_TYPE' }); continue; }
    const r = ensureTrailerType(t.code, ty, 'system');
    if (r) { out.filled++; out.items.push({ trailer: t.code, type: r, truck: truck.code }); } else { out.skipped++; }
  }
  return out;
}


// ---------- الإطلاق المرحلي (قرار main ٣١ ديسمبر ٢٠٢٦) ----------
// قاعدة صح على بيانات ناقصة بتقفل التشغيل. فالبوابة بتنزل مرحلتين:
//   • منع: لأي عربية **اتسجلت أو اتعدلت** بعد تاريخ تشغيل البوابة (truck_unit_since) — القاعدة تفرض نفسها على الجديد.
//   • تحذير مسجّل: للعربيات القديمة (اللي بياناتها ناقصة قبل التشغيل) لحد ما تتصلح، وكل تحذير بيتسجل في التدقيق.
//   • المفتاح truck_unit_mode = block يحوّل القديم كله لمنع بكلمة واحدة. الافتراضي «تحذير».
const MODES = ['warn', 'block'];
// قراءة مباشرة من جدول الإعدادات (JSON) — بوابة تاريخ لازم تشوف آخر قيمة مكتوبة مش كاش قديم
function setting(k) {
  try {
    const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(String(k));
    if (!r) return '';
    let v = r.v;
    try { const j = JSON.parse(v); if (typeof j === 'string') v = j; } catch (e) { }
    return String(v == null ? '' : v).trim();
  } catch (e) { return ''; }
}
// TRUCK-UNIT-BLOCK-BY-DEFAULT (قرار محمد ٢٩ ديسمبر ٢٠٢٦، عبر main): الافتراضي بقى **منع** مش تحذير.
// حجته: «مافيش نوع اسمه فاضي» — الـ٢٨٩ مقطورة اللي نوعها فاضي بيانات تجريبية هتتصفّر، مش سبب يسمح بعربية ناقصة.
function cfgMode() { const v = setting('truck_unit_mode').toLowerCase(); return MODES.includes(v) ? v : 'block'; }
function since(write) {
  const v = setting('truck_unit_since');
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  if (!write) return null;
  const today = new Date().toISOString().slice(0, 10);
  try { D.setSetting('truck_unit_since', today, 'system'); } catch (e) { }
  return today;
}
function isPostSince(truck) {
  const d = String((truck && (truck.created_at || truck.updated_at)) || '').slice(0, 10);
  const s = since(false);
  if (!d || !s) return false;   // صف قديم أو مالوش تاريخ ⇒ قديم
  return d >= s;
}

// القرار اللي المسارات بتستخدمه: pass · warn (تحذير مسجّل) · block
function decide(code, opts) {
  const chk = checkTruck(code);
  if (chk.ok) return Object.assign({ action: 'pass' }, chk);
  const post = isPostSince(chk.truck || {});
  const mode = cfgMode();
  if (mode === 'block' || post) return Object.assign({ action: 'block' }, chk);
  const who = (opts && (opts.user && (opts.user.username || opts.user) || opts.user)) || 'system';
  try { D.audit(String(who), 'truck_unit_warn', 'trucks', String(code || ''), { code: chk.code, type: chk.type || null, why: chk.why, mode: mode, since: since(false) }); } catch (e) { }
  return Object.assign({ action: 'warn', warning: chk.why }, chk);
}

module.exports = { decide, cfgMode, since, isPostSince, TYPES, NEEDS_TRAILER, canonType, needsTrailer, allowedType, typeGuard, ensure, checkTruck, ensureTrailerType, unitCode, assign, backfillTrailerTypes, truckOf, trailerOf };
