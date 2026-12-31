'use strict';
// ============================================================================
// BOL-DEV-COMMENT-PRINTED — تعليق مطوّر كان جوه template literal في bol.js فبيتطبع على ورقة
//   الشاحن: «// قرار محمد ٢٨ ديسمبر: هاتف السائق مابين أطراف مقدّمي الخدمة بس».
//   الفحص بيطبع نسخ البوليصة الحقيقية ويتأكد إن مفيش تعليق كود في أي نسخة.
//   node test/BOL-DEV-COMMENT-PRINTED.test.js
// ============================================================================
const N = require('./_named')('BOL-DEV-COMMENT-PRINTED');
const B = N.req('bol');

const bol = B.issue({ opCode: 'OP-DC-1', snapshot: { route: { from_place: 'القاهرة', to_place: 'أسيوط' }, cargo: { desc: 'حديد', tons: 20 }, truck: { plate: 'ABC-999', driver: { name: 'سواق', phone: '01000000088', license_no: 'L-9' } }, money: { client_total: 50000 } }, isTest: true }, 'mohamed');
const full = B.get(bol.id);

for (const lay of ['client', 'driver', 'carrier']) {
  let html = '';
  try { html = B.printHtml(full, lay, { gate: false }) || ''; } catch (e) { html = ''; }
  N.ok(html.length > 500, 'نسخة ' + lay + ' بتتطبع', 'طول: ' + html.length);
  N.ok(!/\/\/\s*قرار محمد/.test(html), 'نسخة ' + lay + ' من غير تعليق المطوّر');
  N.ok(!/\/\/ قرار/.test(html), 'نسخة ' + lay + ' من غير أي «// قرار» في النص');
}
if (typeof N.done === 'function') N.done();
