'use strict';
// UI-136: طلب التعديل بيشتغل (الحقول المقفولة بتقبل اقتراح) وفيه لينك للشاشة من صفحة الطلب.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

console.log('UI-136 — طلب تعديل بيانات الطلب');
t(!/if \(!editable\) \{ el\.setAttribute\('disabled'/.test(app), 'الحقول المقفولة مابقتش disabled');
t(/data-change-request/.test(app), 'الحقل المقفول معلَّم إن تعديله بيروح طلب للتشغيل');
t(/تعديله بيروح طلب للتشغيل/.test(app), 'الشاشة بتوضح للعميل إن الحقل ده طلب تعديل مش تعديل مباشر');
t(/for \(const \[k\] of REQ_EDIT_FIELDS\) \{ const it = IN\[k\]; if \(!it \|\| it\.editable\) continue; const v = String\(it\.el\.value/.test(app), 'الزرار بيجمع التغيير من الحقل اللي كان مقفول (بقى يقدر يقراه)');
t(/if \(!Object\.keys\(changes\)\.length\) return toast\('غيّر حقل واحد على الأقل/.test(app), 'رسالة «غيّر حقل واحد» فضلت للدالة الصح (مش بتطلع دايمًا)');
t(/#\/requests\/' \+ encodeURIComponent\(code\) \+ '\/edit'/.test(app), 'فيه لينك من صفحة الطلب لشاشة التعديل');
t(/portalShell\('order', h\('div', \{\}, back, editBox, cancelBox\)/.test(app), 'الزرار ظاهر في صفحة الطلب');
t(/const saveDirect = async \(\) =>/.test(app), 'التعديل المباشر للحقول المسموحة لسه شغال');
t(/portal\/request-changes/.test(app), 'إرسال طلب التعديل للتشغيل لسه شغال');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
