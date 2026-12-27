'use strict';
// test/controls/counter-verdicts-stable.test.js — الأحكام بالاسم على نفس الملفات مااتغيّرتش بعد تعديل رسالة التحذير.
// البازلاين test/controls/verdicts-baseline.tsv اتولّد بالعدّاد 8146d960… قبل التعديل.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');
const V = path.join(ROOT, 'tools', 'test-verdict.mjs');
const base = fs.readFileSync(path.join(__dirname, 'verdicts-baseline.tsv'), 'utf8').trim().split('\n').map((l) => l.split('\t'));
let ok = 0, bad = 0;
const t = (c, m, d) => { if (c) { ok++; console.log('  ✓ ' + m); } else { bad++; console.log('  ✗ ' + m + (d ? ' -- ' + JSON.stringify(d) : '')); } };
const r = spawnSync(process.execPath, [V].concat(base.map((b) => b[0]), ['--cwd', ROOT, '--timeout', '180']), { encoding: 'utf8' });
const rows = String(r.stdout || '').trim().split('\n').slice(1).filter(Boolean).map((l) => l.split('\t'));
t(rows.length === base.length, 'same number of rows as the baseline', { got: rows.length, want: base.length });
for (let i = 0; i < base.length; i++) {
  const got = rows[i] ? rows[i][7] : 'MISSING';
  t(got === base[i][1], 'verdict unchanged by name: ' + path.basename(base[i][0]) + ' = ' + base[i][1], { got, want: base[i][1] });
}
t(!/WARN NOT_COMPARABLE/.test(String(r.stderr || '')), 'no NOT_COMPARABLE warning on a clean normal-path run', String(r.stderr || '').slice(0, 200));
t(/env_guard=normal/.test(String(r.stderr || '')), 'TOTALS carries env_guard=normal on the normal path', String(r.stderr || '').slice(-200));
console.log('\nالنتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
