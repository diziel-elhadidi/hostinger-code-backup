'use strict';
// test/uj-drill-cleanup.test.js — كل مجلد حفر بيتشال لما العملية تخلص (أمر main 2026-12-22).
//   node test/uj-drill-cleanup.test.js
// السبب: ٣٦ مجلد × ١٦٠ ميغا في ٢٠ دقيقة على سيرفر التيست، لحد ما الكوتا قربت من حد الـdown.
const path = require('node:path');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
let fails = 0; let passes = 0;
const ok = (c, m, x) => { if (c) { passes++; console.log('  ✓ ' + m); } else { fails++; console.log('  ✗ ' + m + (x !== undefined ? ' — ' + x : '')); } };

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

// ---- sweep: مسح المجلدات القديمة اللي سابها رن سابق ----
const DRILL = require('./_drill.js');
const ROOTD = path.join(ROOT, '.testdata', 'drillroot');
fs.rmSync(ROOTD, { recursive: true, force: true }); fs.mkdirSync(ROOTD, { recursive: true });
const oldDir = path.join(ROOTD, 'restore-drill-old-aaaaaa');
const newDir = path.join(ROOTD, 'restore-drill-new-bbbbbb');
for (const d of [oldDir, newDir]) { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, '.drill'), ''); fs.writeFileSync(path.join(d, 'app.db'), Buffer.alloc(1024)); }
const past = new Date(Date.now() - 60 * 60000);
fs.utimesSync(oldDir, past, past);
ok(typeof DRILL.sweep === 'function', 'sweep() موجودة في _drill');
const r = (typeof DRILL.sweep === 'function') ? DRILL.sweep({ root: ROOTD, minAgeMinutes: 10 }) : { removed: 0, kept_young: 0, bytes: 0 };
ok(!fs.existsSync(oldDir), 'sweep بيمسح مجلد أقدم من ١٠ دقايق', 'removed=' + r.removed);
ok(fs.existsSync(newDir), 'sweep بيسيب المجلد الجديد (رن شغال)', 'kept_young=' + r.kept_young);
ok(r.bytes >= 1024, 'sweep بيرجّع البايتات اللي اتحررت', 'bytes=' + r.bytes);
fs.rmSync(ROOTD, { recursive: true, force: true });

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ': ok' + passes + ' xx' + fails);
console.log('COUNTER ok=' + passes + ' bad=' + fails);
process.exit(fails ? 1 : 0);
