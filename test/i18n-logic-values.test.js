'use strict';
// بوابة قيم المنطق (i18n): أي نص عربي مخزّن أو بيتقارن أو بيتبعت كـvalue مايتغيّرش مع دفعات الترجمة.
// النص ده بيشتغل جوه test/run-all.js تلقائيًا (اسمه *.test.js) — وبيشتغل في الـCI كمان.
//   node test/i18n-logic-values.test.js
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'i18n-logic-values.js');
const BASE = path.join(ROOT, 'i18n', 'logic-values-baseline.json');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

ok(fs.existsSync(SCRIPT), 'سكربت البوابة موجود (scripts/i18n-logic-values.js)');
ok(fs.existsSync(BASE), 'الخط الأساسي موجود (i18n/logic-values-baseline.json)');
if (!fs.existsSync(SCRIPT) || !fs.existsSync(BASE)) { console.log('\nFAIL ' + fails); process.exit(1); }

const r = spawnSync(process.execPath, [SCRIPT], { cwd: ROOT, encoding: 'utf8' });
const out = (r.stdout || '') + (r.stderr || '');
const summary = out.split('\n').filter((l) => /قيم منطقية في الخط الأساسي|قيم منطقية اختفت/.test(l)).join(' · ');
ok(r.status === 0, 'مفيش قيمة منطقية عربية اتغيّرت أو اختفت', summary || out.slice(0, 200));

if (fails) {
  console.log('\n' + out.split('\n').filter((l) => /^  [-+] |✗/.test(l)).slice(0, 30).join('\n'));
  console.log('\nFAIL ' + fails);
  process.exit(1);
}
console.log('\nOK — بوابة قيم المنطق سليمة');
