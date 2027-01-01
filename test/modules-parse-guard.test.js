'use strict';
// ============================================================================
// MODULES-PARSE-GUARD — كل ملف JS في جذر المشروع لازم يتـparse.
//
// السبب (٢٨ ديسمبر ٢٠٢٦): تعديل في `terms.js` ساب قوس ناقص، والملف اتدفع وهو مش بيتـload.
// الفحص ده بيمنع تكرارها: أي ملف جذر مش بيتـparse = أحمر فورًا، قبل أي push.
// مش بيعمل require (ده بيشغّل باوت/قاعدة) — بيـparse بس، فمفيش آثار جانبية.
//
// التشغيل: node test/modules-parse-guard.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js')).sort();
ok('فيه ملفات في الجذر', files.length > 0, files.length);
const bad = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  try { new vm.Script(src, { filename: f }); } catch (e) { bad.push(f + ': ' + (e && e.message)); }
}
ok('كل ملفات الجذر بتـparse (' + files.length + ' ملف)', bad.length === 0, bad.join(' · '));

// ملفات المصدر في مجلدات المشروع الرئيسية كمان
const dirs = ['src', 'lib', 'monitor'].filter((d) => { try { return fs.statSync(path.join(ROOT, d)).isDirectory(); } catch (e) { return false; } });
const bad2 = [];
for (const d of dirs) {
  for (const f of fs.readdirSync(path.join(ROOT, d)).filter((x) => x.endsWith('.js'))) {
    const p = path.join(ROOT, d, f);
    try { new vm.Script(fs.readFileSync(p, 'utf8'), { filename: d + '/' + f }); } catch (e) { bad2.push(d + '/' + f + ': ' + (e && e.message)); }
  }
}
ok('ملفات المجلدات الفرعية بتـparse', bad2.length === 0, bad2.join(' · '));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
