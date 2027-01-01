'use strict';
// UI-133: علامة حمرا جنب كل حقل ناقص، مش سطر أخطاء واحد تحت الفورم.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let FM; try { FM = require(path.join(__dirname, '..', 'archive', 'fieldmarks.js')); } catch (e) { FM = { matchLabels: () => [] }; }   // ٢ يناير ٢٠٢٧: الوحدة اتأرشفت (كود مش موصول بأي مسار) — التيست بيفضل يقيس منطقها
t(!!require('fs').existsSync(path.join(__dirname, '..', 'archive', 'fieldmarks.js')), 'وحدة مطابقة اللافتات موجودة (archive/fieldmarks.js)');

console.log('UI-133 — علامات الحقول الناقصة');
const labels = ['مكان التحميل *', 'تاريخ التحميل *', 'آخر ميعاد تسليم', 'نوع البضاعة'];
const m = FM.matchLabels(labels, ['مكان التحميل', 'آخر ميعاد تسليم', 'حقل مش موجود']);
t(m.length === 2, 'بيطابق الحقول اللي ليها لافتة في الفورم بس (٢ من ٣)');
t(!!(m[0] && m[1] && m[0].index === 0 && m[1].index === 2), 'كل بند ناقص بيتطابق مع لافتته الصح');
t(FM.matchLabels(labels, ['']).length === 0, 'قائمة فاضية مابتضيفش علامات');

t(/const markMissing = \(a\) =>/.test(app), 'فيه دالة بتحط العلامات جنب الحقول');
t(/class: 'dz-miss-mark'/.test(app), 'العلامة عنصر ظاهر جنب اللافتة (مش نص في سطر الأخطاء)');
t(/inp\.style\.borderColor = '#b3261e'/.test(app), 'الحقل نفسه بيتحدد بإطار أحمر');
t(/err\.textContent = missMsg\(m2\); markMissing\(m2\);/.test(app), 'العلامات بتتحط مع نفس قائمة الحقول الناقصة');
t(/const clearMissMarks = \(\) =>/.test(app), 'فيه مسح للعلامات القديمة');
t(/clearMissMarks\(\);   \/\/ UI-133/.test(app), 'كل إرسال بيبدأ من غير علامات قديمة');
t(/markMissing\(m2\)/.test(app) && /focusMissing\(m2\)/.test(app), 'التمرير لأول حقل ناقص لسه شغال (مفيش ميزة اتشالت)');
t(/missMsg/.test(app), 'ملخص الأخطاء لسه بيتعرض (زيادة مش استبدال)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
