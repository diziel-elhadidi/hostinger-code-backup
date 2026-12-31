'use strict';
// cargoguard.js — DEF-362 (٣١ ديسمبر ٢٠٢٦، أمر main): «مادة ممنوعة» آلية، مش رفض تلقائي.
//   العلم hazardous بيتحظر أصلًا (hazmat.js)، لكن نص البضاعة حر — فأي حد يكتب «متفجرات» في خانة البضاعة
//   كان بيعدّي عادي. القايمة القصيرة دي بتوقف الطلب على **مراجعة التشغيل** مش بترفضه:
//   الرفض التلقائي بيمنع شحنات مشروعة (نفس الاسم ممكن يبقى وصف تجاري أو مادة خام مصرح بها).
const D = require('./db');
const WORDS = [
  'متفجرات', 'متفجر', 'بارود', 'ذخيرة', 'أسلحة', 'اسلحة', 'مخدرات', 'حشيش', 'كوكايين',
  'غاز سام', 'مادة سامة', 'اشعاعي', 'إشعاعي', 'نووي',
];
const norm = (s) => String(s == null ? '' : s)
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ');
// بيرجّع الكلمات اللي اتلقطت (فاضية = مفيش)
function scan() {
  const text = norm(Array.prototype.slice.call(arguments).filter(Boolean).join(' '));
  if (!text) return [];
  const out = [];
  for (const w of WORDS) { const n = norm(w); if (n && text.indexOf(n) >= 0 && out.indexOf(w) < 0) out.push(w); }
  return out;
}
// العلامة اللي بتتحفظ على الطلب: عمود مستقل + بادئة في الملاحظات (تظهر في كل الشاشات من غير تعديل واجهة)
function ensure() {
  try { if (!D.db.prepare("SELECT 1 FROM pragma_table_info('offers') WHERE name='cargo_review_reason'").get()) D.db.exec('ALTER TABLE offers ADD COLUMN cargo_review_reason TEXT'); } catch (e) { }
}
function markText(hits) { return 'مراجعة بضاعة: ' + hits.join(' · '); }
module.exports = { WORDS, scan, ensure, markText };
