'use strict';
// مساعد تيست TRIP-01: نداء «التالي» واحد في عملية لوحده.
// السبب: القراءة على نفس الاتصال بعد الكتابة في نفس العملية بترجّع لقطة WAL قديمة،
// فإعادة استعمال المسودة المفتوحة مش قابلة للقياس في عملية واحدة. كل نداء هنا عملية مستقلة.
// الاستخدام: node test/_draft-step.js <partyCode> <username>   → يطبع JSON {code,status,reused}
const fs = require('node:fs'); const path = require('node:path');
const DIR = process.env.DATA_DIR;
if (!DIR) { console.log(JSON.stringify({ error: 'DATA_DIR missing' })); process.exit(2); }
process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot() { }, assert() { }, assertNotProdWrite() { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
const party = process.argv[2] || 'CD-T1';
const username = process.argv[3] || 't1_client';
const u = D.db.prepare('SELECT * FROM users WHERE username=?').get(username);
(async () => {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/portal/requests/draft', method: 'POST', headers: {}, socket: {} };
  try {
    const _run = () => PO.route({ req, res, url: new URL('http://x/api/portal/requests/draft'), p: ['portal', 'requests', 'draft'], method: 'POST', u,
      send, prepare: (e, input) => ({ out: Object.assign({}, input) }), readBody: async () => ({}), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    // التيست هو اللي بيلف النداء في withTest عشان يشوف صفوف التيست — كود المنتج بيستخدم noTest صريح
    await (typeof D.withTest === 'function' ? D.withTest(_run) : _run());
    console.log(JSON.stringify({ status: res.status, code: (res.payload || {}).code || null, draftStatus: (res.payload || {}).status || null, reused: (res.payload || {}).reused === true }));
  } catch (e) { console.log(JSON.stringify({ error: (e && e.message) || String(e), status: e && e.status })); }
  process.exit(0);
})();
