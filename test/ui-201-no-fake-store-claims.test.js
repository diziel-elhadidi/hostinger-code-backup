'use strict';
// UI-201: مفيش ادعاء إن التطبيق منشور على جوجل بلاي، ومفيش تعليم يخوّف العميل بسماح تثبيت من المتصفح.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const sheet = app.slice(app.indexOf('function appsSheet()'), app.indexOf('function appsBtn('));
console.log('UI-201 — مفيش وعود نشر مش حقيقية');
t(!/جاية قريب/.test(sheet), 'مفيش «جاية قريب» في نافذة التطبيقات');
// ⚠ تحديث ٢٩ ديسمبر ٢٠٢٦: التلات تطبيقات بقت منشورة فعلًا على Google Play (اتأكد من صفحات المتجر:
//   app.diziel.client · app.diziel.partner · app.diziel.staff). القديم كان بيمنع ادعاء النشر — الادعاء بقى حقيقي.
//   الممنوع اللي فضل: «جاية قريب» أو ادعاء نشر من غير لينكات متجر حقيقية في الكود.
t(/متاحة على Google Play/.test(sheet), 'بتقول الحقيقة: التطبيقات متاحة على Google Play');
const _ps = (app.match(/const PLAY_STORE = \{[\s\S]*?\};/) || [''])[0];
t(['app.diziel.client', 'app.diziel.partner', 'app.diziel.staff'].every((id) => _ps.indexOf(id) >= 0), 'اللينكات بتاعة المتجر للتلاتة موجودة في الكود');
t(/نسخة الويب/.test(sheet) && /مش عايز تثبيت خالص/.test(sheet), 'بتدّي بديل واضح من غير تثبيت');
t(/دوس «جوجل بلاي» ونزّل التطبيق من المتجر/.test(sheet), 'شرح التثبيت بقى طبيعي مش مخيف (تثبيت من المتجر)');
t(!/اسمح بتثبيت التطبيقات/.test(sheet), 'مفيش لغة «اسمح بتثبيت التطبيقات» المخيفة');
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد: «مش عاوز ملفات الـapk، كل التوجيه على جوجل بلاي»): زرار الملف اتشال
// بقرار — اللي بيتأكد منه التيست دلوقتي إن الورقة مفيهاش ملف تحميل، والمتجر هو الطريق الوحيد.
t(!/\.apk/i.test(sheet) && !/APK\[/.test(sheet), 'مفيش زرار ملف تطبيق — المتجر هو الطريق الوحيد');
console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
