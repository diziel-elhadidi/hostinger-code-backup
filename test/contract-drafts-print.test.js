'use strict';
// 2026-12-19 (أمر main): بيانات التيست في دريل بالقاعدة (dz-test-* + .drill) — قبل كده كان
// DATA_DIR بيقع على <repo>/data ويتقبل باستثناء الـCI الواسع اللي اتشال.
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('contractdr-');
// قرار محمد عبر main (2026-12-18): AGR-C-v4 و AGR-S-v3 مسودات — مسار الطباعة بتاعهم 403.
const C = require('../contractdocs');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };

const call = async (code) => {
  try {
    await C.route({ req: {}, res: {}, p: ['contract-docs', code, 'print'], method: 'GET', u: { username: 'test', role: 'admin' }, send: () => {}, readBody: async () => ({}), bad: () => {}, forbid: () => {}, nf: () => {} });
    return { ok: true };
  } catch (e) { return { ok: false, status: e.status || e.statusCode, msg: e.message }; }
};

(async () => {
  const a = await call('AGR-C-v4');
  ok('AGR-C-v4 print blocked with 403', a.ok === false && a.status === 403, JSON.stringify(a));
  ok('AGR-C-v4 message says draft', /مسودة/.test(a.msg || ''), a.msg);
  const b = await call('AGR-S-v3');
  ok('AGR-S-v3 print blocked with 403', b.ok === false && b.status === 403, JSON.stringify(b));
  const c = await call('AGR-C-v3.1');
  ok('other codes are not blocked by this rule', !(c.status === 403 && /مسودة — الطباعة مقفولة/.test(c.msg || '')), JSON.stringify(c));

  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'contractdocs.js'), 'utf8');
  ok('block list has exactly the two drafts', /PRINT_BLOCKED = \['AGR-C-V4', 'AGR-S-V3'\]/.test(src));
  ok('blocked attempt is audited', /contract_print_blocked/.test(src));

  console.log('\ncontractdocs drafts: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})();
