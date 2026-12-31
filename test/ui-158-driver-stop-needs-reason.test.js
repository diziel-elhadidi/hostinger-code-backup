'use strict';
// UI-158: إيقاف السواق لازم تأكيد وسبب، ولو عليه رحلة جارية لازم تأكيد صريح — والسيرفر بيمنع.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const ag = fs.readFileSync(path.join(__dirname, '..', 'agent.js'), 'utf8');
const i = app.indexOf("const on = x.status !== 'نشط';");
const ui = i >= 0 ? app.slice(i, i + 1200) : '';
console.log('UI-158 — إيقاف سواق بسبب');
// ٣١ ديسمبر — تصحيح الفحص نفسه: نص التأكيد بقى ملفوف في trf() (I18N-SPLIT-STRINGS-1143)،
// فالفحص القديم كان بيدوّر على askConfirm('توقف السواق حرفيًا ويفشل رغم إن التأكيد موجود (app.js:16239).
t(/askConfirm\((?:trf\()?'توقف السواق/.test(ui), 'الشاشة بتطلب تأكيد قبل الإيقاف');
t(/askText\('سبب الإيقاف/.test(ui), 'الشاشة بتطلب سبب مكتوب');
t(/reason: why, confirm_open: true/.test(ui), 'السبب والتأكيد بيتبعتوا للسيرفر');
t(/if \(why === null\) return;/.test(ui), 'لو المستخدم لغى مايتوقفش السواق');
t(/why.length < 5/.test(ag), 'السيرفر بيرفض إيقاف من غير سبب (٥ حروف على الأقل)');
t(/confirm_open === true/.test(ag), 'السيرفر بيرفض إيقاف سواق عليه رحلة جارية من غير تأكيد صريح');
t(/open_trips: openTrips/.test(ag), 'عدد الرحلات المفتوحة بيتسجل في الأوديت');
t(/إيقاف سواق عليه رحلة جارية/.test(ag), 'التشغيل بيتنبه لو اتوقف سواق عليه رحلة');
t(/on \? 'agent_driver_activate'/.test(ag), 'التشغيل لسه من غير سبب (زي ما هو)');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
