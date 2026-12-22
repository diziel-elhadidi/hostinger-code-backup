'use strict';
// scripts/scan-comment-defines.js — أثر الدمج: تعريف اتدفن في تعليق والكود بيعتمد عليه.
// حادثة الأصل: PUBLIC_HOST كان معرّف جوه تعليق // في seo.js → ReferenceError على كل HTML ديناميكي.
// القاعدة (بلا ضوضاء): الاسم معرّف في تعليق سطري + مستخدم كمعرّف حقيقي في نفس الملف + **مش معرّف في أي كود حقيقي**.
// الاسم اللي ليه تعريف حقيقي في نفس الملف = توثيق، مش خطر — بيتجاهل.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'patches', '.wp09data', 'backups', 'data', 'logs', 'public']);
const CMT_DEF = /^\s*\/\/\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/;
const CMT_ANY = /^\s*\/\/\s*([A-Za-z_$][\w$]*)\s*=/;

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    let st; try { st = fs.statSync(full); } catch (e) { continue; }
    if (st.isDirectory()) { walk(full, out); continue; }
    if (/\.(js|cjs|mjs)$/.test(name)) out.push(full);
  }
}
const files = []; walk(ROOT, files);
const hits = [];
for (const f of files) {
  let src; try { src = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  const lines = src.split('\n');
  const cmt = new Map();
  lines.forEach((l, i) => { const m = CMT_DEF.exec(l) || CMT_ANY.exec(l); if (m && m[1]) cmt.set(m[1], i + 1); });
  if (!cmt.size) continue;
  const code = lines.filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
  for (const [name, defLine] of cmt) {
    const idRe = new RegExp('(^|[^\\w$.])' + name.replace(/\$/g, '\\$') + '($|[^\\w$])');
    if (!idRe.test(code)) continue;                                  // مش مستخدم في كود → تعليق ميت
    const realDef = new RegExp('(?:const|let|var|function)\\s+' + name.replace(/\$/g, '\\$') + '\\b|\\b' + name.replace(/\$/g, '\\$') + '\\s*[:=]\\s*[^=]');
    if (realDef.test(code)) continue;                                 // ليه تعريف حقيقي → توثيق
    hits.push({ file: path.relative(ROOT, f), name, defLine });
  }
}
console.log('scanned files: ' + files.length);
console.log('BURIED_DEFINE_USED_IN_CODE: ' + hits.length);
for (const h of hits) console.log('  ' + h.file + ' :: ' + h.name + ' — معرّف في تعليق سطر ' + h.defLine + ' ومستخدم في كود ومش معرّف في أي كود');
let seo = 'SEO_PUBLIC_HOST ok (معرّف في كود)';
try {
  const s = fs.readFileSync(path.join(ROOT, 'seo.js'), 'utf8');
  const code = s.split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
  if (!/(?:const|let|var)\s+PUBLIC_HOST\b/.test(code)) seo = 'SEO_PUBLIC_HOST MISSING — معرّف في تعليق بس';
} catch (e) { seo = 'seo.js مش موجود'; }
console.log(seo);
process.exit(hits.length ? 1 : 0);
