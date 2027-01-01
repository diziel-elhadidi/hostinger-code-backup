'use strict';
// test/test-hangs-after-pass.test.js — TEST-HANGS-AFTER-PASS (C-TEST-HANGS-AFTER-PASS)
// العيب: أي تيست بيحمّل server.js (مباشرة أو من موديول) كان بيخلص فحوصه وبعدها بيعلّق لحد المهلة
// (rc=124 = CRASH)، فتيست سليم بيتحسب فشل. السبب: startBackground بيشغّل تايمرات مش unref —
// tenders.js:317 وsla.js:203 (أول تِك) وautomation.js:201 (`.unref` من غير أقواس).
// التيست: عملية ابن بتحمّل السيرفر ومابتقفلش بنفسها — لازم تخرج لوحدها في أقل من ٢٠ ثانية.
//   node test/test-hangs-after-pass.test.js [جذر]
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  ✓ ' + l); } else { fail++; console.log('  ✗ ' + l + (x ? ' :: ' + x : '')); } };

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-hangs-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
const child = `
  const path = require('node:path'); const ROOT = ${JSON.stringify(ROOT)};
  const stub = (m, ex) => { try { const p = require.resolve(path.join(ROOT, m)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) { } };
  stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  const Module = require('node:module'); const _o = Module._load;
  Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
  require(path.join(ROOT, 'server'));
  console.log('LOADED_SERVER');
`;
const t0 = Date.now();
const r = spawnSync(process.execPath, ['-e', child], { cwd: ROOT, timeout: 20000, encoding: 'utf8', env: Object.assign({}, process.env, { DATA_DIR: DIR, NODE_ENV: 'test', BOOTFP_STORE: path.join(DIR, 'bootfp.json'), DZ_DRILL_QUIET: '1' }) });
const secs = Math.round((Date.now() - t0) / 100) / 10;
ok(/LOADED_SERVER/.test(r.stdout || ''), 'السيرفر اتحمّل في العملية الابن', String(r.stderr || '').slice(-300));
ok(!r.error && r.status === 0, 'العملية خرجت لوحدها بكود ٠ من غير process.exit (' + secs + ' ث)', r.error ? r.error.code + ' بعد ' + secs + ' ث' : 'status=' + r.status);
ok(secs < 20, 'من غير ما توصل للمهلة (٢٠ ث)', secs + ' ث');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
