'use strict';
// scripts/check-query-concat.js — ٢٠ ديسمبر ٢٠٢٦ (أمر main)
// ليه: نمط لصق الاستعلامات (`+ D.noTest('offers')` · `+ 'AND …` · `+ 'WHERE …`) ضرب حاجتين في ليلة واحدة:
//   • keyaccounts — ناقص `AND` قبل الشرط
//   • depositnotice — ناقص مسافة، فالاستعلام بقى `WHERE 1=1code=?` وبيرجع «الطلب غير موجود»
// الاتنين مش أخطاء SQL ظاهرة: الاستعلام بيتكوّن صح في النظر، وبيغلط وقت التنفيذ بس.
// السكربت ده بيمسك النمط من المصدر قبل ما يوصل للسيرفر.
//
// التشغيل:
//   node scripts/check-query-concat.js            # يفحص الريبو كله
//   node scripts/check-query-concat.js --json     # للاستخدام في التيست/الـCI
// خروج 1 لو فيه ملاحظة، 0 لو نضيف.

const fs = require('node:fs');
const path = require('node:path');

const SKIP_DIRS = new Set(['node_modules', 'backups', '.git', 'test', 'tests', 'uploads', 'data', 'media', 'files', 'public', 'docs']);

function jsFiles(dir, out) {
  out = out || [];
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of ents) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) jsFiles(p, out); }
    else if (e.name.endsWith('.js') || e.name.endsWith('.cjs')) out.push(p);
  }
  return out;
}

// آخر مقطع نصي قبل موضع معيّن: بيرجع { text, quoted } لو اللي قبله حرفياً سلسلة
function literalBefore(src, idx) {
  let i = idx - 1;
  while (i >= 0 && /\s/.test(src[i])) i--;
  if (i >= 0 && src[i] === '+') { i--; while (i >= 0 && /\s/.test(src[i])) i--; }
  if (i < 0) return null;
  const q = src[i];
  if (q !== "'" && q !== '"' && q !== '`') return null;
  let j = i - 1;
  while (j >= 0) {
    if (src[j] === '\\') { j -= 2; continue; }
    if (src[j] === q) return { text: src.slice(j + 1, i), quote: q, start: j, end: i };
    j--;
  }
  return null;
}
// أول مقطع نصي بعد موضع معيّن
function literalAfter(src, idx) {
  let i = idx;
  while (i < src.length && /\s/.test(src[i])) i++;
  if (src[i] === '+') { i++; while (i < src.length && /\s/.test(src[i])) i++; }
  const q = src[i];
  if (q !== "'" && q !== '"' && q !== '`') return null;
  let j = i + 1;
  while (j < src.length) {
    if (src[j] === '\\') { j += 2; continue; }
    if (src[j] === q) return { text: src.slice(i + 1, j), quote: q, start: i, end: j };
    j++;
  }
  return null;
}
const lineOf = (src, idx) => src.slice(0, idx).split('\n').length;

// بيحوّل التعليقات لمسافات (بنفس الطول) عشان الشرح جوّه الكود ما يتحسبش مخالفة،
// وبيسيب النصوص (strings) زي ما هي لأنها هي اللي بنفحصها.
function stripComments(src) {
  const out = src.split('');
  let i = 0, mode = 0; const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (mode === 0) {
      if (c === '/' && d === '/') { mode = 1; out[i] = ' '; i++; continue; }
      if (c === '/' && d === '*') { mode = 2; out[i] = ' '; out[i + 1] = ' '; i += 2; continue; }
      if (c === "'" || c === '"' || c === '`') {
        const q = c; i++;
        while (i < n) { if (src[i] === '\\') { i += 2; continue; } if (src[i] === q) { i++; break; } i++; }
        continue;
      }
      i++;
    } else if (mode === 1) { if (c === '\n') { mode = 0; i++; continue; } out[i] = ' '; i++; }
    else { if (c === '*' && d === '/') { out[i] = ' '; out[i + 1] = ' '; mode = 0; i += 2; continue; } if (c !== '\n') out[i] = ' '; i++; }
  }
  return out.join('');
}

let STRICT = false;
function scanSource(srcRaw, file) {
  const src = stripComments(srcRaw);
  const out = [];
  const add = (idx, rule, detail) => out.push({ file, line: lineOf(src, idx), rule, detail });

  // ١) `… + D.noTest(...)` — اللي قبله لازم يخلص بمسافة (وإلا يبقى `1=1` + `AND` ملزوقين)
  const reNoTest = /D\.noTest\s*\(/g;
  let m;
  while ((m = reNoTest.exec(src))) {
    // النص اللي قبل noTest مش شرط للصح: noTest بيبدأ بمسافة لما بيرجّع شرط، وبيرجّع فاضي في التيست،
    // فالخطر كله في اللي بعده. الفحص القبلي متاح بـ--strict (بيطلع ١١٤ موضع سليم في الشجرة الحالية).
    if (STRICT) {
      const beforeS = literalBefore(src, m.index);
      if (beforeS && beforeS.text && !/\s$/.test(beforeS.text)) {
        add(m.index, 'noTest-no-space-before', 'النص قبل D.noTest بينتهي بـ«' + beforeS.text.slice(-12) + '» من غير مسافة (وضع strict)');
      }
    }
    // ٢) اللي بعده: لازم يبدأ بمسافة أو AND/OR، وإلا يبقى `=0code=?`
    let depth = 0, k = m.index + m[0].length - 1;
    for (; k < src.length; k++) { if (src[k] === '(') depth++; else if (src[k] === ')') { depth--; if (!depth) break; } }
    const after = literalAfter(src, k + 1);
    if (after && after.text) {
      if (!/^\s/.test(after.text) && !/^[);]/.test(after.text)) {   // 2026-12-21: «AND» من غير مسافة قبلها برضه باگ — noTest بترجع فاضي على برود فيبقى 1=1AND
        add(m.index, 'noTest-no-space-after', 'اللي بعد D.noTest بيبدأ بـ«' + after.text.slice(0, 12) + '» من غير مسافة ولا AND');
      } else if (/^\s*AND\s+(ORDER|GROUP|LIMIT|HAVING|OFFSET)\b/i.test(after.text)) {
        add(m.index, 'and-then-order', '«AND» جاية قبل ترتيب/تجميع من غير شرط — خطأ SQL وقت التنفيذ');
      } else if (/^\s+\S/.test(after.text) && !/^\s*(AND|OR|ORDER|GROUP|LIMIT|HAVING|OFFSET|\)|;)/i.test(after.text)) {
        add(m.index, 'noTest-missing-connector', 'اللي بعد D.noTest بيبدأ بـ«' + after.text.trim().slice(0, 14) + '» من غير AND/OR — لو noTest رجّع فاضي يبقى 1=1 ملزوق بشرط');
      }
    }
  }

  // ٣) `+ 'AND …` / `+ 'WHERE …`: `'…1=1' + 'AND …'` سليم (الشرط بيبدأ بمسافة) · `'…1=1' + 'AND…'` غلط (يبقى 1=1AND)
  const rePlus = /\+\s*(['"`])/g;
  while ((m = rePlus.exec(src))) {
    const lit = literalAfter(src, m.index);
    if (!lit || !/^(AND|WHERE)\b/i.test(lit.text)) continue;
    const before = literalBefore(src, m.index);
    if (before && before.text && !/\s$/.test(before.text)) {
      add(m.index, 'and-no-space-before', '«' + lit.text.slice(0, 12) + '» ملزوقة بعد «' + before.text.slice(-12) + '» من غير مسافة');
    }
  }

  // ٤) الشكل الصريح جوّه سلسلة واحدة: 1=1 ملزوق بكود، أو =0 ملزوق بكود
  const reGlue = /(1=1|\)=0|=\?)(?=[A-Za-z_][A-Za-z0-9_]*\s*=)/g;
  while ((m = reGlue.exec(src))) {
    const line = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index));
    if (!/SELECT|UPDATE|DELETE|WHERE|FROM/i.test(line)) continue;
    add(m.index, 'glued-sql', '«' + m[1] + '» ملزوقة بشرط من غير مسافة');
  }
  return out;
}

function scanRepo(root) {
  const dir = root || path.join(__dirname, '..');
  const findings = [];
  for (const f of jsFiles(dir)) {
    if (path.basename(f) === 'check-query-concat.js') continue;   // الأداة نفسها فيها الشرح بالأمثلة
    let src = '';
    try { src = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    if (!/noTest\s*\(|\+\s*['"`]\s*(AND|WHERE)/.test(src)) continue;   // فحص سريع
    for (const x of scanSource(src, path.relative(dir, f))) findings.push(x);
  }
  return findings;
}

module.exports = { scanSource, scanRepo, jsFiles, stripComments, setStrict: (v) => { STRICT = !!v; } };

if (require.main === module) {
  const json = process.argv.includes('--json');
  STRICT = process.argv.includes('--strict');
  const root = (process.argv.find((a) => a.startsWith('--root=')) || '').replace('--root=', '') || path.join(__dirname, '..');
  const findings = scanRepo(root);
  if (json) { console.log(JSON.stringify({ count: findings.length, findings }, null, 1)); process.exit(findings.length ? 1 : 0); }
  if (process.argv.includes('--lines')) {
    for (const x of findings) console.log(x.file + ':' + x.line);
    process.exit(findings.length ? 1 : 0);
  }
  if (!findings.length) { console.log('✓ مفيش لصق استعلام ناقص فاصل (' + jsFiles(root).length + ' ملف اتفحص)'); process.exit(0); }
  console.log('✗ ' + findings.length + ' موضع محتاج فاصل:');
  for (const x of findings) console.log('  ' + x.file + ':' + x.line + ' — ' + x.rule + ' — ' + x.detail);
  process.exit(1);
}
