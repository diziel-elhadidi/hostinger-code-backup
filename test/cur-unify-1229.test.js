// ٢٩ ديسمبر ٢٠٢٦: «جنيه» في الفواتير و«EGP» في الدفعات كانوا بيطلعوا صفين في الكشف — توحيد قراءة بس.
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
// نشيل تعريف normCur من الملف ونختبره
const m = src.match(/const normCur = \(v\) => \{[\s\S]*?\};/);
ok(!!m, '١) [بنيوي] دالة توحيد العملة موجودة في طبقة الكشف');
const normCur = m ? vm.runInNewContext('(function(){ ' + m[0] + ' return normCur; })()') : (x) => x;
ok(normCur('جنيه') === 'EGP', '٢) «جنيه» بقت EGP', normCur('جنيه'));
ok(normCur('EGP') === 'EGP', '٣) EGP زي ما هي', normCur('EGP'));
ok(normCur(' egp ') === 'EGP', '٤) مسافات وحروف صغيرة ما بتفرقش', normCur(' egp '));
ok(normCur('دولار') === 'USD' && normCur('USD') === 'USD', '٥) الدولار كمان موحّد', normCur('دولار'));
ok(/s\.lines\.sort|seen\.has\(key\)/.test(src), '٦) [بنيوي] الصفوف بتتدمج من غير تكرار');
ok(/s\.currencies = \[\.\.\.m\.values\(\)\]/.test(src), '٧) [بنيوي] قايمة العملات بقت بلا تكرار');
ok(!/UPDATE .*currency/i.test(src.slice(src.indexOf('const normCur'), src.indexOf('const normCur') + 3000)), '٨) [بنيوي] مفيش أي تعديل على البيانات — توحيد قراءة بس');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
