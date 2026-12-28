'use strict';
// ============================================================================
// FIX-COLLISION-1227 — تصادم اسم AP في server.js و agent.js
//   الإصلاح: f5fb0f2f (server.js) و e24ca1bf (agent.js) — الاسم APPR بدل AP
//   العيب اللي اتصلح: a5b424a4 ضاف `const AP = require('./approval')` في الملفين،
//   وAP كان محجوز قبلها (require('./approve') في server.js سطر ٣٧، وAP معرّف
//   أصلاً في agent.js سطر ٩) ⇒ SyntaxError «Identifier 'AP' has already been
//   declared» وكل تيست بيحمّل الملفين كان بيفشل.
//   node test/fix-collision-1227.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (cond, label, extra) => {
  if (!cond) { fail++; console.log('✗ FIX-COLLISION-1227: ' + label + (extra !== undefined ? ' :: ' + String(extra).slice(0, 300) : '')); }
  else { pass++; console.log('✓ FIX-COLLISION-1227: ' + label); }
};

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// ١) الملفين بيتحللوا نحويًا من غير أخطاء
for (const f of ['server.js', 'agent.js']) {
  let err = null, out = '';
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { err = e; out = String((e && e.stderr) || (e && e.message) || ''); }
  ok(!err, `${f} بيتحلل من غير SyntaxError`, out.split('\n').filter(Boolean).slice(0, 2).join(' | '));
}

// ٢) require('./approval') متربوط بـAPPR مش AP
for (const f of ['server.js', 'agent.js']) {
  const src = read(f);
  ok(/const\s+APPR\s*=\s*require\(['"]\.\/approval['"]\)/.test(src), `${f}: require('./approval') متربوط بـAPPR`);
  ok(!/const\s+AP\s*=\s*require\(['"]\.\/approval['"]\)/.test(src), `${f}: مفيش const AP = require('./approval') (التصادم القديم)`);
}

// ٣) مفيش تعريفين للاسم AP في نفس الملف
for (const f of ['server.js', 'agent.js']) {
  const src = read(f);
  const decls = (src.match(/^\s*(?:const|let|var)\s+AP\s*=/gm) || []).length;
  ok(decls <= 1, `${f}: تعريف واحد بس للاسم AP (لقيت ${decls})`);
}

// ٤) الكود اللي كان بيستخدم AP.of/AP.isApproved بقى بيستخدم APPR في الملفين
for (const [f, re] of [['server.js', /\bAPPR\.isApproved\b/], ['agent.js', /\bAPPR\.of\b/]]) {
  ok(re.test(read(f)), `${f}: بيستخدم APPR فعليًا في الكود`);
}

// ٥) موديول approval نفسه بيحمّل وبيرجّع الافتراضي «بانتظار الموافقة»
{
  let A = null, err = null;
  try { A = require(path.join(ROOT, 'approval')); } catch (e) { err = e; }
  ok(!err && A && A.PENDING === 'بانتظار الموافقة', 'approval.js بيحمّل و PENDING = «بانتظار الموافقة»', err && err.message);
  ok(!err && A && typeof A.of === 'function' && A.of({}) === 'بانتظار الموافقة', 'approval.of({}) بيرجّع «بانتظار الموافقة»');
}

console.log(`\nFIX-COLLISION-1227: ${pass} ✓ / ${fail} ✗`);
process.exit(fail ? 1 : 0);
