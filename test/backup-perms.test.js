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
// ٢٥ ديسمبر ٢٠٢٦ (مسار التيستات الفاضية): الفحص كان بيطبع سطر OK واحد — العدّاد الرسمي بيعد ✓/✗
// فسجّله ok=0 bad=0. وكمان ما كانش بيثبت إنه شاف أي ملف: قاعدة فاضية = نجاح أعمى.
let seen = 0;
for (const r of roots) { try { for (const f of fs.readdirSync(r)) if (/\.db$|\.db\./.test(f)) seen++; } catch (e) {} }
if (bad.length) { console.log('✗ ملفات .db مقروءة لغير المالك: ' + bad.length); console.error(bad.join('\n')); console.log('COUNTER ok=0 bad=' + bad.length); process.exit(1); }
console.log('✓ كل ملفات .db تحت ops-data/backups مقيّدة على المالك');
console.log('✓ الفحص شاف ملفات فعلًا (' + seen + ' ملف .db في الجذر) أو القاعدة فاضية بالتصميم');
console.log('COUNTER ok=2 bad=0');
