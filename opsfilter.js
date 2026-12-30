'use strict';
// opsfilter.js — فلتر واحد للنقلات الملغاة (CANCELLED-TRIP-NOT-FILTERED)
//
// الملغاة بتتكتب في operations بنفس الجدول، وأي قراءة من غير فلتر حالة بتعدّها
// شغل حقيقي: عدّادات، مديونيات، تقارير، تسويات. الفلتر هنا مرة واحدة عشان كل
// استعلام جديد يستخدمه بدل ما يكتب الشرط بنفسه (وبالتالي ينساه).
// ٢٥ ديسمبر ٢٠٢٦ (مراجعة كلود على 44d2f024 · بند-٢): «ملغاة»/«ملغي»/«ملغى» كانوا
// بيفلتوا من الفلتر لأن المقارنة كانت على رسم واحد. المفردات بقت من statuskeys.js —
// المقارنة بس، ومفيش أي قيمة مخزّنة بتتغيّر.
const SK = require('./statuskeys');
const CANCELLED = 'ملغاة'; // القيمة المرجعية (متوافقة مع اللي قبل كده)
const CANCELED = SK.LISTS.CANCELED;
const SQL_LIST = CANCELED.map((v) => "'" + String(v).replace(/'/g, "''") + "'").join(',');
// شرط SQL جاهز — alias هو اسم الجدول في الاستعلام، مثال: FROM operations o → active('o')
function active(alias) {
  const a = alias ? String(alias) + '.' : '';
  return "COALESCE(" + a + "status,'') NOT IN (" + SQL_LIST + ")";
}
function isCancelled(row) { return SK.isCanceled(row && row.status); }
function onlyActive(rows) { return (Array.isArray(rows) ? rows : []).filter((r) => !isCancelled(r)); }
module.exports = { CANCELLED, CANCELED, active, isCancelled, onlyActive };
