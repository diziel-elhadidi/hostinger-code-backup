'use strict';
// test/uj-drill-cleanup.test.js — كل مجلد حفر بيتشال لما العملية تخلص (أمر main 2026-12-22).
//   node test/uj-drill-cleanup.test.js
// السبب: ٣٦ مجلد × ١٦٠ ميغا في ٢٠ دقيقة على سيرفر التيست، لحد ما الكوتا قربت من حد الـdown.
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
let fails = 0; let passes = 0;
const ok = (c, m, x) => { if (c) { passes++; console.log('  ok  ' + m); } else { fails++; console.log('  XX  ' + m + (x !== undefined ? ' — ' + x : '')); } };

const CHILD = [
  "const d = require('./test/_drill.js').mk('ujgc');",
  "require('node:fs').writeFileSync(require('node:path').join(d, 'marker.txt'), 'x');",
  "process.stdout.write('@@DIR@@' + d + '@@END@@');",
].join('\n');

function runChild(extraEnv) {
  const env = Object.assign({}, process.env, { DIZIEL_KEEP_ALIVE_ON_REJECTION: '1' }, extraEnv || {});
  const out = execFileSync(process.execPath, ['-e', CHILD], { cwd: ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const m = String(out).match(/@@DIR@@([\s\S]*?)@@END@@/);
  if (!m) throw new Error('مفيش مسار من العملية الابنة: ' + String(out).slice(-200));
  return m[1];
}

const d1 = runChild({});
ok(!fs.existsSync(d1), 'مجلد الحفر بيتشال بعد ما العملية تخلص', d1);
ok(/restore-drill-ujgc-|dz-test-ujgc-/.test(d1), 'المجلد بياخد الاسم الصح (restore-drill-* أو dz-test-*)', d1);

const d2 = runChild({ KEEP_DRILL: '1' });
ok(fs.existsSync(d2), 'KEEP_DRILL=1 بيسيب المجلد للتشخيص', d2);
try { fs.rmSync(d2, { recursive: true, force: true }); } catch (e) { }

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ok' + passes + ' xx' + fails);
process.exit(fails ? 1 : 0);
