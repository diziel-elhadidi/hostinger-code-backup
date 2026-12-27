'use strict';
// test/controls/counter.test.js — يتحقق إن العدّاد الرسمي (tools/test-verdict.mjs) لسه بيدي
// الحكم الصح على الخمسة: ناجح · فاشل · ناجح فيه «✗0» · كراش · SKIP.
//   node test/controls/counter.test.js
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const V = path.join(ROOT, 'tools', 'test-verdict.mjs');
const want = {
  'pass.test.js': 'PASS',
  'fail.test.js': 'FAIL',
  'pass-with-x0.test.js': 'PASS',
  'crash.test.js': 'CRASH',
  'skip.test.js': 'SKIP'
};

let bad = 0;
for (const f of Object.keys(want)) {
  const exp = want[f];
  const r = spawnSync(process.execPath, [V, path.join('test', 'controls', f), '--cwd', ROOT], { encoding: 'utf8' });
  const line = (r.stdout || '').trim().split('\n').pop() || '';
  const got = line.split('\t')[7];
  const ok = got === exp;
  if (!ok) bad++;
  console.log((ok ? '✓ ' : '✗ ') + f + ' → ' + got + ' (متوقع ' + exp + ')');
}
console.log(bad ? ('FAIL ' + bad) : 'OK — العدّاد مطابق على الخمسة');
process.exit(bad ? 1 : 0);
