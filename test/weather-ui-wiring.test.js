'use strict';
// ============================================================================
// WEATHER-UI (2026-12-28) — تحذير الطقس في شاشة الطلب وشاشة النقلة (UJ-NOTIF-11 · 11.3)
//
// جزء الواجهة في public/app.js بيتنفّذ في المتصفح، فالتأكيد هنا **بنيوي**:
// إن الشاشتين بتبنوا بلوك الطقس، وإن المسار اللي بينادوه هو نفس المسار الموجود
// على السيرفر (تعارض الاسم بين الملفين = بلوك فاضي في الإنتاج).
// سلوك المسار نفسه مُثبت في test/weather-alerts-api.test.js.
//   node test/weather-ui-wiring.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---- ١) البلوك موجود وبينادي المسار الصح ----
ok(/function weatherStrip\(opCode\)/.test(APP), 'weatherStrip موجودة في public/app.js');
ok(/api\('weather\?op=' \+ encodeURIComponent/.test(APP), 'بينادي weather?op= (نفس مسار السيرفر)');
ok(/p\[0\] === 'weather'/.test(SRV), 'السيرفر فيه مسار p[0] === \'weather\' — الاسمين متطابقين');
ok(/trf\('تنبيه طقس — \{w\}'/.test(APP), 'النص قالب واحد (مش مقطّع) وبيترجم كامل');
ok(!/box\.append\([^)]*'تنبيه طقس — ' \+/.test(APP), 'مفيش لزق نصي جنب البلوك');

// ---- ٢) الشاشتين بيستخدموه ----
ok(/weatherStrip\(x\.code\),/.test(APP), 'شاشة الطلب (portalOrder): بلوك لكل نقلة على الطلب');
ok(/weatherStrip\(s\.code\),/.test(APP), 'شاشة النقلة (portalShipment): بلوك على النقلة نفسها');

// ---- ٣) مفيش حساب ولا قيمة ثابتة ----
const fn = (APP.match(/function weatherStrip\(opCode\) \{[\s\S]*?\n\}/) || [''])[0];
ok(fn.length > 100, 'الدالة مقروءة للفحص');
ok(!/Math\.|Number\(|parseFloat|toFixed|\.reduce\(/.test(fn), 'مفيش أي حساب على الأرقام — القيمة زي ما جت من الـAPI', fn.slice(0, 80));
ok(/if \(!list\.length\) return;/.test(fn), 'مفيش تحذير = مفيش بلوك (ما يزحمش الشاشة)');
ok(/\.catch\(\(\) => \{ \}\);/.test(fn), 'فشل النداء مايكسرش الشاشة');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
