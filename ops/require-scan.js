'use strict';
// ops/require-scan.js — قراءة الـrequire النسبي من كود جافاسكريبت، **نسخة واحدة** للفحصين.
//
// ليه: كان فيه فحصين لنفس الحكاية:
//   • ops/preflight-requires.js     — بيمشي الشجرة كلها قبل النشر، بس بيقرا النص بـregex فبيحسب
//                                     الكلام اللي جوه الكومنتات (طلع false positives على df66fe5).
//   • ops-tools/disk-require-check.js — سكانر بيفهم الكومنتات والنصوص، بس بيتنادى على ملفات محددة.
// الاتنين بقوا بيستخدموا الدالة دي: استخراج واحد + نفس قواعد المسارات + نفس الحكم.
//
// القواعد:
//   • الكومنتات (// و /* */) والنصوص بتتخطى — require مكتوب جوه كومنت مش استدعاء.
//   • require('./' + name) و require('./x' + y) مسارات متغيرة — مش ملف ثابت، متتحسبش.
//   • المسار بيتحل بالنسبة لمجلد الملف (مش جذر الشجرة) — ده اللي كان بيغلط قبل ١٨ ديسمبر.
const fs = require('node:fs');
const path = require('node:path');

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

// بيتحل المسار النسبي لملف موجود فعلًا؟ نفس ترتيب الامتدادات المستخدم في الاتنين.
function resolves(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const cands = [base, base + '.js', base + '.cjs', base + '.json', path.join(base, 'index.js')];
  return cands.some((c) => { try { return fs.statSync(c).isFile(); } catch (e) { return false; } });
}

// فحص مجموعة ملفات: بيرجّع { checked, missing: [{ file, spec }] }
function checkFiles(root, files) {
  const missing = [];
  let checked = 0;
  for (const f of files) {
    const abs = path.resolve(root, f);
    let src;
    try { src = fs.readFileSync(abs, 'utf8'); } catch (e) { missing.push({ file: f, spec: '(الملف نفسه مش موجود)' }); continue; }
    for (const spec of findRequires(src)) {
      checked++;
      if (!resolves(abs, spec)) missing.push({ file: f, spec });
    }
  }
  return { checked, missing };
}

module.exports = { findRequires, resolves, checkFiles };
