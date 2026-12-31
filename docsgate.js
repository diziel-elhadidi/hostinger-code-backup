'use strict';
// 2026-12-15 (قرار main): حالة مستندات المركبة — تلات حالات مقفولة: no_doc / doc_unreadable / doc_ok.
// المصدر الوحيد للحالة. أي مسار يحتاج الحالة يعدي من هنا: الحاسبة، شاشة الأسطول، قائمة النواقص، الاعتماد.
// no_doc = لا صورة مستند مطلوب · doc_unreadable = فيه صورة لكن بيانات الرخصة غير مقروءة/ناقصة · doc_ok = البيانات كاملة ومربوطة.

const D = require('./db');

const LABELS = {
  no_doc: { ar: 'لا يوجد مستند', en: 'No document' },
  doc_unreadable: { ar: 'مستند موجود والبيانات ناقصة', en: 'Document present, data incomplete' },
  doc_expired: { ar: 'تحتاج مراجعة', en: 'Needs review' },
  doc_ok: { ar: 'المستند والبيانات مكتملة', en: 'Document and data complete' }
};

// الإعداد القديم كان يسمّي الرخصة «ترخيص» — نوحّد الاسم على ما هو مسجل في المرفقات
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
  { k: 'type', ar: 'نوع الشاحنة', en: 'Vehicle type' },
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

// تاريخ انتهاء الرخصة: الفارغ ليس «منتهية» — الفارغ مجهول. والتاريخ الذي مضى = منتهية.
// 2026-12-15 (قرار main): هذا التاريخ «آخر تاريخ معروف» لا حالة اليوم — المصدر قد يكون قديمًا.
// الحالة الداخلية اسمها doc_expired زي ما هي، والمعروض للناس «تحتاج مراجعة».
function expiryOf(t) {
  const v = String((t && (t.head_exp || t.insurance_exp)) || '').trim();
  if (!v) return { date: null, days: null, expired: false, source: null, label: null };
  const d = new Date(v + 'T00:00:00Z');
  if (isNaN(d.getTime())) return { date: null, days: null, expired: false, source: null, label: null };
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  const src = String((t && t.head_exp_source) || '').trim() || null;
  const mon = v.slice(5, 7).replace(/^0/, '');
  const label = days > 0 ? 'آخر تاريخ معروف: ' + v.slice(0, 10) + (src ? ' · المصدر ' + src : '') + ' · تحتاج مراجعة' : 'سارية حسب آخر تاريخ معروف: ' + v.slice(0, 10);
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
  // DOCGATE-REJECTED-COUNTS-AS-PRESENT (٣١ ديسمبر ٢٠٢٦): كان بيقرا كل المرفقات مهما كانت حالتها،
  // فرخصة **مرفوضة** كانت بتعدّي بوابة المستندات كأنها معتمدة. قاعدة الاعتماد في مستودع المستندات
  // هي review='معتمد' — نفس قاعدة drvgate وassigngate وlicgate (licgate.js:151).
  // DOCGATE-REJECTED-COUNTS-AS-PRESENT (٣١ ديسمبر ٢٠٢٦): كان بيقرا كل المرفقات مهما كانت حالتها،
  // فرخصة **مرفوضة** كانت بتعدّي بوابة المستندات كأنها معتمدة.
  // قاعدة الاعتماد واحدة في النظام كله: COALESCE(review,'')='معتمد' — نفس حرف
  // licgate.js:177 · drvgate.js:37/54 · assigngate.js:85/132/242. أي شرط مختلف هنا بيعمل
  // بوابتين بيتخانقوا على نفس المستند.
  try { return D.db.prepare("SELECT kind FROM attachments WHERE entity='trucks' AND ref_code=? AND COALESCE(review,'')='معتمد'").all(String(code || '')).map((r) => r.kind); } catch (e) { return []; }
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

// الفلاج: false (افتراضي) = تحذير والنقلة تعدي · true = منع صريح. البوابة نفسها ثابتة، الذي يتغير هو التطبيق.
// 2026-12-23 (أمر main): البوابة كانت **بتفتح على العطل** — أي فشل في قراءة الإعدادات كان
// بيرجّع false، يعني عربية من غير وثائق سارية تعدي. وبوابة المستندات هي الحاجة الوحيدة اللي
// بتمنع عربية غير جاهزة من الشغل (docscore_approvals فاضي). بقت fail-closed، وبتقرا كل صيغ
// «شغال» مش `=== true` بس.
const TRUES = [true, 1, '1', 'true', 'نعم', 'on'];
const FALSES = [false, 0, '0', 'false', 'لا', 'off', '', null, undefined];
function enforce() {
  let v;
  try { const S = D.getSettings() || {}; v = S.docs_gate_enforce; } catch (e) {
    // فشل قراءة الإعدادات = مقفول (مش مفتوح)، وبنكتب سبب — مش صمت
    try { require('./auditfail').write({ action: 'docs_gate_read_failed', entity: 'settings', entity_id: 'docs_gate_enforce' }, e); } catch (x) {}
    return true;
  }
  if (TRUES.some((t) => v === t)) return true;
  if (FALSES.some((f) => v === f)) return false;
  try { require('./auditfail').write({ action: 'docs_gate_value_unknown', entity: 'settings', entity_id: 'docs_gate_enforce', value: String(v) }); } catch (x) {}
  return true;   // قيمة مش مفهومة = مقفول
}

module.exports = { stateOf, stateFrom, loadAll, requiredFor, missingFields, LABELS, FIELDS, DEFAULT_REQUIRED, enforce, expiryOf };
