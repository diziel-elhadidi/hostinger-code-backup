'use strict';
// test/_counter-selftest.cjs — يتأكد إن العدّاد الوحيد بيتصنّف صح على ٦ ملفات تحكم قبل أي ران حقيقي.
// القاعدة ١ من قواعد ٢٧ ديسمبر: عدّاد واحد متجرب على ناجح · فاشل · ناجح فيه «✗0» · كراش · SKIP · exit2 بلا SKIP.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const C = require('../tools/verify-counter.cjs');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-ctl-'));
const mk = (name, body) => { const p = path.join(DIR, name); fs.writeFileSync(p, body); return p; };
const fx = {
  pass: mk('ctl-pass.js', "console.log('OK one');process.exit(0);\n"),
  fail: mk('ctl-fail.js', "console.log('BAD two');process.exit(1);\n"),
  passZero: mk('ctl-pass-zero.js', "console.log('9 OK');console.log('0 BAD - ALL OK');process.exit(0);\n"),
  crash: mk('ctl-crash.js', "throw new Error('boom');\n"),
  sigkill: mk('ctl-sigkill.js', "process.kill(process.pid, 'SIGKILL');\n"),
  skip: mk('ctl-skip.js', "console.log('SKIP: not applicable');process.exit(2);\n"),
  exit2: mk('ctl-exit2.js', "console.log('all fine');process.exit(2);\n"),
};
const expect = { pass: 'PASS', fail: 'FAIL', passZero: 'PASS', crash: 'FAIL', sigkill: 'CRASH', skip: 'SKIP', exit2: 'CRASH' };
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

for (const k of Object.keys(fx)) {
  const r = C.runOne(fx[k]);
  ok(r.verdict === expect[k], 'classify ' + k + ' = ' + expect[k], { exit: r.exit, got: r.verdict });
}
const a = C.runSet([fx.pass, fx.fail, fx.skip]);
const b = C.runSet([fx.pass, fx.fail, fx.skip]);
ok(C.compare(a, b).identical, 'same run twice = same verdict by name', C.compare(a, b).diffs);
const s = C.summarize(C.runSet([fx.pass, fx.fail, fx.sigkill, fx.skip]));
ok(s.files === 4 && s.pass === 1 && s.fail === 2 && s.skip === 1 && s.crashed === 1, 'summary 4 = 1 pass, 2 fail (incl crash), 1 skip', s);
const z = C.runOne(fx.passZero);
ok(z.exit === 0 && z.verdict === 'PASS', 'passing file that prints zero-fail text counts PASS', { exit: z.exit, verdict: z.verdict });
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log('\n' + (fail ? 'FAILED' : 'OK') + ' - ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
