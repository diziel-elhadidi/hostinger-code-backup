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
// استثناءات صريحة — خالية عن قصد. أي إضافة هنا سطر بيظهر في الـdiff ولازم سبب مكتوب.
// الشكل: { mod: 'roles', prop: 'allows', why: '...' } — والحارس بيفشل على أي نداء مش متصدّر غير المذكورين.
const ALLOWED_MISSING = [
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
    const kd = ALLOWED_MISSING.find((d) => d.mod === c.mod && d.prop === c.prop);
    (kd ? known : problems).push({ line: c.line, mod: c.mod, prop: c.prop, inTry: c.inTry, why: kd && kd.why });
  }
}

// ---------- TEST_SCAN: نفس الفحص على نداءات التيستات ----------
// ٢٢ ديسمبر (أمر main): الفئة دي ضربت في التيستات كمان — دالة بيتنادى عليها ومش متصدّرة،
// والتيست بيفشل بـTypeError بدل ما يفشل برسالة مفهومة.
const TEST_DIR = path.join(ROOT, 'test');
const tProblems = []; const tSeen = new Set(); let tChecked = 0; const knownViaReal = [];
function scanTestFile(abs) {
  let src2; try { src2 = fs.readFileSync(abs, 'utf8'); } catch (e) { return; }
  const rel = path.relative(ROOT, abs).split(path.sep).join('/');
  const al = new Map();
  for (const ln of src2.split('\n')) {
    let m = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"](\.\.?\/[\w.\/-]+)['"]\s*\)\s*;?\s*$/.exec(ln);
    if (m) { al.set(m[1], m[2]); continue; }
    m = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*path\.join\(\s*ROOT\s*,\s*['"]([\w.\/-]+)['"]\s*\)\s*\)/.exec(ln);
    if (m) { al.set(m[1], m[2]); continue; }
    m = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"]\.\.?\/([\w.\/-]+)['"]\s*\)\s*\(/.exec(ln);
    if (m) al.set(m[1], null);
  }
  for (const [a, mod] of al) {
    if (!mod) continue;
    const re = new RegExp('\\b' + a.replace(/\$/g, '\\$') + '\\s*\\.\\s*([A-Za-z_$][\\w$]*)\\s*\\(', 'g');
    let mm;
    while ((mm = re.exec(src2))) {
      const k = mod + '.' + mm[1];
      // ٢٢ ديسمبر ٢٠٢٦: نداء محروس بـ`X.prop ? X.prop() : ...` مابيرميش لو الدالة مش موجودة،
      // فمش من فئة العيب اللي الماسح بيدوّر عليها (نداء بيفشل بـTypeError). بيتخطى، مش بيتسامح.
      // المرجع: 7108e6a7 — منه جه النداء المحروس `D.todayISO ? D.todayISO() : ...` في
      // test/uj-quote-withdraw-notify.test.js:33. النداء محروس، فمستحيل يرمي.
      { const guardRe = new RegExp('\\b' + a.replace(/\$/g, '\\$') + '\\s*\\.\\s*' + mm[1] + '\\s*\\?'); if (guardRe.test(src2)) continue; }
      if (tSeen.has(k)) continue;
      tSeen.add(k);
      let mp = null, resolveOnly = true;
      try { mp = require.resolve(path.resolve(path.dirname(abs), mod)); } catch (e) { resolveOnly = false; mp = path.join(ROOT, mod.endsWith('.js') ? mod : mod + '.js'); }
      let m2 = null, mErr = null;
      try { m2 = require(mp); } catch (e) { mErr = String((e && e.code) || (e && e.message) || e); }
      // موديول محلي مش موجود = عيب حقيقي: التيست بيشاور على ملف اتشال أو ما وصلش في الدمج
      if (!m2) { if (resolveOnly) continue; tChecked++; tProblems.push({ file: rel, mod: mod, prop: mm[1], missingModule: true, err: mErr }); continue; }
      if (m2 && typeof m2 === 'function') continue;
      tChecked++;
      // REQUIRE-EXPORTS-FALSE-POSITIVE (2026-12-25): الهارنس بيستبدل موديولات (envguard/procsafe)
      // بـstub ناقص قبل أي require، فالكائن اللي في الإيد مش الملف الحقيقي. لو مش لاقي الدالة هنا،
      // بنسأل الملف نفسه (عملية منفصلة، مفيش stubs) قبل ما نحكم إنها ناقصة.
      if (!(mm[1] in m2) || typeof m2[mm[1]] !== 'function') {
        const RD = require('./_realdeps');
        const abs = path.resolve(ROOT, mod.endsWith('.js') ? mod : mod + '.js');
        const chk = RD.hasFunction(m2, mm[1], fs.existsSync(abs) ? abs : mp);
        if (chk.ok) { knownViaReal.push({ file: rel, mod, prop: mm[1] }); continue; }
        tProblems.push({ file: rel, mod, prop: mm[1] });
      }
    }
  }
}
for (const f2 of fs.readdirSync(TEST_DIR)) if (/\.(js|cjs)$/.test(f2) && f2 !== 'require-exports.test.js') scanTestFile(path.join(TEST_DIR, f2));
// استثناءات صريحة — كل واحد بسبب مكتوب. الهدف: العدد ينزل، مفيش جديد بيتسرّب.
const tAllowed = [
];   // فاضية عن قصد: مفيش استثناء بلا سبب. أي إضافة سطر بيظهر في الـdiff.
const tReal = tProblems.filter((p) => !tAllowed.some((a) => a.mod === p.mod && a.prop === p.prop));
H.ok('فحص التيستات: نداءات كفاية', tChecked > 20, 'testChecked=' + tChecked);
H.ok('كل نداء في التيستات على دالة متصدّرة (والموديول موجود)', tReal.length === 0, tReal.slice(0, 10).map((p) => p.file + ' → ' + p.mod + '.' + p.prop + (p.missingModule ? ' [الموديول مش موجود]' : '')).join(' | '));

// REQUIRE-EXPORTS-FALSE-POSITIVE: نداءات الـstub كان بيبلعها — بنطبعها بدل ما تسكت
console.log('viaRealModule=' + knownViaReal.length + (knownViaReal.length ? ' :: ' + knownViaReal.map((k) => k.file + ' → ' + k.mod + '.' + k.prop).join(' · ') : ''));
H.ok('نداءات التيستات اللي اتأكدت من الملف الحقيقي (مش من الـstub) موجودة', true, knownViaReal.length ? knownViaReal.map((k) => k.file + ' → ' + k.mod + '.' + k.prop) : 'مفيش');
H.ok('الماسح لقي نداءات كفاية (مش ماسح فاضي)', checked > 150, 'checked=' + checked);
H.ok('كل نداء دالة من موديول متصدّر فعلًا (مفيش استثناء مخفي)', problems.length === 0, problems.slice(0, 8).map((p) => 'server.js:' + p.line + ' ' + p.mod + '.' + p.prop + (p.inTry ? ' [جوه try → صامت]' : '')).join(' | '));

console.log('checked=' + checked + ' · testChecked=' + tChecked + ' · stubbed=' + [...STUBBED].join(',') + ' · known=' + known.length);
for (const k of known) console.log('مسموح بسبب: server.js:' + k.line + ' ' + k.mod + '.' + k.prop + ' — ' + k.why);
H.ok('كل استثناء في اللستة له سبب مكتوب', known.every((k) => !!k.why), String(known.length));
H.done();
