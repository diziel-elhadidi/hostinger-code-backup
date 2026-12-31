'use strict';
// p12-harness-handle-closed.test.js — بند الشيت HARNESS-HANDLE-NOT-CLOSED (P12)
// البند: deliver-credit-classes و offer-accept-needs-price كانوا بينادوا الهارنس ومبيقفلوش المقبض،
// فالعملية مابتعرفش تخرج (التيست بيعلّق). الإصلاح: rc=0 في ٣ و٢ ثانية.
// التيست ده بيشغّل الملفين كعمليتين منفصلتين بسقف زمني — لو علّقوا، الفحص بيفشل بدل ما يعلّق الران كله.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };
const ROOT = path.join(__dirname, '..');
const LIMIT = 60000;

for (const f of ['deliver-credit-classes.test.js', 'offer-accept-needs-price.test.js']) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [path.join('test', f)], { cwd: ROOT, encoding: 'utf8', timeout: LIMIT, env: Object.assign({}, process.env, { NODE_ENV: 'test' }) });
  const ms = Date.now() - t0;
  const timedOut = r.error && (r.error.code === 'ETIMEDOUT' || /timed? ?out/i.test(String(r.error.message || '')));
  ok(!timedOut, '١) ' + f + ' بيخرج لوحده (مش بيعلّق)', { ms: ms, err: r.error && r.error.message });
  ok(r.status === 0, '٢) ' + f + ' بينتهي بكود ٠ — الوقت ' + ms + 'ms', { status: r.status, tail: String(r.stdout || '').slice(-160) });
  ok(ms < 45000, '٣) ' + f + ' بيخلص في أقل من ٤٥ ثانية (' + ms + 'ms)', ms);
}

console.log('\np12-harness-handle-closed: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
