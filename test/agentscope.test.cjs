'use strict';
// test/agentscope.test.cjs — قصر /api/agents على الأدمن والتنفيذي (العمود X في بند ٤٩٥).
const path = require('node:path'); const fs = require('node:fs');
// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش)، وإلا نعمل مجلد جوّه الشجرة.
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.AGS_DIR || path.join(__dirname, '..', '.testdata-agscope');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const AG = require('../agent');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
async function call(p, u, method) {
  let out = null;
  const ctx = { req: {}, res: {}, url: { searchParams: { get: () => null } }, p: p, method: method || 'GET', u: u,
    send: (res, code, b) => { out = { code: code, body: b }; }, readBody: async () => ({}),
    bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } };
  try { await AG.route(ctx); } catch (e) { return { code: e.status || 500, error: e.message }; }
  return out || { code: 404, error: 'no match' };
}
(async () => {
  const R = (role) => ({ id: 1, username: role + '1', role: role, name: role });
  const adm = await call(['agents'], R('admin'));
  ok(adm.code === 200, 'الأدمن بيفتح /api/agents', JSON.stringify(adm).slice(0, 120));
  const exe = await call(['agents'], R('executive'));
  ok(exe.code === 200, 'التنفيذي بيفتح /api/agents');
  for (const role of ['sales', 'accountant', 'operations', 'data', 'agent', 'portal']) {
    const r = await call(['agents'], R(role));
    ok(r.code === 403, 'دور ' + role + ' مرفوض (403)', JSON.stringify(r).slice(0, 120));
  }
  const s = await call(['agents', 'settings'], R('sales'));
  ok(s.code === 403, 'إعدادات الوكلاء مرفوضة للسيلز');
  const s2 = await call(['agents', 'settings'], R('admin'));
  ok(s2.code === 200, 'إعدادات الوكلاء متاحة للأدمن');
  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
