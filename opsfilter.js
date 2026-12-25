'use strict';
// opsfilter.js — فلتر واحد للنقلات الملغاة (CANCELLED-TRIP-NOT-FILTERED)
//
// الملغاة بتتكتب في operations بنفس الجدول، وأي قراءة من غير فلتر حالة بتعدّها
// شغل حقيقي: عدّادات، مديونيات، تقارير، تسويات. الفلتر هنا مرة واحدة عشان كل
// استعلام جديد يستخدمه بدل ما يكتب الشرط بنفسه (وبالتالي ينساه).
const CANCELLED = 'ملغاة';
// شرط SQL جاهز — alias هو اسم الجدول في الاستعلام، مثال: FROM operations o → active('o')
function active(alias) {
  const a = alias ? String(alias) + '.' : '';
  return "COALESCE(" + a + "status,'') <> '" + CANCELLED + "'";
}
function isCancelled(row) { return String((row && row.status) || '').trim() === CANCELLED; }
function onlyActive(rows) { return (Array.isArray(rows) ? rows : []).filter((r) => !isCancelled(r)); }
module.exports = { CANCELLED, active, isCancelled, onlyActive };
