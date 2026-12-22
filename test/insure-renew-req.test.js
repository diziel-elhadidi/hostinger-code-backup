'use strict';
// test/insure-renew-req.test.js — تجديد التأمين و/sweep كانوا بيرجعوا ٥٠٠ «req is not defined»
// لأن route() كانت بتفكّ ctx من غير req. الاختبار بيمشي على الوحدة بنفس أسلوب docscore.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.INS_DIR || path.join(require('node:os').homedir(), '.dz-test-insure-req');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const IN = require('../insure');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x  ' + l + (x ? ' — ' + x : '')); } };
const call = async (pp, method, body) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/' + pp.join('/'), headers: {} }, res: {}, p: pp, method,
    u: { username: 't-admin', role: 'admin', name: 'اختبار' },
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => (body || {}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await IN.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message, name: e.constructor.name }; }
  return { code, out };
};
(async () => {
  for (const act of ['renew', 'sweep']) {
    const r = await call(['insure-renewals', act], 'POST', {});
    const msg = String((r.out && r.out.error) || '');
    ok(!/req is not defined/.test(msg), 'insure-renewals/' + act + ' مابقاش req is not defined', 'code=' + r.code + ' msg=' + msg);
    ok(r.code !== 500, 'insure-renewals/' + act + ' مفيش ٥٠٠', 'code=' + r.code + ' msg=' + msg);
  }
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
