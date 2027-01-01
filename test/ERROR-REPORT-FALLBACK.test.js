'use strict';
// ============================================================================
// test/ERROR-REPORT-FALLBACK.test.js — ١ يناير ٢٠٢٧
//   عيب CLIENT-ERROR-REPORT-401: POST /api/client-errors بيرجع ٤٠١ من غير جلسة، فكل خطأ في
//   شاشة الدخول والتسجيل كان بيضيع — مفيش سجل ومفيش تشخيص.
//   المسار العام الموجود فعلًا: POST /api/webauthn/client-error (server.js:2349، من غير جلسة).
//   الحارس بيشغّل dzLogFault الحقيقية من app.js: من غير جلسة ⇒ المسار العام، وبجلسة ⇒ العادي،
//   وبجلسة والرد ٤٠١ ⇒ بيرجع للمسار العام.
//   التشغيل: node test/ERROR-REPORT-FALLBACK.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i = SRC.indexOf('function dzLogFault(d) {');
let d = 0, j = i;
for (; j < SRC.length; j++) { const ch = SRC[j]; if (ch === '{') d++; else if (ch === '}') { d--; if (!d) { j++; break; } } }
const fnSrc = SRC.slice(i, j);
t('١) dzLogFault موجودة', i > 0 && fnSrc.length > 300, fnSrc.length);

async function run(meta, statuses) {
  const calls = [];
  let n = 0;
  const fetch = (url, opt) => { calls.push({ url: url, body: JSON.parse(opt.body || '{}') }); const st = statuses && statuses[n] != null ? statuses[n] : 200; n++; return Promise.resolve({ status: st, ok: st < 400 }); };
  const sb = {
    S: { meta: meta }, fetch: fetch,
    location: { hash: '#/signup' }, navigator: { userAgent: 'test-ua' },
    dzArea: () => 'public', Date: Date, Map: Map, String: String, JSON: JSON, console: console,
    __dzFaultSeen: new Map()   // مانع التكرار (٦٠ ثانية) — معرّف على مستوى الملف
  };
  vm.runInNewContext(fnSrc + '\ndzLogFault({ kind: "api", screen: "#/signup", action: "signup", status: 400, message: "حسابك موجود بالفعل" })', sb);
  await new Promise((r) => setTimeout(r, 20));
  return calls;
}

(async () => {
  // ٢) من غير جلسة ⇒ المسار العام مباشرة
  const anon = await run(null, [200]);
  t('٢) من غير جلسة: بيبعت للمسار العام', anon.length === 1 && anon[0].url === '/api/webauthn/client-error', anon.map((c) => c.url));
  t('٣) من غير جلسة: مبعتش للمسار المحمي', anon.every((c) => c.url !== '/api/client-errors'), anon.map((c) => c.url));
  t('٤) الرسالة وصلت', anon[0] && String(anon[0].body.message || '').indexOf('حسابك موجود') >= 0, anon[0] && anon[0].body);

  // ٥) بجلسة ⇒ المسار العادي
  const signed = await run({ user: { username: 'ahmed' } }, [200]);
  t('٥) بجلسة: بيبعت للمسار العادي', signed.length === 1 && signed[0].url === '/api/client-errors', signed.map((c) => c.url));

  // ٦) بجلسة والرد ٤٠١ ⇒ بيرجع للمسار العام (اللي كان بيضيع)
  const retry = await run({ user: { username: 'ahmed' } }, [401, 200]);
  t('٦) رد ٤٠١ ⇒ محاولة تانية على المسار العام', retry.length === 2 && retry[0].url === '/api/client-errors' && retry[1].url === '/api/webauthn/client-error', retry.map((c) => c.url));
  t('٧) المسار العام موجود فعلًا في السيرفر ومن غير جلسة', (() => {
    const SV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
    return /p\[0\] === 'webauthn' && method === 'POST' && \/\^\(\?:login-\|client-error\$\)\//.test(SV) && fs.readFileSync(path.join(__dirname, '..', 'webauthn.js'), 'utf8').indexOf("act === 'client-error'") > 0;
  })());

  console.log('\nERROR-REPORT-FALLBACK: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
