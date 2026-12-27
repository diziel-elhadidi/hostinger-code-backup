'use strict';
// ============================================================================
// test/gate-passed-env-opens-deploy.behavior.test.js — GATE-PASSED-ENV-OPENS-DEPLOY (بند ١٧٥)
//   العيب: ops/deploy-guarded.sh كان بيتحقق من [ "${GATE_PASSED:-0}" != "1" ] — أي حد يصدّر
//   المتغيّر بيعدّي النشر من غير أي بوابة.
//   اللي بيتقاس: كود خروج سكربت النشر + السطر اللي بيطبعه، لما متغيّر تجاوز بيتصدّر.
//   الفحص بيقف عند أول خطوة (رفض المتغيّر) فمش بيلمس أي حاجة على السيرفر.
//   node test/gate-passed-env-opens-deploy.behavior.test.js
// ============================================================================
const { spawnSync } = require('node:child_process');
const path = require('node:path'), fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const SH = path.join(__dirname, '..', 'ops', 'deploy-guarded.sh');
ok(fs.existsSync(SH), 'GATE-PASSED: سكربت النشر المحروس موجود');

const run = (env) => spawnSync('bash', [SH, 'HEAD'], {
  env: Object.assign({}, process.env, { DEPLOY_LOG: '/tmp/dz-deploy-test.log' }, env),
  encoding: 'utf8', timeout: 30000,
});

// ١) GATE_PASSED=1 — كان بيفتح النشر
for (const v of ['GATE_PASSED', 'GATE_ALLOW_PARTIAL', 'GATE_SKIP', 'SKIP_TESTS']) {
  const r = run({ [v]: '1' });
  const out = String(r.stdout || '') + String(r.stderr || '');
  ok(r.status === 1 && /DEPLOY_REFUSED_ENV_BYPASS/.test(out), 'GATE-PASSED: ' + v + '=1 بيترفض (خروج ١ + DEPLOY_REFUSED_ENV_BYPASS)', { status: r.status, out: out.slice(0, 160) });
}

// ٢) من غير أي متغيّر تجاوز: مفيش رفض بسبب البيئة
const clean = run({});
const cleanOut = String(clean.stdout || '') + String(clean.stderr || '');
ok(!/DEPLOY_REFUSED_ENV_BYPASS/.test(cleanOut), 'GATE-PASSED: من غير متغيّر تجاوز مفيش رفض بسبب البيئة', cleanOut.slice(0, 160));

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
process.exit(fail ? 1 : 0);
