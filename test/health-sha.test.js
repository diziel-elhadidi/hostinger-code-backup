const assert = require('node:assert');
const { execSync } = require('node:child_process');
const H = require('../health');
let n = 0; const ok = (m) => { n++; console.log('OK ' + m); };
// 2026-12-21: نسخة البوابة بتتنسخ من غير .git — البوابة بتبعت GATE_SHA، وبنسقط على git لو مش موجود
const real = String(process.env.GATE_SHA || '').trim().slice(0, 10) || execSync('git rev-parse HEAD', { cwd: __dirname + '/..' }).toString().trim().slice(0, 10);
assert.ok(H.BUILD_SHA, 'BUILD_SHA not computed');
assert.strictEqual(H.BUILD_SHA.slice(0, 10), real);
ok('BUILD_SHA = real git sha (' + real + ')');
let sent = null;
const ctx = { req: { method: 'GET' }, url: new URL('http://x/api/health'), send: (res, code, body) => { sent = { code, body }; }, staffOf: () => false, adminOf: () => false, D: { DATA_DIR: '/tmp' }, PUB: '/tmp' };
H.serve(ctx);
assert.ok(sent && sent.body, 'empty response');
assert.strictEqual(sent.body.sha, real);
ok('public response has sha = ' + real + ' status ' + sent.body.status);
console.log('OK health-sha - ' + n + ' checks');
