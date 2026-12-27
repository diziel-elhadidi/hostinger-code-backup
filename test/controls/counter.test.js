'use strict';
// test/controls/counter.test.js - 11 control cases covering the 7 verdicts of tools/test-verdict.mjs
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const V = path.join(ROOT, 'tools', 'test-verdict.mjs');
const want = {
  'pass.test.js': 'PASS',
  'fail.test.js': 'FAIL',
  'pass-with-x0.test.js': 'PASS',
  'crash.test.js': 'CRASH',
  'skip.test.js': 'SKIP',
  'throw.test.js': 'FAIL',
  'sigkill.test.js': 'CRASH',
  'exit2-no-skip.test.js': 'CRASH',
  'pass-no-summary.test.js': 'PASS-BY-EXIT',
  'invalid.test.js': 'INVALID',
  'empty-pass.test.js': 'EMPTY-PASS'
};

let bad = 0;
for (const f of Object.keys(want)) {
  const exp = want[f];
  const r = spawnSync(process.execPath, [V, path.join('test', 'controls', f), '--cwd', ROOT], { encoding: 'utf8' });
  const line = (r.stdout || '').trim().split('\n').pop() || '';
  const got = line.split('\t')[7];
  const ok = got === exp;
  if (!ok) bad++;
  console.log((ok ? 'PASS ' : 'FAIL ') + f + ' -> ' + got + ' (want ' + exp + ')');
}
console.log(bad ? ('FAIL ' + bad) : 'OK - counter matches on 11 controls');
process.exit(bad ? 1 : 0);
