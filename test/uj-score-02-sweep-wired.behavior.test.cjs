'use strict';
// UJ-SCORE-02 — توصيل docscore.sweep: السيرفر بجدول مؤقت بينادي الـsweep فعلًا.
// العيب: sweep مبني بالكامل و**صفر نداءات** في النظام — نوع الإشعار 'sweep' كان بيظهر وعمره ما اتبعت.
// الإصلاح b35f0910 (مؤقت ٩٠ ثانية + كل ٦ ساعات في server.js). الأب: 10684c2c.
// التيست بيمسك جدولة المؤقتات وقت تحميل السيرفر، بينادي المؤقت بتاع الـsweep بنفسه،
// وبيتأكد إن `docscore.sweep` اتنادى — سلوك، مش فحص نص.
//   node test/uj-score-02-sweep-wired.behavior.test.cjs

// ١) اعتراض الجدولة قبل تحميل السيرفر (بنrecord من غير تنفيذ)
const scheduled = [];
const realST = global.setTimeout;
global.setTimeout = function (fn, ms) {
  scheduled.push({ fn, ms: Number(ms) || 0 });
  return { unref() { return this; }, ref() { return this; }, hasRef() { return false; } };
};
global.setInterval = function (fn, ms) { scheduled.push({ fn, ms: Number(ms) || 0 }); return { unref() { return this; }, ref() { return this; } }; };

// ٢) ستَب على docscore.sweep (بنعدّ النداءات، مفيش كتابة ولا إشعارات حقيقية)
let swept = 0;
try {
  const dsPath = require.resolve('../docscore');
  const realDs = require('../docscore');
  require.cache[dsPath] = { id: dsPath, filename: dsPath, loaded: true, exports: Object.assign({}, realDs, { sweep: () => { swept++; return { notified: 0, checked: 0 }; } }) };
} catch (e) { console.log('WARN: تعذّر تثبيت ستَب docscore — ' + e.message); }

const H = require('./_evharness').boot('score02');
global.setTimeout = realST;   // الهارنس والسيرفر خلصوا تحميل — نرجّع الجدولة الحقيقية

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const timers = scheduled.filter((t) => t.ms >= 60000);
ok(timers.length > 0, 'UJ-SCORE-02: السيرفر بجدول مؤقتات خلفية وقت التحميل', { total: scheduled.length, long: timers.length });

// ٣) ننادي كل مؤقت طويل ونسجّل مين اللي نادى الـsweep
let called = 0;
for (const t of timers) {
  try { t.fn(); } catch (e) { }
  if (swept > called) called = swept;
}
ok(swept >= 1, 'UJ-SCORE-02: مؤقت من مؤقتات السيرفر بينادي docscore.sweep فعلًا', { swept, timers: timers.map((t) => t.ms) });

try { H.server.close(); } catch (e) { }
console.log('\n' + (fail ? '✗' : '✓') + ' UJ-SCORE-02: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
