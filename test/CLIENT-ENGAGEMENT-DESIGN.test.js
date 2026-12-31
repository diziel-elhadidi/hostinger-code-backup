// CLIENT-ENGAGEMENT-DESIGN — تجربة تجيب العميل كل يوم: عناصر التفاعل اليومي موجودة في بوابة العميل
// ملاحظة: البند تصميمي — التيست بيثبت وجود عناصر التفاعل، مش جودة التصميم.
// node test/CLIENT-ENGAGEMENT-DESIGN.test.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/الإشعارات/.test(APP) && /NTF/.test(APP), '١) جرس إشعارات + عدّاد', '');
ok(/المساعد|assistant/i.test(APP), '٢) مساعد داخل البوابة', '');
ok(/العشاء|الفجر|مواقيت|الصلاة/.test(APP), '٣) مواقيت الصلاة في الهيدر', '');
ok(/صوت الإشعار|مارش/.test(APP), '٤) تفضيل صوت الإشعار', '');
ok(/الإحالة|referral/.test(APP), '٥) الإحالة (يرجّع العميل)', '');
ok(/رحلاتك على الخريطة/.test(APP), '٦) متابعة الرحلات على الخريطة (سبب رجوع يومي)', '');
console.log('\nCLIENT-ENGAGEMENT-DESIGN: ' + pass + ' ok / ' + fail + ' fail');
console.log('ملاحظة: «مبهر وتفاعلي» معياره من محمد — التيست بيثبت العناصر اللي بتحقق التفاعل اليومي.');
process.exit(fail ? 1 : 0);
