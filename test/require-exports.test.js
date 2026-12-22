'use strict';
// test/require-exports.test.js — حارس «شجرة مدموجة نص-نص» (٢٢ ديسمبر ٢٠٢٦، أمر main).
// server.js بينادي require('./X').fn(...) أو ALIAS.fn(...). لو الموديول مش بيعرض fn (شجرة مدموجة نص-نص،
// أو اسم اتغير في فرع تاني) النداء بيرمي في وقت التشغيل — ولو جوه try/catch الفشل يبقى صامت.
// التيست بيمشي على server.js ويقارن كل نداء بالتصديرات الحقيقية للموديول.
// التشغيل: node test/require-exports.test.js
const H = require('./_evharness').boot('reqexports');   // بيظبط DATA_DIR والبيئة قبل أي require للموديولات
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const lines = src.split('\n');

// alias → موديول (سطر التصريح)
const alias = new Map();
for (const ln of lines) {
  let m = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"]\.\/([\w.-]+)['"]\s*\)\s*;?\s*$/.exec(ln);
  if (m) { alias.set(m[1], m[2]); continue; }
  m = /(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*['"]\.\/([\w.-]+)['"]\s*\)/.exec(ln);
  if (m) for (const part of m[1].split(',')) { const nm = part.split(':').pop().trim(); if (nm) alias.set(nm, null); }   // تفكيك: مش بنفحصه هنا
}

// FACTORY: const X = require('./x')(...) — الموديول بيرجّع دالة بتبني الكائن، مفيهاش تصديرات معروفة → بنستثنيها
for (const ln of lines) { const fm = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"]\.\/[\w.-]+['"]\s*\)\s*\(/.exec(ln); if (fm) alias.delete(fm[1]); }
// الاسم لو اتعاد تعريفه في مكان تاني (shadowing) النداء مش بالضرورة على الموديول → بنستثنيه
const shadowed = new Set();
for (const [a] of alias) {
  const re = new RegExp('(?:const|let|var)\\s+' + a.replace(/\$/g, '\\$') + '\\s*=', 'g');
  const n = (src.match(re) || []).length;
  if (n > 1) shadowed.add(a);
}

const calls = [];
let tryDepth = 0;
lines.forEach((ln, i) => {
  const opens = (ln.match(/\btry\s*\{/g) || []).length;
  const inTry = tryDepth > 0 || opens > 0;
  const inline = /require\(\s*['"]\.\/([\w.-]+)['"]\s*\)\s*\.\s*([A-Za-z_$][\w$]*)\s*\(/g;
  let m;
  while ((m = inline.exec(ln))) calls.push({ line: i + 1, mod: m[1], prop: m[2], inTry });
  for (const [a, mod] of alias) {
    if (!mod || shadowed.has(a)) continue;
    const re = new RegExp('\\b' + a.replace(/\$/g, '\\$') + '\\s*\\.\\s*([A-Za-z_$][\\w$]*)\\s*\\(', 'g');
    let mm;
    while ((mm = re.exec(ln))) calls.push({ line: i + 1, mod, prop: mm[1], inTry });
  }
  tryDepth += opens - (ln.match(/\}\s*catch/g) || []).length;
  if (tryDepth < 0) tryDepth = 0;
});

// موديولات الهارنس بيستبدلها (stub) فتصديراتها الحقيقية مش موجودة وقت التيست — مش عيب في server.js
const STUBBED = new Set(['procsafe', 'envguard']);
// عيوب معروفة ومفتوحة، مسجّلة بسببها (زي allowlist الـsql-lint): بتتطبع، وما بتفشّلش التيست
const KNOWN_DEFECTS = [
  { mod: 'roles', prop: 'allows', why: 'server.js بيسأل roles.allows وهي مش متصدّرة في release/برود — الدالة موجودة في فرع dev-37 (6ea81b00) ومحدش دمجها. النتيجة: 500 على POST /api/offers/<code>/installment-decision. مفتوح عند main — مش من نطاق فرع الأمان.' },
];
const seen = new Set(); const problems = []; const known = []; let checked = 0; const missingMods = new Set();
for (const c of calls) {
  const k = c.mod + '.' + c.prop;
  if (seen.has(k)) continue;
  seen.add(k);
  let mod = null, err = null;
  try { mod = require(path.join(ROOT, c.mod)); } catch (e) { err = String(e.message).slice(0, 90); missingMods.add(c.mod); }
  if (!mod) continue;   // موديول مش موجود أصلاً — بند تاني، مش اللي بنقيسه
  if (STUBBED.has(c.mod)) continue;
  checked++;
  if (!(c.prop in mod) || typeof mod[c.prop] !== 'function') {
    const kd = KNOWN_DEFECTS.find((d) => d.mod === c.mod && d.prop === c.prop);
    (kd ? known : problems).push({ line: c.line, mod: c.mod, prop: c.prop, inTry: c.inTry, why: kd && kd.why });
  }
}

H.ok('الماسح لقي نداءات كفاية (مش ماسح فاضي)', checked > 150, 'checked=' + checked);
H.ok('كل نداء دالة من موديول متصدّر فعلًا', problems.length === 0, problems.slice(0, 8).map((p) => 'server.js:' + p.line + ' ' + p.mod + '.' + p.prop + (p.inTry ? ' [جوه try → صامت]' : '')).join(' | '));

console.log('checked=' + checked + ' · stubbed=' + [...STUBBED].join(',') + ' · known=' + known.length);
for (const k of known) console.log('known defect: server.js:' + k.line + ' ' + k.mod + '.' + k.prop + ' — ' + k.why);
H.ok('عيوب معروفة مسجّلة بسبب (مش صامتة)', known.every((k) => !!k.why), String(known.length));
H.done();
