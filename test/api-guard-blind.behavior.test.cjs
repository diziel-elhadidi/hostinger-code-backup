'use strict';
// ============================================================================
// API-GUARD-BLIND — حارس الـAPI بيفرّق بين «محمي» و«تسريب»
//   العيب: الحارس كان بيعتبر أي 200 تسريب، فحماية المسار (401/403) مكانتش
//   بتتفرّق عن البيانات المكشوفة. الإصلاح: 401/403 سليم · 200 ببيانات = تسريب.
//   الإصلاح: 636d1f12 · الأب: 636d1f12^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('apiguard-');
const P = require('../monitor/probe');
let pass = 0, fail = 0;
const CODE = 'API-GUARD-BLIND';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
const resp = (status, body, ct) => ({ status: status, ok: status >= 200 && status < 300, headers: { get: () => ct || 'application/json' }, text: async () => body, json: async () => JSON.parse(body) });
const mkFetch = (meta) => async (url) => {
  const u = String(url);
  if (/\/api\/meta$/.test(u)) return resp(meta.status, meta.body);
  if (/\/api\/health$/.test(u)) return resp(200, JSON.stringify({ status: 'ok' }));
  return resp(200, '<html><body>' + 'x'.repeat(700) + '</body></html>', 'text/html');
};
const guard = async (meta) => {
  const r = await P.run({ baseUrl: 'https://stub.local', fetch: mkFetch(meta) });
  const list = (r && (r.checks || r)) || [];
  return (Array.isArray(list) ? list : []).find((c) => c && c.id === 'http_api_guard') || {};
};
(async () => {
  try {
    const a = await guard({ status: 401, body: '{"error":"unauthorized"}' });
    ok('401 = المسار محمي وسليم', a.ok === true, a);
    const b = await guard({ status: 200, body: '{"error":"unauthorized"}' });
    ok('200 برد خطأ (مفيش بيانات) = سليم', b.ok === true, b);
    const c = await guard({ status: 200, body: '{"users":[{"username":"x","role":"admin"}]}' });
    ok('200 ببيانات مستخدم من غير جلسة = تسريب', c.ok === false, c);
    ok('والتنبيه بيقول تسريب', /تسريب/.test(String(c.detail || '')), c.detail);
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
