'use strict';
// 2026-12-15 (قرار main): حالة مستندات المركبة — تلات حالات مقفولة: no_doc / doc_unreadable / doc_ok.
// المصدر الوحيد للحالة. أي مسار محتاج الحالة بيعدي من هنا: الحاسبة، شاشة الأسطول، قايمة النواقص، الاعتماد.
// no_doc = مفيش صورة مستند مطلوب · doc_unreadable = فيه صورة بس بيانات الرخصة مش مقروءة/ناقصة · doc_ok = البيانات كاملة ومربوطة.

const D = require('./db');

const LABELS = {
  no_doc: { ar: 'مفيش مستند', en: 'No document' },
  doc_unreadable: { ar: 'مستند موجود والبيانات ناقصة', en: 'Document present, data incomplete' },
  doc_expired: { ar: 'محتاجة مراجعة', en: 'Needs review' },
  doc_ok: { ar: 'المستند والبيانات مكتملة', en: 'Document and data complete' }
};

// الإعداد القديم كان بيسمّي الرخصة «ترخيص» — بنوحّد الاسم على اللي متسجل في المرفقات
const ALIAS = { 'ترخيص': 'رخصة عربية', 'رخصة عربية': 'رخصة عربية', 'رخصة العربية': 'رخصة عربية', 'التأمين': 'التأمين' };
const DEFAULT_REQUIRED = ['رخصة عربية'];
const EN_KIND = { 'رخصة عربية': 'Vehicle licence', 'التأمين': 'Insurance' };

function requiredFor(type) {
  let map = {};
  try { map = (D.getSettings() || {}).vehicle_required_docs || {}; } catch (e) { map = {}; }
  const raw = map[String(type || '')] || map['*'] || DEFAULT_REQUIRED;
  const out = [];
  for (const k of (Array.isArray(raw) ? raw : DEFAULT_REQUIRED)) {
    const c = ALIAS[String(k || '').trim()] || String(k || '').trim();
    if (c && out.indexOf(c) < 0) out.push(c);
  }
  return out.length ? out : DEFAULT_REQUIRED;
}

const FIELDS = [
  { k: 'type', ar: 'نوع العربية', en: 'Vehicle type' },
  { k: 'gross_kg', ar: 'الوزن الإجمالي', en: 'Gross weight' },
  { k: 'empty_kg', ar: 'الوزن الفارغ', en: 'Empty weight' },
  { k: 'axle_config', ar: 'تركيبة المحاور', en: 'Axle configuration' }
];

function missingFields(t) {
  const r = t || {};
  return FIELDS.filter((f) => {
    const v = r[f.k];
    if (v == null) return true;
    if (typeof v === 'number') return !(v > 0);
    return String(v).trim() === '';
  });
}

// تاريخ انتهاء الرخصة: الفاضي مش «منتهية» — الفاضي مجهول. التاريخ اللي عدّى = منتهية.
// 2026-12-15 (قرار main): التاريخ ده «آخر تاريخ معروف» مش حالة النهاردة — المصدر ممكن يكون قديم.
// الحالة الداخلية اسمها doc_expired زي ما هي، والمعروض للناس «محتاجة مراجعة».
function expiryOf(t) {
  const v = String((t && (t.head_exp || t.insurance_exp)) || '').trim();
  if (!v) return { date: null, days: null, expired: false, source: null, label: null };
  const d = new Date(v + 'T00:00:00Z');
  if (isNaN(d.getTime())) return { date: null, days: null, expired: false, source: null, label: null };
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  const src = String((t && t.head_exp_source) || '').trim() || null;
  const mon = v.slice(5, 7).replace(/^0/, '');
  const label = days > 0 ? 'آخر تاريخ معروف: ' + v.slice(0, 10) + (src ? ' · المصدر ' + src : '') + ' · محتاجة مراجعة' : 'سارية حسب آخر تاريخ معروف: ' + v.slice(0, 10);
  return { date: v.slice(0, 10), days: days, expired: days > 0, source: src, label: label, month: mon };
}

function stateFrom(kinds, t) {
  const have = new Set((kinds || []).map((k) => ALIAS[String(k || '').trim()] || String(k || '').trim()));
  const req = requiredFor(t && t.type);
  const missDocs = req.filter((k) => !have.has(k));
  const missFields = missingFields(t);
  const exp = expiryOf(t);
  const status_code = missDocs.length ? 'no_doc' : missFields.length ? 'doc_unreadable' : exp.expired ? 'doc_expired' : 'doc_ok';
  return {
    status_code: status_code,
    label: LABELS[status_code],
    docs_incomplete: status_code !== 'doc_ok',
    missing_docs: missDocs.map((k) => ({ kind: k, ar: k, en: EN_KIND[k] || k })),
    missing_fields: missFields,
    expiry: exp.date,
    expiry_source: exp.source || null,
    expiry_label: exp.label || null,
    days_expired: exp.expired ? exp.days : null,
    have_docs: [...have]
  };
}

function kindsOf(code) {
  try { return D.db.prepare("SELECT kind FROM attachments WHERE entity='trucks' AND ref_code=?").all(String(code || '')).map((r) => r.kind); } catch (e) { return []; }
}

function truckOf(code) {
  try { return D.db.prepare('SELECT code,type,gross_kg,empty_kg,axle_config FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; }
}

function stateOf(code) {
  const t = truckOf(code);
  if (!t) return { status_code: 'no_doc', label: LABELS.no_doc, docs_incomplete: true, missing_docs: [], missing_fields: [], unknown_truck: true };
  return stateFrom(kindsOf(code), t);
}

// خريطة مستندات كل العربيات من استعلام واحد — للاستخدام في الحلقات (computeAll)
function loadAll() {
  const m = new Map();
  try {
    for (const r of D.db.prepare("SELECT ref_code, kind FROM attachments WHERE entity='trucks'").all()) {
      const k = String(r.ref_code || '');
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(r.kind);
    }
  } catch (e) { return m; }
  return m;
}

// الفلاج: false (افتراضي) = تحذير والنقلة تعدي · true = منع صريح. البوابة نفسها ثابتة، اللي بيتغير هو التطبيق.
function enforce() {
  try { const S = D.getSettings() || {}; return S.docs_gate_enforce === true; } catch (e) { return false; }
}

// 2026-12-17 (قرار محمد): أعمدة التأمين وصورة السواق — فحص عند التشغيل بدل ALTER صامت (نفس قاعدة auth_tokens).
const NEED_COLS = ['insurance_doc_id', 'driver_photo_state', 'driver_photo_note'];
// 2026-12-17 (أمر main): قاعدة التدريب الفاضية بتتبني من غير الميجريشن، فالسيرفر ماكانش بيقوم
// في الاختبارات. في وضع التدريب بس (restore-drill + .drill) بنضيف الأعمدة بنفس تعريف الميجريشن.
// على أي قاعدة تانية السلوك زي ما هو: رمي صريح.
const DRILL_TYPES = { insurance_doc_id: 'INTEGER', driver_photo_state: 'TEXT', driver_photo_note: 'TEXT' };
function isDrillDb() {
  try {
    const dd = String(process.env.DATA_DIR || '');
    if (!dd || dd.indexOf('restore-drill') < 0) return false;
    return require('fs').existsSync(require('path').join(dd, '.drill'));
  } catch (e) { return false; }
}
function checkColumns(db) {
  const d = db || D.db;
  let have = new Set(d.prepare("SELECT name FROM pragma_table_info('trucks')").all().map((r) => r.name));
  let miss = NEED_COLS.filter((c) => !have.has(c));
  if (miss.length && isDrillDb()) {
    for (const c of miss) { try { d.prepare('ALTER TABLE trucks ADD COLUMN ' + c + ' ' + DRILL_TYPES[c]).run(); } catch (e) {} }
    have = new Set(d.prepare("SELECT name FROM pragma_table_info('trucks')").all().map((r) => r.name));
    miss = NEED_COLS.filter((c) => !have.has(c));
  }
  if (miss.length) throw new Error('trucks ناقصه أعمدة: ' + miss.join(', ') + ' — شغّل schema/migrations/2026-12-17-trucks-insurance-driverphoto.sql على القاعدة قبل التشغيل');
  return true;
}
module.exports = { stateOf, stateFrom, loadAll, requiredFor, missingFields, LABELS, FIELDS, DEFAULT_REQUIRED, enforce, expiryOf, checkColumns };
