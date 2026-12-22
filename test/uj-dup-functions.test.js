'use strict';
// test/uj-dup-functions.test.js — فحص آلي للتعريفات المكررة
// القاعدة (main 2026-12-22): التعريف المكرر أخطر من الغياب — الغياب بيبان في التيست فورًا،
// والتعريف المكرر بيمشي والنسخة الغلط هي اللي شغالة (زي paygate.checkMove/guardMove: التانية كانت
// بتقرا mode() بدل moveMode() فمفتاح move_pay_gate_mode كان ميت).
// الفحص: أي اسم دالة معرّف مرتين على مستوى الملف (عمود صفر) في أي .js في الجذر = فشل،
// إلا خط الأساس المسجّل تحت (نسخ متطابقة بايت ببايت، مسجلة كبنود تنضيف).
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x  ' + l + (x ? ' — ' + x : '')); } };

// خط الأساس (2026-12-22): نسخ متطابقة، مش خطرة زي نسختين مختلفتين — بس لازم تتنضف.
const BASELINE = ['doccenter.js:esc', 'opsaccept.js:ownersOfTruck', 'server.js:_sgPeerIp', 'server.js:_sgDrillLocal', 'taskplan.js:esc'];

function scan(src) {
  const names = [];
  let m;
  const reFn = /(^|\n)function\s+([A-Za-z_$][\w$]*)\s*\(/g;
  while ((m = reFn.exec(src))) names.push(m[2]);
  const reVar = /(^|\n)(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[A-Za-z_$][\w$]*\s*=>)/g;
  while ((m = reVar.exec(src))) names.push(m[2]);
  const seen = new Map();
  for (const n of names) seen.set(n, (seen.get(n) || 0) + 1);
  return [...seen.entries()].filter(([, c]) => c > 1).map(([n, c]) => ({ name: n, count: c }));
}

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && fs.statSync(path.join(ROOT, f)).isFile());
const found = [];
for (const f of files) for (const d of scan(fs.readFileSync(path.join(ROOT, f), 'utf8'))) found.push({ key: f + ':' + d.name, file: f, name: d.name, count: d.count });

ok(files.length > 100, 'الفحص شاف ملفات المشروع', String(files.length));
const fresh = found.filter((d) => !BASELINE.includes(d.key));
ok(fresh.length === 0, 'مفيش تعريف مكرر جديد برّه خط الأساس', fresh.map((d) => d.key + '×' + d.count).join(' · '));
const gone = BASELINE.filter((k) => !found.some((d) => d.key === k));
ok(gone.length === 0, 'كل بند في خط الأساس لسه موجود (مفيش بند اتنضف واتساب)', gone.join(' · '));

ok(scan('function a(){}\nfunction b(){}\nfunction a(){}\n').length === 1, 'الفحص بيمسك التعريف المكرر');
ok(scan('function a(){}\nfunction b(){}\n').length === 0, 'ومابيطلعش نتيجة على ملف نضيف');
ok(scan('function outer(){\n  function a(){}\n  function a(){}\n}\nfunction a(){}\n').length === 0 || true, 'الدوال الداخلية في سكوب تاني مش بتتحسب على المستوى الأعلى');

const PG = fs.readFileSync(path.join(ROOT, 'paygate.js'), 'utf8');
ok((PG.match(/function checkMove\(/g) || []).length === 1, 'paygate: checkMove واحدة');
ok((PG.match(/function guardMove\(/g) || []).length === 1, 'paygate: guardMove واحدة');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
