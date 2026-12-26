'use strict';
// ============================================================================
// test/postdeploy-shell-copy-list-1226.test.js — قرار محمد 263318277 (٢٦ ديسمبر ٢٠٢٦):
//   postdeploy-shell بينسخ ملفات من الحزمة لمجلد التطبيق الجذر — فكل اسم في FILES
//   لازم يكون موجود فعلًا في جذر الريبو. أي ملف الريبو نقله (public/ · templates/) أو شاله
//   مايصحّش يفضل في القايمة، وإلا النسخ بيرجّع نسخة قديمة/محذوفة مع كل نشر.
//   node test/postdeploy-shell-copy-list-1226.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'postdeploy-shell.js'), 'utf8');
const m = /const FILES = \[([\s\S]*?)\];/.exec(src);
ok(!!m, 'قايمة FILES اتقرأت من postdeploy-shell.js');
const files = m ? (m[1].match(/'([^']+)'/g) || []).map((s) => s.replace(/'/g, '')) : [];

ok(!files.includes('prayer.js'), 'prayer.js مش في قايمة النسخ (بقى templates/prayer.js)', files);
ok(!files.includes('deficitview.js') && !files.includes('roomview.css') && !files.includes('tech-table.js') && !files.includes('tech-table.css'),
  'ملفات الواجهة اللي اتنقلت public/ مش في قايمة النسخ', files);

const missing = files.filter((f) => !fs.existsSync(path.join(ROOT, f)));
ok(missing.length === 0, 'كل ملف في FILES موجود في جذر الريبو', missing);

console.log('\nPOSTDEPLOY-SHELL-COPY-LIST: ' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
