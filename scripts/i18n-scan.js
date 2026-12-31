'use strict';
// scripts/i18n-scan.js — المستخرِج الواحد لنصوص الواجهة العربية.
//   node scripts/i18n-scan.js                 → ملخص لكل المشروع (رقم واحد + أكبر الملفات)
//   node scripts/i18n-scan.js meta.js server.js → تفصيل لملفات محددة
//
// القاعدة: بنقرا الملف حرف حرف وبنفرّق بين نص (' " `) وتعليق (// /* */) وregex.
// أي تعديل على «إيه اللي بيتحسب نص» لازم يكون هنا بس — التيستات والمسح بيستدعوا نفس الدالة.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const AR = /[\u0600-\u06FF]/;
const CODE = /\)\s*[;,}]|=>|\.split\(|\.length|\.map\(|cta:\s*$|`/;
const MIN = 6, MAX = 120;

// ---------- الكتالوج الحقيقي ----------
function loadCatalog() {
  const w = {}; w.window = w;
  vm.createContext(w);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'), w, { filename: 'i18n-en.js' });
  return w.I18N_EN || {};
}
const NORM = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();

function loadNonUi() {
  try { return new Set((JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'non-ui-strings.json'), 'utf8')).items || []).map((x) => NORM(x.ar))); }
  catch (e) { return new Set(); }
}

// ---------- المستخرِج ----------
// بيرجّع [{ar, line}] لكل نص فيه حروف عربية، بغض النظر عن نوع علامة التنصيص.
function literals(src) {
  const out = []; let i = 0, line = 1; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i + 1 < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
      i += 2; continue;
    }
    // regex literal — بيتخطى عشان أقواسه وعلاماته ما تبوّظش عدّ النصوص
    if (c === '/' && /[=(,:;[!&|?{}]|\breturn$/.test(src.slice(Math.max(0, i - 12), i).trimEnd() + ' ')) {
      i++; let inClass = false;
      while (i < n && src[i] !== '\n') {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === '[') inClass = true;
        else if (src[i] === ']') inClass = false;
        else if (src[i] === '/' && !inClass) { i++; break; }
        i++;
      }
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; const start = line; i++; const buf = []; let escaped = false;
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') { escaped = true; buf.push(src[i] + src[i + 1]); i += 2; continue; }
        if (src[i] === '\n') { if (q === '`') { line++; buf.push('\n'); i++; continue; } break; }
        buf.push(src[i]); i++;
      }
      i++;
      const s = buf.join('');
      if (AR.test(s)) out.push({ ar: s, line: start, quote: q, escaped });
      continue;
    }
    i++;
  }
  return out;
}

// هل النص ده «نص واجهة» فعلاً؟ (نفس الشروط اللي في التيستات)
function isUiText(s) {
  if (!AR.test(s)) return false;
  if (s.length < MIN || s.length > MAX) return false;
  if (s.includes('${')) return false;              // نص متحرك — مش مفتاح كتالوج
  if (s.includes('\\')) return false;              // فيه هروب — مش نص واجهة خام
  if (CODE.test(s)) return false;                  // قسيمة كود
  if ((s.match(/\(/g) || []).length !== (s.match(/\)/g) || []).length) return false;
  return true;
}

// تقرير ملف واحد
function reportFile(file, ctx) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const seen = new Map();
  for (const it of literals(src)) {
    const k = NORM(it.ar);
    if (!k || seen.has(k)) continue;
    if (!isUiText(it.ar)) continue;
    seen.set(k, it);
  }
  const missing = [];
  let translated = 0, excluded = 0, dynamic = 0;
  for (const [k, it] of seen) {
    if (ctx.catalog[k] != null || ctx.keys.has(k)) { translated++; continue; }
    if (ctx.nonUi.has(k)) { excluded++; continue; }
    missing.push({ ar: it.ar, line: it.line });
  }
  return { file, unique: seen.size, translated, excluded, dynamic, missing };
}

const SKIP = /^(\.git|node_modules|test|vendor|data|monitor|deploy|fonts|pylibs|docs|scripts|ops|patches|public\/site-preview|public\/site-preview-v1|public\/prerender)(\/|$)/;

function walk(dir, acc) {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f); const rel = path.relative(ROOT, p);
    if (SKIP.test(rel)) continue;
    let st; try { st = fs.statSync(p); } catch (e) { continue; }
    if (st.isDirectory()) { walk(p, acc); continue; }
    if (!/\.(js|cjs)$/.test(f) || /\.min\.js$/.test(f)) continue;
    if (rel === 'public/i18n-en.js') continue;
    acc.push(rel);
  }
  return acc;
}

function main() {
  const catalog = loadCatalog();
  const ctx = { catalog: Object.fromEntries(Object.entries(catalog).map(([k, v]) => [NORM(k), v])), keys: new Set(), nonUi: loadNonUi() };
  const args = process.argv.slice(2);
  const files = args.length ? args : walk(ROOT, []);
  let total = 0, filesWith = 0; const per = [];
  for (const f of files) {
    let r; try { r = reportFile(f, ctx); } catch (e) { continue; }
    if (r.missing.length) { per.push([f, r.missing.length]); total += r.missing.length; filesWith++; }
    if (args.length) console.log(r.file + ': نصوص ' + r.unique + ' · مترجم ' + r.translated + ' · مستثنى ' + r.excluded + ' · من غير ترجمة ' + r.missing.length);
  }
  per.sort((a, b) => b[1] - a[1]);
  if (!args.length) {
    console.log('ملفات مفحوصة: ' + files.length);
    console.log('ملفات فيها نصوص من غير ترجمة: ' + filesWith);
    console.log('إجمالي النصوص من غير ترجمة: ' + total);
    for (const [f, n] of per.slice(0, 12)) console.log('  ' + String(n).padStart(5) + ' ' + f);
  }
  return { total, filesWith, per };
}

module.exports = { literals, isUiText, reportFile, loadCatalog, loadNonUi, NORM, walk, main, ROOT, AR };
if (require.main === module) main();
