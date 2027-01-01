#!/usr/bin/env node
'use strict';
// ops/preflight-requires.js — فحص ما قبل النشر: كل require نسبي لازم له ملف موجود.
// بيغطي require('./x') و require('../x') من أي ملف .js في الشجرة، بما فيها المجلدات الفرعية.
// ٢ يناير ٢٠٢٧ (تنضيف الكود): الاستخراج بقى من ops/require-scan.js — نفس الكود اللي بيستخدمه
// ops-tools/disk-require-check.js. قبل كده كان الفحص ده بيقرا النص بـregex فبيحسب الـrequire
// اللي جوه كومنت ويطلع فشل كاذب، وكان فيه فحص تاني بيعمل نفس الحكاية بشكل صح.
const fs = require('fs'), path = require('path');
const { checkFiles } = require('./require-scan');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const SKIP = new Set(['node_modules', '.git', 'oneoff', 'download', 'uploads', 'backups', 'backup', 'archive', '.cagefs', 'public', 'test']);
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js') || e.name.endsWith('.cjs')) files.push(path.relative(ROOT, p));
  }
})(ROOT);
const r = checkFiles(ROOT, files);
console.log('PREFLIGHT_REQUIRES root=' + ROOT + ' files=' + files.length + ' requires=' + r.checked + ' missing=' + r.missing.length);
for (const x of r.missing.slice(0, 80)) console.log('  MISSING ' + x.file + ' → ' + x.spec);
if (r.missing.length) { console.log('PREFLIGHT_FAIL'); process.exit(1); }
console.log('PREFLIGHT_OK');
