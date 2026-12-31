'use strict';
// ============================================================================
// test/ui-227-nav-loads.test.js — UI-227 · ملاحة بالإحداثيات + لوحة حمولات (٣١ ديسمبر ٢٠٢٦)
//
// البند: «تسليم الملاحة بالإحداثيات» و«لوحة حمولات» ناقصين في التطبيق.
// السيرفر كان بيبعت الإحداثيات (from_lat/from_lng/to_lat/to_lng) بس من غير روابط،
// والتطبيق كان بيجمع اللوحة من home + waiting + invites بنفسه.
// دلوقتي: روابط ملاحة جاهزة على كل رحلة + مسار `driver/loads` بيرجّع اللوحة مرة واحدة.
// دليل الإغلاق: حارس كود · الإثبات السلوكي من التطبيق بعد النشر.
//
//   node test/ui-227-nav-loads.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const DRV = fs.readFileSync(path.join(__dirname, '..', 'driver.js'), 'utf8');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

console.log('\n== ١) باني رابط الملاحة');
ok(/function navUrl\(lat, lng\)/.test(DRV), 'navUrl موجود في السيرفر');
ok(/if \(!Number\.isFinite\(la\) \|\| !Number\.isFinite\(ln\) \|\| \(la === 0 && ln === 0\)\) return null;/.test(DRV), 'من غير إحداثيات (أو صفر/صفر) ⇒ null صريح — مفيش رابط مكسور');
ok(/google\.com\/maps\/dir\/\?api=1&destination=/.test(DRV), 'رابط جوجل ماب بالوجهة');
ok(/waze\.com\/ul\?ll=/.test(DRV), 'ورابط وازي كبديل');
ok(/encodeURIComponent\(q\)/.test(DRV), 'والإحداثيات متشفّرة في الرابط');

console.log('\n== ٢) الرحلة بتحمل الروابط');
ok(/nav: \{ from: navUrl\(_fp && _fp\.lat, _fp && _fp\.lng\), to: navUrl\(_tp && _tp\.lat, _tp && _tp\.lng\) \}/.test(DRV), 'tripView بترجّع nav.from وnav.to من إحداثيات الأماكن');
ok(/from_lat: _fp && _fp\.lat != null \? _fp\.lat : null/.test(DRV), 'والإحداثيات الخام لسه موجودة زي ما هي (التطبيق مش متكسر)');

console.log('\n== ٣) لوحة الحمولات');
ok(/p\[1\] === 'loads' && method === 'GET'/.test(DRV), 'مسار driver/loads موجود (GET)');
ok(/kind: 'assigned'/.test(DRV) && /kind: 'invite'/.test(DRV), 'بيرجّع نوعين: مسندة عليك + دعوات');
ok(/accept: OA\.view\(o, 'driver', d\.code\)/.test(DRV), 'كل صف مسند فيه زرار القبول من نفس بوابة opsaccept (مش منطق تاني)');
ok(/counts: \{ assigned: rows\.length, invites: inv\.length \}/.test(DRV), 'وفيها عدادات جاهزة للشاشة');
ok(/مفيش تقدير من عندنا/.test(DRV), 'والملاحظة بتقول إن الأرقام مسجّلة مش مقدّرة');
ok(/LIMIT 40/.test(DRV), 'الدعوات مسقوفة بـ٤٠ — مفيش رد بلا حد');

console.log('\nui-227-nav-loads: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
