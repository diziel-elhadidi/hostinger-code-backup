'use strict';
// ============================================================================
// test/hardcoded-is-test-filter-in-9-places.test.cjs — HARDCODED-IS-TEST-FILTER-IN-9-PLACES
//   البند: فلتر صفوف التيست مكانه طبقة واحدة (db.js / marksfilter / D.noTest)، مش مكتوب بالإيد
//   في كل استعلام — ٩ مواضع كانت بتفلتر بطريقتها (الشاشات كانت بتشوف ٦٢ عربية بدل ٦٩ وعدّاد النقلات صفر).
//   نوع الإقفال: **بدليل وجود** — الكوميت e51b8aa تيست-بس؛ السلوك موجود في الأب 45f6b8d4
//   (`git show e51b8aa^:db.js` فيه noTest، والمواضع التسعة بتمر على الطبقة أو مبرَّرة).
//   التيست بيعدي على الأب وعلى الكوميت — مش إثبات تصليح.
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

// الطبقة المركزية موجودة
const DB = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
ok(/noTest/.test(DB), 'HARDCODED-IS-TEST-FILTER: الطبقة المركزية للفلتر موجودة في db.js (noTest)', null);
ok(fs.existsSync(path.join(ROOT, 'marksfilter.js')), 'HARDCODED-IS-TEST-FILTER: marksfilter موجود (فلتر واحد للصفوف)', null);

const FILES = ['datagaps.js', 'licinput.js', 'linking.js', 'portal.js', 'server.js', 'site.js', 'truckfile.js'];
const RAW = /is_test\s*=\s*0|COALESCE\(\s*is_test\s*,\s*0\s*\)\s*=\s*0/;
const ALLOW = /TEST-FILTER|قرار المالك|قرار محمد/;
const bad = [];
for (const f of FILES) {
  const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
  lines.forEach((ln, i) => {
    if (!RAW.test(ln)) return;
    if (/^\s*(\/\/|\*|\/\*)/.test(ln)) return;
    if (ALLOW.test(ln) || ALLOW.test(lines[i - 1] || '')) return;
    bad.push(f + ':' + (i + 1));
  });
}
ok(bad.length === 0, 'HARDCODED-IS-TEST-FILTER: مفيش فلتر is_test مكتوب بالإيد بره الطبقة المركزية', bad);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
