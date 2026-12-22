'use strict';
// scripts/scan-comment-defines.js — 2026-12-22 (أمر main): أثر الدمج اللي كسر برود.
// PUBLIC_HOST كان متعرّف جوه تعليق // في seo.js، فكل HTML ديناميكي بقى ٥٠٠ بعد النشر.
// الفحص دقيق: بيجمع الأسماء اللي اتعرفت جوه تعليق سطري، وبعدين يشوف هل الاسم مستخدم
// في كود حقيقي في نفس الملف (سطر مش تعليق). الاسم المدفون + مستخدم = خطر.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'patches', '.wp09data', 'docs', 'backups', 'data', 'logs']);
const DEF_RES = [
  /^\s*\/\/\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/,
  /^\s*\/\/\s*([A-Z][A-Z0-9_]{2,})\s*=/,
  /^\s*\/\/\s*process\.env\.([A-Z_][A-Z0-9_]*)\s*=/
];

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    let st; try { st = fs.statSync(full); } catch (e) { continue; }
    if (st.isDirectory()) { walk(full, out); continue; }
    if (!/\.(js|cjs|mjs)$/.test(name)) continue;
    out.push(full);
  }
}

const files = [];
walk(ROOT, files);
const hits = [];
for (const f of files) {
  let src; try { src = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  const lines = src.split('\n');
  const buried = new Map();   // name -> {line, text}
  lines.forEach((l, i) => {
    for (const re of DEF_RES) {
      const m = re.exec(l);
      if (m && m[1]) buried.set(m[1], { line: i + 1, text: l.trim().slice(0, 150) });
    }
  });
  if (!buried.size) continue;
  for (const [name, info] of buried) {
    const useRe = new RegExp('(^|[^\\w$.])' + name.replace(/\$/g, '\\$') + '($|[^\\w$])');
    let usedInCode = null;
    for (let i = 0; i < lines.length; i++) {
      if (i + 1 === info.line) continue;
      const l = lines[i];
      if (/^\s*\/\//.test(l)) continue;
      if (/^\s*\*/.test(l)) continue;
      if (useRe.test(l)) { usedInCode = i + 1; break; }
    }
    if (usedInCode) hits.push({ file: path.relative(ROOT, f), defLine: info.line, useLine: usedInCode, name, text: info.text });
  }
}

console.log('scanned files: ' + files.length);
console.log('BURIED_DEFINE_USED_IN_CODE: ' + hits.length);
for (const h of hits) console.log('  ' + h.file + ' :: ' + h.name + ' — معرّف في تعليق سطر ' + h.defLine + ' ومستخدم في كود سطر ' + h.useLine + ' :: ' + h.text);

let seoBad = null;
try {
  const seo = fs.readFileSync(path.join(ROOT, 'seo.js'), 'utf8').split('\n');
  seo.forEach((l, i) => { if (/PUBLIC_HOST/.test(l) && /^\s*\/\//.test(l)) seoBad = { line: i + 1, text: l.trim().slice(0, 160) }; });
} catch (e) {}
console.log(seoBad ? ('SEO_PUBLIC_HOST_IN_COMMENT line ' + seoBad.line + ' :: ' + seoBad.text) : 'SEO_PUBLIC_HOST_IN_COMMENT none');
process.exit(hits.length || seoBad ? 1 : 0);
