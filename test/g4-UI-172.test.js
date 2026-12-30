'use strict';
// test/g4-UI-172.test.js — التطبيق بينادي GET portal/referral والمسار ده لازم يرد
//   (الأصل portal/client-room/referral). الفحص بينادي راوت clientroom الحقيقي.
const path = require('node:path');
const { ROOT, ok, done, tempDb } = require('./_g4');
tempDb('ui172');
const rp = require.resolve(path.join(ROOT, 'referral'));
let called = null;
require.cache[rp] = { id: rp, filename: rp, loaded: true, exports: { myView: (id, base) => { called = { id, base }; return { code: 'REF-1', link: base + '/r/REF-1' }; } } };
const CR = require(path.join(ROOT, 'clientroom'));
(async () => {
  let out = null;
  const ctx = (method, url) => ({
    req: { url, headers: { host: 'test.diziel.app' } }, res: {}, p: ['portal', 'referral'], method,
    u: { id: 5, role: 'portal', party: 'CL-1' }, send: (res, code, body) => { out = { code, body }; }, readBody: async () => ({}),
    forbid: (m) => { throw Object.assign(new Error(m), { status: 403 }); }, nf: (m) => { throw Object.assign(new Error(m), { status: 404 }); }, bad: (m) => { throw Object.assign(new Error(m), { status: 400 }); },
  });
  const handled = await CR.route(ctx('GET', '/api/portal/referral'));
  ok(handled === true && out && out.code === 200, 'UI-172 · GET portal/referral بيرد 200 (alias)', out && out.code);
  ok(called && called.id === 5, 'UI-172 · الرد من referral.myView بحساب الجلسة', called);
  ok(called && called.base === 'https://test.diziel.app', 'UI-172 · اللينك مبني على الهوست الصح', called && called.base);
  ok(out && out.body && out.body.code === 'REF-1', 'UI-172 · الرد فيه كود الإحالة');
  out = null; let e403 = null;
  try { await CR.route(ctx('POST', '/api/portal/referral')); } catch (e) { e403 = e; }
  ok(!!e403 && e403.status === 403, 'UI-172 · كتابة على مسار الإحالة مرفوضة', e403 && e403.status);
  done('UI-172');
})();
