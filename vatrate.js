'use strict';
// ============================================================================
// vatrate.js — مصدر واحد لنسبة ضريبة القيمة المضافة (قرار main ٢ يناير ٢٠٢٧)
// ----------------------------------------------------------------------------
// قاعدة محمد المكتوبة: «صفر نسبة مكتوبة في الكود — كل نسبة من الإعدادات».
//   • النسبة من الإعدادات (settings.vat_rate)، أو من النقلة نفسها (c_vat_rate) لو مسجّلة.
//   • مش مسجّلة ⇒ **رفض صريح بصوت عالي** (VAT_RATE_NOT_SET) — مفيش ٠٫١٤ بصمت.
//   • الترحيل بيزرع ٠٫١٤ في الإعدادات مرة واحدة، عشان كل فاتورة كانت بتطلع ١٤٪ تفضل ١٤٪
//     ومفيش فاتورة تتوقف يوم النشر.
// كل مسارات الضريبة (invoices · compute · bol · docsen) بتقرا من هنا — مفيش نسخة محلية تانية.
// ============================================================================
const KEY = 'vat_rate';
const SEED = 0.14;

function D() { return require('./db'); }

// النسبة المسجّلة (أو null لو مش مسجّلة/غلط)
function settingsRate() {
  // بنقرا الصف المسجّل نفسه مش getSettings(): getSettings بيدمج الافتراضيات،
  //   وده اللي كان بيخلي ٠٫١٤ تطلع «مسجّلة» وهي مش مسجّلة (نفس العيب اللي بنقفله).
  try {
    const row = D().db.prepare('SELECT v FROM settings WHERE k=?').get(KEY);
    if (!row) return null;
    let v = row.v;
    if (typeof v === 'string') v = v.replace(/^"|"$/g, '').trim();
    const n = Number(v);
    return (Number.isFinite(n) && n > 0 && n <= 1) ? n : null;
  } catch (e) { return null; }
}

// الزرع مرة واحدة — مش بيكتب لو فيه نسبة صالحة
function seed() {
  // الترحيل مرة واحدة لكل قاعدة: بعد كده لو النسبة اتشالت، الكود بيرفض ومش بيرجع يزرعها.
  try {
    if (settingsRate() != null) return { seeded: false, value: settingsRate() };
    const d = D();
    let done = null;
    try { done = d.db.prepare('SELECT v FROM settings WHERE k=?').get(KEY + '_seeded'); } catch (e) { }
    if (done) return { seeded: false, value: null, reason: 'already-migrated' };
    d.setSetting(KEY, SEED);   // جدول settings عندنا (k,v) — الكتابة من الدالة الرسمية بس
    try { d.setSetting(KEY + '_seeded', new Date().toISOString()); } catch (e) { }
    try { d.audit('system', 'vat_rate_seeded', 'settings', KEY, { value: SEED }); } catch (e) { }
    return { seeded: true, value: SEED };
  } catch (e) { return { seeded: false, error: String((e && e.message) || e) }; }
}

// النسبة السارية: النقلة أولًا (لو مسجّلة وصالحة)، وبعدها الإعدادات، وبعدها رفض
function rate(op) {
  if (op && op.c_vat_rate != null && String(op.c_vat_rate).trim() !== '') {
    const n = Number(op.c_vat_rate);
    if (Number.isFinite(n) && n > 0 && n <= 1) return n;
  }
  const r = settingsRate();
  if (r != null) return r;
  const e = new Error('نسبة الضريبة مش مسجّلة — افتح الإعدادات ← «ضريبة القيمة المضافة» وسجّلها (٠٫١٤ = ١٤٪) الأول');
  e.code = 'VAT_RATE_NOT_SET'; e.key = KEY; e.status = 400;
  throw e;
}

module.exports = { KEY, SEED, rate, settingsRate, seed };
