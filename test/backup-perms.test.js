// 2026-12-15 (أمر main): يفشل لو أي ملف .db تحت ops-data أو backups مقروء لغير المالك
'use strict';
const fs = require('fs'), path = require('path');
// 2026-12-19 (أمر main): دريل بالقاعدة قبل require('../db').
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('bperms-');
const D = require('../db');
const roots = [D.DATA_DIR, path.join(D.DATA_DIR, 'backups'), path.join(D.DATA_DIR, 'exports')];
const bad = [];
function walk(d, depth) {
  if (depth > 4) return;
  let list = [];
  try { list = fs.readdirSync(d); } catch (e) { return; }
  for (const f of list) {
    const p = path.join(d, f);
    let st; try { st = fs.statSync(p); } catch (e) { continue; }
    if (st.isDirectory()) { walk(p, depth + 1); continue; }
    if (/\.db$|\.db\./.test(f)) { if ((st.mode & 0o077) !== 0) bad.push(p + ' mode=' + (st.mode & 0o777).toString(8)); }
  }
}
for (const r of roots) walk(r, 0);
if (bad.length) { console.error('FAIL نسخ قاعدة مقروءة لغير المالك:\n' + bad.join('\n')); process.exit(1); }
console.log('OK كل ملفات .db تحت ops-data/backups مقيّدة على المالك');
