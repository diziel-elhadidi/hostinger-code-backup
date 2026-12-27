'use strict';
// test/controls/counter-isolation.test.js — العدّاد بيدّي كل ملف دريل نضيف كـDATA_DIR، فحكم الملف
// مايتأثرش باللي قبله ولا بيسيب أثر للي بعده (أمر main ٢٧ ديسمبر ٢٠٢٦).
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const ROOT = path.join(__dirname, '..', '..');
const V = path.join(ROOT, 'tools', 'test-verdict.mjs');
let ok = 0, bad = 0;
const t = (c, m, d) => { if (c) { ok++; console.log('  ✓ ' + m); } else { bad++; console.log('  ✗ ' + m + (d ? ' -- ' + JSON.stringify(d) : '')); } };
const run = (files) => {
  const r = spawnSync(process.execPath, [V].concat(files, ['--cwd', ROOT, '--timeout', '180']), { encoding: 'utf8' });
  return String(r.stdout || '').trim().split('\n').slice(1).map((l) => l.split('\t'));
};
const UJ = path.join('test', 'uj-haz-02-permit-gate.test.js');
const CG = path.join('test', 'cleanup-guard.test.js');

const a1 = run([UJ]);
const a2 = run([UJ]);
t(a1.length === 1 && a2.length === 1, 'the counter returned one row per run', { a1: a1.length, a2: a2.length });
t(a1[0] && a1[0][7] !== 'FAIL', 'state-leaving file is not FAIL on its own (uj-haz-02)', a1[0] && a1[0][7]);
t(a1[0] && a2[0] && a1[0][7] === a2[0][7], 'same file twice in a row => same verdict', { first: a1[0] && a1[0][7], second: a2[0] && a2[0][7] });

const solo = run([CG]);
const pair = run([UJ, CG]);
t(solo.length === 1 && pair.length === 2, 'pair run returned two rows', { solo: solo.length, pair: pair.length });
t(solo[0] && pair[1] && solo[0][7] === pair[1][7], 'second file verdict unchanged by the first file', { solo: solo[0] && solo[0][7], after: pair[1] && pair[1][7] });
t(pair[0] && pair[0][7] !== 'FAIL', 'first file (state-leaving) still not FAIL inside a pair', pair[0] && pair[0][7]);

console.log('\nالنتيجة: ' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
