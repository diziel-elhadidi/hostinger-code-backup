#!/usr/bin/env node
'use strict';
// 2026-12-18: بوابة القرص بعد الـcheckout — بديل الفحص القديم اللي كان بيحسب require('./x')
// بالنسبة لجذر الشجرة بدل مجلد الملف، وكان بيحسب الكلام اللي جوه الكومنتات (طلّع
// test/_harness و test/_portal1217 و ./x غلط على df66fe5 وهي موجودة فعلاً).
// الاستخدام: node ops-tools/disk-require-check.js <root> <file...>
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(process.argv[2] || '.');
const files = process.argv.slice(3).filter(Boolean);

function findRequires(src) {
  const out = [];
  let i = 0; const n = src.length; let q = null;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (q) {
      if (c === '\\') { i += 2; continue; }
      if (c === q) q = null;
      i++; continue;
    }
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { i += 2; while (i < n && !(src[i] === '*' && src[i + 1] === '/')) i++; i += 2; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; i++; continue; }
    if (src.startsWith('require', i)) {
      const before = i === 0 ? '' : src[i - 1];
      if (!/[A-Za-z0-9_$.]/.test(before)) {
        let j = i + 7;
        while (j < n && /\s/.test(src[j])) j++;
        if (src[j] === '(') {
          j++;
          while (j < n && /\s/.test(src[j])) j++;
          const qc = src[j];
          if (qc === '"' || qc === "'") {
            let k = j + 1, s = '';
            while (k < n && src[k] !== qc) {
              if (src[k] === '\\') { s += src[k + 1] || ''; k += 2; continue; }
              s += src[k]; k++;
            }
            // 2026-12-18: require('./' + name) و require('./x' + y) مسارات متغيرة — مش ملف ثابت، متتحسبش
            let k2 = k + 1;
            while (k2 < n && /\s/.test(src[k2])) k2++;
            const dynamicSpec = s.endsWith('/') || src[k2] === '+';
            if (s.startsWith('.') && !dynamicSpec) out.push(s);
            i = k + 1; continue;
          }
        }
      }
    }
    i++;
  }
  return out;
}

let missing = 0, checked = 0;
for (const f of files) {
  const abs = path.resolve(ROOT, f);
  let src;
  try { src = fs.readFileSync(abs, 'utf8'); }
  catch (e) { console.log('DISK_FILE_MISSING ' + f); missing++; continue; }
  const dir = path.dirname(abs);
  for (const spec of findRequires(src)) {
    const base = path.resolve(dir, spec);
    const cands = [base, base + '.js', base + '.cjs', base + '.json', path.join(base, 'index.js')];
    checked++;
    const ok = cands.some((c) => { try { return fs.statSync(c).isFile(); } catch (e) { return false; } });
    if (!ok) { console.log('DISK_REQUIRE_MISSING ' + f + ' -> ' + spec); missing++; }
  }
}
console.log('DISK_REQUIRE_CHECK files=' + files.length + ' requires=' + checked + ' missing=' + missing);
process.exit(missing ? 1 : 0);
