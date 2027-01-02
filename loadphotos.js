'use strict';
// DRIVER-PHOTO-TWO-PATHS-SILENT (٤٠٢٧)
// ----------------------------------------------------------------------------
// صورة الشحنة كانت بتتحفظ من مسارين مختلفين على نفس شاشة الرحلة، وكل مسار بيكتب
// في مكان تاني، وكل بوابة بتقرا مكان واحد:
//   • زرار «صورة التحميل»  ⇒ POST /api/driver/load-photo ⇒ attachments(kind='صور التحميل')
//   • أحداث المراحل (المسار الجديد) ⇒ POST /api/driver/stage-event ⇒ driver_stage_events
//     (kind='photo', slot='cargo') + attachments(kind='صورة')
// النتيجة: السواق يصوّر، الرفع يرجع ٢٠٠، وبعدها بوابة «تم التحميل» تقول «صوّر الشحنة»
// — فشل صامت من ناحية السواق: الصورة اتحفظت في مكان البوابة مش شايفاه.
//
// الملف ده مصدر واحد لعدّ صور التحميل: بيقرا المكانين. أي بوابة أو عدّاد بيتكلم عن
// «صورة التحميل» لازم يعدّي من هنا — مش استعلام مكتوب بالإيد في كل ملف.
const D = require('./db');

const LOAD_KIND = 'صور التحميل';

function attachmentCount(op) {
  try {
    return D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get(String(op || ''), LOAD_KIND).c;
  } catch (e) { return 0; }
}

// صور البضاعة اللي اتسجلت من مسار أحداث المراحل (slot='cargo') — نفس الصورة، مكان تاني
function stageEventCargoCount(op) {
  try {
    return D.db.prepare("SELECT COUNT(*) c FROM driver_stage_events WHERE trip_code=? AND kind='photo' AND json_extract(payload_json,'$.slot')='cargo'").get(String(op || '')).c;
  } catch (e) { return 0; }   // الجدول مش موجود = مفيش أحداث مراحل على القاعدة دي
}

// صور التحميل على النقلة من أي مسار
function count(op) {
  const a = attachmentCount(op), b = stageEventCargoCount(op);
  return (+a || 0) + (+b || 0);
}

// خريطة {كود النقلة: عدد} — للاستعلامات المجمّعة (لوحة/قائمة ناقص)
function mapAll() {
  const m = new Map();
  try {
    for (const r of D.db.prepare("SELECT ref_code, COUNT(*) c FROM attachments WHERE entity='operations' AND kind=? GROUP BY ref_code").all(LOAD_KIND)) {
      const k = String(r.ref_code || ''); if (k) m.set(k, (m.get(k) || 0) + (+r.c || 0));
    }
  } catch (e) { /* مخزن المرفقات مش مقروء — بنكمّل بالمسار التاني */ }
  try {
    for (const r of D.db.prepare("SELECT trip_code, COUNT(*) c FROM driver_stage_events WHERE kind='photo' AND json_extract(payload_json,'$.slot')='cargo' GROUP BY trip_code").all()) {
      const k = String(r.trip_code || ''); if (k) m.set(k, (m.get(k) || 0) + (+r.c || 0));
    }
  } catch (e) { /* مفيش أحداث مراحل */ }
  return m;
}

module.exports = { count, mapAll, attachmentCount, stageEventCargoCount, LOAD_KIND };
