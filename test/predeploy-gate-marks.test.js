'use strict';
// test/predeploy-gate-marks.test.js — بوابة النشر: علامة فشل = FAIL حتى لو rc=0 (أمر main ٢٥ ديسمبر)
const fs = require('fs'); const os = require('os'); const path = require('path');
const { spawnSync } = require('child_process');
const SH = path.join(__dirname, '..', 'scripts', 'gate-marks.sh');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-gatemarks-'));
const mk = (name, text) => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
const run = (log, rc) => spawnSync('bash', [SH, log, String(rc)], { encoding: 'utf8' });
let n = 0;
const ok = (cond, label, extra) => { n++; if (!cond) { console.log('x  ' + label + (extra ? ' - ' + extra : '')); process.exitCode = 1; } else console.log('ok  ' + label); };

let r = run(mk('ok.log', 'OK  step one\n✓5 ✗0\nok  done\n'), 0);
ok(r.status === 0, 'علامات نجاح بس + rc=0 يعنى PASS', r.stdout);

r = run(mk('bad1.log', '✓3 ✗1\n'), 0);
ok(r.status === 1 && /FAIL_MARKS/.test(r.stdout), '✗1 مع rc=0 يعنى FAIL_MARKS', r.stdout);

r = run(mk('bad2.log', 'ok  one\nx  two\n'), 0);
ok(r.status === 1, 'سطر يبدأ x مع rc=0 يعنى FAIL', r.stdout);

r = run(mk('empty.log', 'لا شيء\n'), 5);
ok(r.status === 1 && /FAIL_RC/.test(r.stdout), 'rc=5 بلا علامات يعنى FAIL_RC', r.stdout);

r = run(mk('count.log', 'ok  a\nok  b\nx  c\n'), 0);
ok(/pass=2 fail=1/.test(r.stdout), 'عد ok/x الانجليزي 2/1', r.stdout);

console.log('TOTAL ' + n);
