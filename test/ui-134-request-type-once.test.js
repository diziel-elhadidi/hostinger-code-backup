'use strict';
// UI-134: العميل بيختار نوع الطلب مرة واحدة، والأسماء موحّدة («طلبات متعددة» / «عقد مفتوح»).
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

console.log('UI-134 — نوع الطلب مرة واحدة وأسماء موحّدة');
t(!/'عقود طويلة'/.test(app.split('const types =')[1].split('\n')[0]), '«عقود طويلة» اتشالت من أزرار الأنواع');
t(/'عقد مفتوح', 'عقد مفتوح'/.test(app), 'الاسم بقى «عقد مفتوح» زي شاشة نوع الطلب');
t(/'طلبات متعددة', 'طلبات متعددة'/.test(app), 'الاسم بقى «طلبات متعددة» بدل «نقلات متعددة»');
t(/k === 'طلبات متعددة' \|\| k === 'نقلات متعددة'/.test(app), 'لو وصل الاسم القديم من لينك قديم بيتعامل معاه (مفيش كسر)');
t(/k === 'عقد مفتوح' \|\| k === 'عقود طويلة'/.test(app), 'نفس الشيء لعقد مفتوح');
t(/const prefType = String\(\(typeof PORTAL !== 'undefined'/.test(app), 'الفورم بيقرأ النوع اللي العميل اختاره قبل كده');
t(/if \(prefType\) \{ scopeP\.value = prefType; \}/.test(app), 'النوع بيتحط جاهز في الفورم');
t(/if \(prefType\) scopeP\.style\.display = 'none'/.test(app), 'سؤال «محلي ولا دولي» مابيتكررش جوه الفورم');
t(/scopeChip \|\| scopeP/.test(app), 'بدل السؤال المكرر بيظهر سطر ثابت بنوع النقل');
t(/const REQ_KINDS = \[\['single', 'نقلة واحدة'/.test(app), 'شاشة نوع الطلب لسه شغالة (مفيش ميزة اتشالت)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
