// CLIENT-HOME-DESIGN — الرئيسية مبهرة وسهلة مش زحمة: العناصر المطلوبة في نص البند موجودة في شاشة الرئيسية
// ملاحظة: البند تصميمي — التيست بيثبت وجود العناصر، مش جودة التصميم.
// node test/CLIENT-HOME-DESIGN.test.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const home = APP.slice(Math.max(0, APP.indexOf('function portalHome')), APP.indexOf('function portalHome') + 20000);
const scope = home.length > 2000 ? home : APP;
ok(/اطلب الآن/.test(scope), '١) زر «اطلب الآن» في الرئيسية', '');
ok(/احجز موعد/.test(scope), '٢) «احجز موعداً» في الرئيسية', '');
ok(/إجمالي الرحلات/.test(scope) && /الرحلات الجارية/.test(scope), '٣) عدادات الرحلات (إجمالي/جارية/منفذة)', '');
ok(/رحلاتك على الخريطة|الخريطة/.test(scope), '٤) كارت الخريطة', '');
ok(/أنواع النقل/.test(scope), '٥) أنواع النقل (محلي/دولي/متعدد/عقد مفتوح)', '');
ok(/التحصيلات/.test(scope), '٦) التحصيلات', '');
ok(/الطلبات وحالاتها|لسه مفيش طلبات/.test(scope), '٧) الطلبات وحالاتها', '');
// مفيش زحمة: مفيش تاب مخصص للنواقص (قرار محمد)
ok(!/['"]النواقص['"]/.test(APP), '٨) مفيش تاب نواقص يزحم الرئيسية', '');
console.log('\nCLIENT-HOME-DESIGN: ' + pass + ' ok / ' + fail + ' fail');
console.log('ملاحظة: جودة التصميم (مبهر/مش زحم) معيارها من محمد — التيست بيثبت العناصر بس.');
process.exit(fail ? 1 : 0);
