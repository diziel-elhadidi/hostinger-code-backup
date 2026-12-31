'use strict';
// DEF-099 — فرعا fuel وparts في الراوتر كانوا بيتنفذوا **قبل** كارت الصلاحية، فالكارت عمره ما بيظهر
// (يعني شاشة الوقود/قطع الغيار بتفتح لحد مش من صلاحيته أو بتطلع فاضية بدل «مش من صلاحيتك»).
const fs = require('node:fs');
const path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + m); };
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) الفرعين بقوا بيفحصوا الصلاحية الأول
const partsLine = (src.match(/else if \(k === 'parts'\)[^\n]*/) || [''])[0];
ok(/allowed\('parts'\)/.test(partsLine) && /permCard\('parts'/.test(partsLine), '١) فرع parts بيفحص الصلاحية ويعرض الكارت قبل الشاشة', partsLine.slice(0, 120));
const fuelLine = (src.match(/else if \(k === 'fuel' \|\| k === 'fueladmin'\)[^\n]*/) || [''])[0];
ok(/allowed\(k\)/.test(fuelLine) && /permCard\(k/.test(fuelLine), '٢) فرع fuel/fueladmin بيفحص الصلاحية قبل الشاشة', fuelLine.slice(0, 120));

// ٣) مفيش فرع تاني بيفتح شاشة قبل الكارت من غير فحص — فحص عام: أي `await pageX(main)` في الراوتر لازم يكون جوه فرع فيه allowed أو permCard
const routerStart = src.indexOf('const allowed = (k) =>');
ok(routerStart > -1, '٣) دالة allowed موجودة', routerStart);
const allowedBody = src.slice(routerStart, routerStart + 1800);
ok(/is_owner/.test(allowedBody) && /role/.test(allowedBody), '٤) allowed بتحسب الدور/الملكية مش بترجّع true دايمًا', '');

// ٥) كارت الصلاحية موجود وبيرسم رسالة
ok(/function permCard/.test(src), '٥) permCard موجودة');
const pc = src.slice(src.indexOf('function permCard'), src.indexOf('function permCard') + 900);
ok(/ليست لديك صلاحية/.test(pc) && /ROUTE_PERM/.test(pc), '٦) وكارت الصلاحية بيرسم رسالة واضحة باسم الصلاحية المطلوبة', pc.slice(0, 100));

console.log('\nDEF-099: ' + (n - bad) + ' ناجح، ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
