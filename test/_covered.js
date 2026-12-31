'use strict';
// _covered.js — غلاف «بند مغطّى بتيست مشترك»: بيشغّل التيست المشترك، وبيأكد إن **السطر الخاص بالبند**
// موجود وعدّى — مش مجرد إن الملف خرج بكود ٠. أي سطر فشل أو غياب السطر = فشل للبند.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
module.exports = (code, file, marker) => {
  const N = require('./_named')(code);
  const p = spawnSync(process.execPath, [path.join(__dirname, file)], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 180000, maxBuffer: 32e6 });
  const lines = ((p.stdout || '') + '\n' + (p.stderr || '')).split('\n').map((l) => l.trim());
  const hit = lines.filter((l) => l.startsWith('✓') && l.includes(marker));
  const bad = lines.filter((l) => l.startsWith('✗'));
  N.ok(hit.length > 0, 'السطر الخاص بالبند موجود وعدّى في ' + file, hit[0] || 'مفيش سطر بيطابق: ' + marker);
  N.ok(p.status === 0 && bad.length === 0, 'التيست المشترك كله أخضر (مفيش أي فشل جوّاه)', 'exit=' + p.status + ' fails=' + bad.length);
  N.done();
};
