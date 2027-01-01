'use strict';
// test/DEF-114-api-guard-blind.test.js — بند API-GUARD-BLIND
// العيب الأصلي: حارس الـAPI في monitor/probe.js كان بيعتبر 200 و401 و403 كلهم «سليم»،
// يعني /api/meta يرد 200 ببيانات مستخدم من غير جلسة كان بيتسجل سليم — تسريب يعدّي من غير تنبيه.
// القاعدة اللي التيست بيثبتها (مصدر واحد: monitor/probe.js):
//   401/403 = المسار محمي وبيدافع عن نفسه ⇒ سليم
//   200 برد خطأ أو فاضي ⇒ سليم · 200 ببيانات من غير جلسة ⇒ **فشل** (تسريب)
// التشغيل: node test/DEF-114-api-guard-blind.test.js
const path = require('node:path');
const P = require(path.join(__dirname, '..', 'monitor', 'probe.js'));
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const fakeD = { DATA_DIR: '/tmp/dz-def114-test', db: { prepare() { throw new Error('no db in test'); } } };
const byId = (r, id) => (r.checks || []).find((c) => c.id === id) || {};
function mkFetch(meta) {
  return async (url) => {
    const u = String(url);
    if (u.indexOf('/api/health') >= 0) return { status: 200, headers: { get: () => 'application/json' }, text: async () => '{"ok":true,"status":"ok"}' };
    if (u.indexOf('/api/meta') >= 0) return { status: meta.status, headers: { get: () => 'application/json' }, text: async () => meta.body };
    return { status: 200, headers: { get: () => 'text/html' }, text: async () => 'x'.repeat(900) };
  };
}
const runMeta = (meta) => P.run({ D: fakeD, baseUrl: 'https://example.test', fetch: mkFetch(meta) });

(async () => {
  // ١) العيب الأصلي: 200 ببيانات مستخدم من غير جلسة
  const leak = await runMeta({ status: 200, body: JSON.stringify({ users: [{ username: 'admin', role: 'admin' }], company: 'ديزل' }) });
  const g1 = byId(leak, 'http_api_guard');
  ok('DEF-114: 200 ببيانات مستخدم من غير جلسة = فشل (مش سليم)', g1.ok === false, { ok: g1.ok, detail: g1.detail });
  ok('DEF-114: التسريب داخل في قايمة الفشل بتاعة الفحص', (leak.failed || []).indexOf('http_api_guard') >= 0, leak.failed);
  ok('DEF-114: سبب الفشل بيقول تسريب', /تسريب/.test(String(g1.detail || '')), g1.detail);

  // ٢) المسار محمي فعلاً: 401 و403 سليمين
  for (const st of [401, 403]) {
    const g = byId(await runMeta({ status: st, body: '{"error":"unauthorized"}' }), 'http_api_guard');
    ok('DEF-114: رد ' + st + ' = سليم (المسار محمي)', g.ok === true, { ok: g.ok, status: g.status });
  }

  // ٣) 200 برد خطأ صريح = سليم (مش تسريب)
  const err200 = byId(await runMeta({ status: 200, body: JSON.stringify({ error: 'مطلوب تسجيل الدخول' }) }), 'http_api_guard');
  ok('DEF-114: 200 برد خطأ صريح = سليم', err200.ok === true, { ok: err200.ok, detail: err200.detail });

  // ٤) 200 فاضي = سليم
  const empty200 = byId(await runMeta({ status: 200, body: '{}' }), 'http_api_guard');
  ok('DEF-114: 200 من غير محتوى = سليم', empty200.ok === true, { ok: empty200.ok });

  // ٥) الحارس مش بيخلط التلاتة: نفس الرد 200 ببيانات ≠ 401
  const a = byId(await runMeta({ status: 200, body: '{"users":[{"username":"admin"}]}' }), 'http_api_guard');
  const b = byId(await runMeta({ status: 401, body: '' }), 'http_api_guard');
  ok('DEF-114: 200 ببيانات و401 مش نفس الحكم (العيب الأصلي)', a.ok !== b.ok, { leak: a.ok, guarded: b.ok });

  // ٦) الكود: الحكم مبني على وجود بيانات مش على 200 لوحده
  const fs = require('node:fs');
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'monitor', 'probe.js'), 'utf8');
  ok('DEF-114: الحارس بيقيس وجود البيانات في رد 200', /const guarded = r\.status === 401 \|\| r\.status === 403 \|\| \(r\.status === 200 && !_hasData\)/.test(SRC));
  ok('DEF-114: مفيش حكم قديم بيعدّي أي رد من غير 5xx', !/ok:\s*r\.status\s*<\s*500/.test(SRC));

  console.log('\nDEF-114: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
