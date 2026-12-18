#!/usr/bin/env node
'use strict';
// ops/preflight-requires.js — فحص ما قبل النشر: كل require نسبي لازم له ملف موجود.
// بيغطي require('./x') و require('../x') من أي ملف .js في الشجرة، بما فيها المجلدات الفرعية.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const SKIP = new Set(['node_modules', '.git', 'oneoff', 'download', 'uploads', 'backups', 'backup', 'archive', '.cagefs', 'public', 'test']);
const files = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith('.js') || e.name.endsWith('.cjs')) files.push(p);
  }
})(ROOT);
const RE = /require\(\s*['"](\.[^'"]+)['"]\s*\)/g;
const missing = [];
let checked = 0;
for (const f of files) {
  if (f.endsWith('preflight-requires.js')) continue;
  const src = fs.readFileSync(f, 'utf8');
  let m;
  while ((m = RE.exec(src))) {
    const spec = m[1];
    const base = path.resolve(path.dirname(f), spec);
    const cands = [base, base + '.js', base + '.cjs', base + '.json', path.join(base, 'index.js')];
    checked++;
    if (!cands.some((c) => { try { return fs.statSync(c).isFile(); } catch (e) { return false; } })) {
      missing.push(path.relative(ROOT, f) + ' → ' + spec);
    }
  }
}
console.log('PREFLIGHT_REQUIRES root=' + ROOT + ' files=' + files.length + ' requires=' + checked + ' missing=' + missing.length);
for (const x of missing.slice(0, 80)) console.log('  MISSING ' + x);
if (missing.length) { console.log('PREFLIGHT_FAIL'); process.exit(1); }
console.log('PREFLIGHT_OK');
