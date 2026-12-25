'use strict';
// test/uj-notif-types-sharp.test.js — UJ-NOTIF-TYPES
// تصنيف نداءات الإشعار: ١٣٦ نداء كانوا بيوصلوا بلا نوع، والتصنيف خد نوعه من شاشته (مفيش «other»).
// الفحص: نداءات .notify( في وحدات السيرفر — كل نداء بيتقرا بالقوس المقفول بتاعه، مش بنافذة نص.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
let total = 0;
const typed = [], missing = [];
for (const f of files) {
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const re = /\.notify\s*\(/g;
  let m;
  while ((m = re.exec(s))) {
    const open = m.index + m[0].length - 1;
    let depth = 0, j = open;
    for (; j < s.length; j++) { const c = s[j]; if (c === '(') depth++; else if (c === ')') { depth--; if (!depth) break; } }
    const call = s.slice(open, j + 1);
    total++;
    if (/\btype\s*:/.test(call)) typed.push(f + '@' + (s.slice(0, m.index).split('\n').length)); else missing.push(f + '@' + (s.slice(0, m.index).split('\n').length));
  }
}
ok('فيه نداءات إشعار في وحدات السيرفر', total > 150, total);
ok('التصنيف غطّى الـ١٣٦ نداء (≥١٣٦ نداء بنوع صريح)', typed.length >= 136, typed.length + ' من ' + total);
ok('مفيش تصنيف «other» كحل بديل', !/type\s*:\s*'other'/.test(files.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n')));
ok('الأنواع الجديدة اللي طلعت من التصنيف موجودة', ['sos', 'incident', 'tasks', 'settings', 'hr'].every((t) => new RegExp("type\\s*:\\s*'" + t + "'").test(files.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n'))));
console.log('INFO نداءات لسه بلا نوع: ' + missing.length + (missing.length ? ' — ' + missing.slice(0, 8).join(' · ') : ''));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل · ' + total + ' نداء · ' + typed.length + ' بنوع');
process.exit(fail ? 1 : 0);
