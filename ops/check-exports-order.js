#!/usr/bin/env node
// ops/check-exports-order.js — 2026-12-18
// الدرس: إدراج تعريف بعد `module.exports` وهو مستخدم جوه التصدير = ReferenceError عند أول require،
// وده بيوقّع السيرفر كله (حصل فعلًا في meta.js ووقّع 34 اختبار).
// الفحص: أي تعريف (const/let/var/function) مستخدم جوه module.exports لازم يكون قبل سطر التصدير.
const fs = require('fs'), path = require('path');
const dir = process.argv[2] || '.';
const bad = [];
for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith('.js')) continue;
  let src;
  try { src = fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { continue; }
  const i = src.indexOf('module.exports');
  if (i < 0) continue;
  const open = src.indexOf('{', i);
  if (open < 0) continue;
  let depth = 0, end = -1;
  for (let k = open; k < src.length; k++) {
    const c = src[k];
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) { end = k; break; } }
  }
  if (end < 0) continue;
  const body = src.slice(open + 1, end).replace(/'[^']*'/g, '').replace(/"[^"]*"/g, '');
  const ids = new Set((body.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || []));
  for (const id of ids) {
    if (id === 'module' || id === 'exports' || id === 'require') continue;
    const decl = new RegExp('^(?:const|let|var|function)\\s+' + id.replace(/\$/g, '\\$') + '\\b', 'm');   // تعريف على مستوى الملف بس (بداية سطر)
    const m = decl.exec(src);
    if (!m) continue;
    if (m.index > i) bad.push(f + ': ' + id + ' معرّف بعد module.exports');
  }
}
if (bad.length) { console.log('CHECK exports-order: NO'); bad.forEach((b) => console.log('  ' + b)); process.exit(1); }
console.log('CHECK exports-order: YES — كل تعريف مستخدم في التصدير معرّف قبله');
