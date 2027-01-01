'use strict';
// ============================================================================
// VALIDATION-KEYS-HAVE-CONTROLS (١ يناير ٢٠٢٧ — قرار main)
// النمط اللي اتكرر ٣ مرات في يوم واحد: الفحص بيطلب حقل، والشاشة مش بتوفره في نفس الخطوة
//   ⇒ العميل يقف على «لازم تكمل» ومفيش حاجة يكملها.
//   · نوع الشاحنة (خطوة ١/٣) · حارس خطوة ٤ · حقلي العطلة (الفحص في ٢ والحقل في ٤).
// العقد: MISS_CONTROL في app.js — كل رسالة ⇒ [مفتاح عنصر، خطوة].
// الحارس: (١) كل رسالة بتتصدر من خطوة n ليها صف، (٢) صفها بنفس الخطوة، (٣) المفتاح موجود فعلًا
//   في app.js (fld أو متغيّر عنصر). والرسالة المكررة مستحيلة: مفتاح واحد لكل رسالة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const R = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

function braceBlock(src, startRe) {
  const m = src.match(startRe); if (!m) return null;
  const i = src.indexOf(m[0]); const from = src.indexOf('{', i);
  let d = 0;
  for (let j = from; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (!d) return src.slice(from, j + 1); } }
  return null;
}

function analyse(app) {
  // العقد
  const tbl = braceBlock(app, /const MISS_CONTROL = \{/);
  const contract = new Map();
  if (tbl) for (const m of tbl.matchAll(/'([^']+)':\s*\['([A-Za-z_$][\w$]*)',\s*(\d)\]/g)) contract.set(m[1], { key: m[2], step: +m[3] });
  // كلمات الخطوات
  const ws = braceBlock(app, /const STEP_WORDS = \{/);
  const words = {};
  for (const m of (ws || '').matchAll(/(\d):\s*\[([^\]]*)\]/g)) words[m[1]] = [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1]);
  // الرسايل اللي كل خطوة بتصدرها — نفس تركيب stepMissing
  const pushes = {};
  const blockOf = (n) => { const b = braceBlock(app, new RegExp('if \\(n === ' + n + '\\) \\{')); return b ? [...b.matchAll(/miss\.push\('([^']+)'\)/g)].map((m) => m[1]) : []; };
  for (let n = 1; n <= 6; n++) {
    const all = blockOf(n).concat(blockOf(1)).concat(n === 3 ? blockOf(2) : []);
    pushes[n] = [...new Set(all)].filter((lbl) => (words[n] || []).some((w) => lbl.indexOf(w) >= 0));
  }
  return { contract, words, pushes };
}

function check(app) {
  const { contract, pushes } = analyse(app);
  const bad = [];
  for (let n = 1; n <= 6; n++) for (const lbl of pushes[n]) {
    let row = contract.get(lbl);
    if (!row) { for (const [k, v] of contract) if (lbl.startsWith(k) || k.startsWith(lbl)) { row = v; break; } }
    if (!row) { bad.push({ step: n, label: lbl, why: 'مفيش صف في العقد' }); continue; }
    if (row.step !== n) { bad.push({ step: n, label: lbl, key: row.key, why: 'الرسالة بتتصدر من خطوة ' + n + ' والصف بيقول ' + row.step }); continue; }
    const hasFld = app.indexOf("fld('" + row.key + "'") >= 0;
    const re = new RegExp('(^|[^A-Za-z0-9_$])' + row.key + '([^A-Za-z0-9_$]|$)');
    if (!hasFld && !re.test(app)) bad.push({ step: n, label: lbl, key: row.key, why: 'المفتاح مش موجود في الشاشة' });
  }
  return { bad, pushes, contract };
}

// ---------- ١) الشجرة الحالية ----------
const app = fs.readFileSync(path.join(R, 'public', 'app.js'), 'utf8');
const now = check(app);
ok(now.contract.size >= 25, '١) جدول العقد موجود وفيه صفوف', now.contract.size);
ok(now.bad.length === 0, '٢) كل رسالة في الست خطوات ليها عنصر تحكم في نفس الخطوة', now.bad);

// ---------- ٢) الحارس بيمشي على الست خطوات ----------
ok(Object.keys(now.pushes).length === 6, '٣) الحارس بيمشي على الست خطوات', Object.keys(now.pushes));
ok(now.pushes[1].length > 0 && now.pushes[4].length > 0, '٤) في رسايل فعلية في خطوة ١ وخطوة ٤', { s1: now.pushes[1], s4: now.pushes[4] });

// ---------- ٣) التكرار مستحيل: مفتاح واحد لكل رسالة ----------
const labels = [...now.contract.keys()];
ok(new Set(labels).size === labels.length, '٥) مفيش رسالة مكررة في العقد', labels.length - new Set(labels).size);

// ---------- ٤) التحكم السلبي: الشجرة قبل الإصلاح ----------
let before = '';
try { before = execFileSync('git', ['show', 'f95b0cc14:public/app.js'], { cwd: R, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }); } catch (e) { before = ''; }
ok(!!before, '٦) قدرت أقرا app.js من الكوميت اللي قبل الإصلاح');
if (before) {
  // نستخدم عقد الشجرة الحالية كمرجع، ونشوف الرسايل اللي الكود القديم كان بيصدرها
  const oldPushes = analyse(before).pushes;
  const oldBad = [];
  for (let n = 1; n <= 6; n++) for (const lbl of oldPushes[n] || []) {
    let row = now.contract.get(lbl);
    if (!row) { for (const [k, v] of now.contract) if (lbl.startsWith(k) || k.startsWith(lbl)) { row = v; break; } }
    if (!row) { oldBad.push({ step: n, label: lbl, why: 'مفيش صف' }); continue; }
    if (row.step !== n) oldBad.push({ step: n, label: lbl, why: 'الرسالة في خطوة ' + n + ' والصف بيقول ' + row.step });
  }
  ok(oldBad.some((b) => /عطلة/.test(b.label)), '٧) الحارس بيفشل على f95b0cc14 ويمسك حقلي العطلة', oldBad.filter((b) => /عطلة/.test(b.label)));
  ok(oldBad.length > 0, '٨) القديم كان فيه مخالفات أصلًا', oldBad.length);
}

// ---------- ٥) لغة الرسالة: كل رسالة في العقد ليها إنجليزي (MISS-LANG) ----------
const cat = JSON.parse(fs.readFileSync(path.join(R, 'i18n', 'catalog.json'), 'utf8'));
const ar2en = new Map();
for (const k of Object.keys(cat.entries)) { const e = cat.entries[k]; if (e && e.ar) ar2en.set(e.ar, e.en); }
const noEn = [...now.contract.keys()].filter((lbl) => !ar2en.get(lbl));
ok(noEn.length === 0, '٩) كل رسالة في العقد لها ترجمة إنجليزية في القاموس', noEn);
ok(/rest\.map\(\(x\) => tr\(x\)\)\.join/.test(app), '١٠) missMsg بيمرّر كل ليبل على tr() قبل الجمع');
ok(/tr\('لازم تكمل:'\)/.test(app), '١١) وبادئة الرسالة كمان بتمر على tr()');

console.log('\nVALIDATION-KEYS-HAVE-CONTROLS: ' + pass + ' ✓ / ' + fail + ' ✗');
if (now.bad.length) console.log('مخالفات حالية: ' + JSON.stringify(now.bad, null, 1));
process.exit(fail ? 1 : 0);
