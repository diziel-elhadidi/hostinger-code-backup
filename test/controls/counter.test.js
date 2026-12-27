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
// ENV-CONTRACT controls (أمر main ٢٧ ديسمبر ٢٠٢٦): العدّاد بيظبط البيئة الناقصة وبيحذّر لو DZ_ENVGUARD_CI ناقص.
const ENV_KEYS = ['GITHUB_WORKSPACE', 'RUNNER_TEMP', 'DZ_ENVGUARD_CI'];
const cleanEnv = () => { const e = Object.assign({}, process.env); for (const k of ENV_KEYS) delete e[k]; return e; };
const probe = 'import("' + V.replace(/\\/g, '/') + '").then((m) => console.log(m.ENV_COMPARABLE, process.env.GITHUB_WORKSPACE, process.env.RUNNER_TEMP, process.env.DZ_ENVGUARD_CI))';
const r1 = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', env: cleanEnv() });
const got1 = (r1.stdout || '').trim(); const w1 = /WARN NOT_COMPARABLE/.test(r1.stderr || '');
const ok1 = got1 === 'false /workspace /tmp 1' && w1;
if (!ok1) bad++;
console.log((ok1 ? 'PASS ' : 'FAIL ') + 'env-contract/defaulted -> ' + JSON.stringify(got1) + ' warn=' + w1);
const r2 = spawnSync(process.execPath, ['-e', probe], { encoding: 'utf8', env: Object.assign(cleanEnv(), { DZ_ENVGUARD_CI: '1' }) });
const got2 = (r2.stdout || '').trim(); const w2 = /WARN NOT_COMPARABLE/.test(r2.stderr || '');
const ok2 = got2 === 'true /workspace /tmp 1' && !w2;
if (!ok2) bad++;
console.log((ok2 ? 'PASS ' : 'FAIL ') + 'env-contract/explicit -> ' + JSON.stringify(got2) + ' warn=' + w2);
console.log(bad ? ('FAIL ' + bad) : 'OK - counter matches on 13 controls');
process.exit(bad ? 1 : 0);
