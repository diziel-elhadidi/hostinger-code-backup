'use strict';
// test/ui-229-truck-icon-paths.test.js — UI-229
// العيب: مصفوفة أيقونة trucks فيها عنصر قايمة اتلزق بالغلط (['bulk-orders','bulk-orders'])
// فبيتحط كـpath في الـSVG. وكمان سطر NAV.push مكرر حرفيًا فبيظهر بنود مكررة في القايمة.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const m = SRC.match(/trucks: \[([^\]]*)\]/);
ok(!!m, 'مصفوفة أيقونة trucks موجودة');
const arr = m ? m[1] : '';
ok(!/bulk-orders/.test(arr), 'مفيش عنصر قايمة جوّه مسارات الأيقونة');
ok(/^'M3 7h11v9H3z'/.test(arr.trim()), 'المسار الأول لسه مسار SVG صحيح');
const dup = SRC.split('\n').filter(l => l.startsWith("NAV.push(['payplan', 'خطة سداد النقلات']"));
ok(dup.length === 1, 'سطر NAV.push مكرر اتشال (مرة واحدة بس)', dup.length);
console.log('\nui-229: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
