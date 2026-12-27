'use strict';
// API-GUARD-BLIND: حارس probe.js بيعتبر 401/403 حماية سليمة، و200 ببيانات من غير جلسة = تسريب
const N = require('./_named')('API-GUARD-BLIND');
const H = require('./_evharness').boot('apiguard');
const P = require('../monitor/probe');
const mk = (metaResp) => async (u) => {
  const url = String(u);
  if (url.includes('/api/health')) return { status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ ok: true, status: 'ok' }) };
  if (url.includes('/api/meta')) return metaResp();
  return { status: 200, headers: { get: () => 'text/html' }, text: async () => '<html>' + 'x'.repeat(900) + '</html>' };
};
const pick = (checks, id) => (checks || []).find((c) => c.id === id) || {};
(async () => {
  N.ok(typeof P.run === 'function', 'probe.run متصدّرة', typeof P.run);
  // (١) المسار المحمي بيرد ٤٠١ ⇒ الحارس يعتبره سليم
  const a = await P.run({ base: 'http://127.0.0.1:9', fetch: mk(() => ({ status: 401, headers: { get: () => 'application/json' }, text: async () => '{"error":"سجّل الدخول"}' })), D: H.D, dir: H.DIR });
  const c1 = pick(a.checks, 'http_api_guard');
  console.log('META_401 ' + JSON.stringify({ id: c1.id, ok: c1.ok, status: c1.status }));
  N.ok(c1.ok === true, '٤٠١ على المسار المحمي = سليم', c1);
  // (٢) نفس المسار بيرد ٢٠٠ ببيانات مستخدم من غير جلسة ⇒ الحارس يعتبره تسريب
  const b = await P.run({ base: 'http://127.0.0.1:9', fetch: mk(() => ({ status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ user: { username: 'admin', role: 'admin' }, settings: {} }) })), D: H.D, dir: H.DIR });
  const c2 = pick(b.checks, 'http_api_guard');
  console.log('META_200 ' + JSON.stringify({ id: c2.id, ok: c2.ok, status: c2.status }));
  N.ok(c2.ok === false, '٢٠٠ ببيانات من غير جلسة = تسريب (مش سليم)', c2);
  N.done();
})();
