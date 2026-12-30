'use strict';
// test/docscore-approve-req.test.js — اعتماد/رفض المستندات كان بيرجع ٤٠٠ «البيانات مش مقروءة» دايمًا
// لأن route() كانت بتفكّ ctx من غير req وبعدين بتنادي readBody(req). الاختبار بيمشي على الوحدة:
// بينادي DS.route بسياق فيه req، ويتأكد إن الرد مابقاش ناتج عن الخطأ ده.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.DSR_DIR || path.join(require('node:os').homedir(), '.dz-test-docscore-req');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const DS = require('../docscore');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x  ' + l + (x ? ' — ' + x : '')); } };
const call = async (pp, method, body) => {
  let out = null, code = 200;
  const ctx = { req: { url: '/api/' + pp.join('/'), headers: {} }, res: {}, p: pp, method,
    u: { username: 't-admin', role: 'admin', name: 'اختبار' },
    send: (r, c, b) => { out = b; code = c; }, readBody: async () => (body || {}),
    bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
  try { await DS.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message, name: e.constructor.name }; }
  return { code, out };
};
(async () => {
  for (const act of ['approve', 'reject']) {
    const r = await call(['docscore', act], 'POST', {});
    const msg = String((r.out && r.out.error) || '');
    ok(!/البيانات مش مقروءة/.test(msg), 'docscore/' + act + ' مابقاش «البيانات مش مقروءة»', 'code=' + r.code + ' msg=' + msg);
    ok(!(r.out && r.out.name === 'ReferenceError'), 'docscore/' + act + ' مفيش ReferenceError', 'code=' + r.code + ' msg=' + msg);
  }
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
