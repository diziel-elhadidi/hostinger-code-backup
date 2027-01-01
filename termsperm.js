'use strict';
// termsperm.js — 2026-12-18 (بند ١٧٣): منع التعديل الصامت لشروط النقل بعد بدء رحلة.
// الصلاحية المستقلة (مين يقدر يعدّل) بقت في scope.js باسم terms_edit.
// اللي هنا: قاعدة زمنية — الشروط السارية على رحلة شغالة ما تتغيّرش تحتها.
const OPEN_TRIP_STATES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

function termsEditError(openTrips) {
  const n = Number(openTrips);
  if (!Number.isFinite(n) || n <= 0) return null;
  return 'يوجد ' + n + ' نقلة مفتوحة — عدّل شروط النقل بعد ما تتقفل';
}

module.exports = { termsEditError, OPEN_TRIP_STATES };
