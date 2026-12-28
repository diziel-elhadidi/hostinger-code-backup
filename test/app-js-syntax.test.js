'use strict';
// ============================================================================
// APP-JS-SYNTAX — بوابة أمان: public/app.js لازم يفضل JS صالح.
//
// السبب: تحويل الجمل لـtrf بيلمس أقواس؛ كوميتان (ق٢٠ الإخطارات، ق٢٧ المعالج)
// دفعوا app.js بأقواس ناقصة والتيستات النصية مسكتتهاش لأنها بتقرا نص مش بتشغّل
// الملف. التيست ده بيشغّل node --check على الملف الحقيقي.
//   node test/app-js-syntax.test.js
// ============================================================================
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

for (const f of ['public/app.js', 'portal.js', 'server.js']) {
  let err = '';
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); }
  catch (e) { err = String((e.stderr || e.stdout || e.message)).split('\n').slice(0, 4).join(' '); }
  ok(!err, f + ' صالح نحوياً', err.slice(0, 200));
}
console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
