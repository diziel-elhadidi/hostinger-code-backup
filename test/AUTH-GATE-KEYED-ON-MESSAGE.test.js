'use strict';
// ============================================================================
// AUTH-GATE-KEYED-ON-MESSAGE (١ يناير ٢٠٢٧)
// العيب اللي اتكرر مرتين: بوابة الجلسة كانت بتقارن **نص الرسالة**:
//     e.message === 'سجّل الدخول'      (٩ مواضع في public/app.js)
//   والسيرفر بيحط error_en على كل رسالة (server.js:220 من errtext)، وerrMsgOf بيرجّعه
//   في الواجهة الإنجليزية: 'سجّل الدخول' → "Please sign in" ⇒ المقارنة بتكذب.
//   وأسوأ: السيرفر كان بيستخدم ٣ صيغ — 'سجّل الدخول' · 'سجّل الدخول الأول.' · 'سجّل الدخول الأول'
//   — فاتنين منهم ماكانوش بيطابقوا حتى بالعربي. و١٩ بوابة كانت forbid() = 403 مش 401،
//   ففرع الـ401 في العميل (app.js:162) ماكانش بيشتغل أصلًا.
// الحكم الجديد: 401 + code:'AUTH_REQUIRED' (كود ثابت مهما كانت اللغة) — والواجهة بتحكم بالكود.
// التيست ده بيقيس البوابة على ٤ حالات: عربي/إنجليزي × 401/403.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const G = require('../public/authgate');

let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- ١) البوابة نفسها: ٤ حالات ----------
const AR = 'سجّل الدخول', EN = 'Please sign in';
const CASES = [
  { name: 'عربي + 401', e: { message: AR, status: 401, code: 'AUTH_REQUIRED' } },
  { name: 'إنجليزي + 401', e: { message: EN, status: 401, code: 'AUTH_REQUIRED' } },
  { name: 'عربي + 403 (كود ثابت)', e: { message: AR, status: 403, code: 'AUTH_REQUIRED' } },
  { name: 'إنجليزي + 403 (كود ثابت)', e: { message: EN, status: 403, code: 'AUTH_REQUIRED' } },
];
for (const c of CASES) ok(G.authGate(c.e) === true, 'البوابة بتفتح: ' + c.name);
ok(G.authGate({ message: AR, status: 401 }) === true, '401 من غير كود = بوابة (الحالة وحدها كافية)');
ok(G.authGate({ message: 'Please sign in', status: 400 }) === false, 'إيرور عادي (400) مش بوابة — مفيش إيجابية كاذبة');
ok(G.authGate({ message: AR, status: 400 }) === false, 'إيرور 400 عربي مش بوابة');
ok(G.authGate(null) === false && G.authGate({}) === false, 'مفيش إيرور = مفيش بوابة');
const ae = G.authError('سجّل الدخول');
ok(ae.status === 401 && ae.code === 'AUTH_REQUIRED' && G.authGate(ae) === true, 'authError بترمي إيرور بيعدي البوابة');
// إثبات إن العيب القديم كان حقيقي: نص الرسالة الإنجليزية مش بيساوي العربي
ok(EN !== AR, 'نص الرسالة بيتغيّر باللغة ⇒ المقارنة على النص كانت بتكذب');

// ---------- ٢) عقد السيرفر: 401 + AUTH_REQUIRED على مسارات كانت 403 ----------
const H = require('./_evharness').boot('authgate');
const ENDPOINTS = ['/api/sample-status', '/api/roster', '/api/settings/pay-sched'];

(async () => {
  for (const p of ENDPOINTS) {
    const r = await H.call('GET', p);   // بلا كوكي = مش مسجّل
    ok(r.status === 401, p + ': الحالة 401 مش 403', r.status);
    ok(!!(r.json && r.json.code === 'AUTH_REQUIRED'), p + ': code = AUTH_REQUIRED', r.json && r.json.code);
    ok(!!(r.json && r.json.error), p + ': الرسالة العربية موجودة', r.json && r.json.error);
  }
  // الكود ثابت مهما كانت لغة العرض — الرسالة هي اللي بتتغيّر
  const a = await H.call('GET', '/api/sample-status');
  const b = await H.call('GET', '/api/sample-status', { headers: { 'accept-language': 'en-US,en;q=0.9' } });
  ok(a.json.code === b.json.code && a.json.code === 'AUTH_REQUIRED', 'الكود واحد في اللغتين', { ar: a.json.code, en: b.json.code });
  const E = require('../errtext');
  ok(E.en(AR) === EN, 'errtext بيرجّم نفس الرسالة — ده سبب العيب الأصلي', E.en(AR));

  // ---------- ٣) الكود نفسه: مفيش مقارنة على النص ولا forbid للجلسة ----------
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  ok(!/e\.message\s*[!=]==\s*'سجّل الدخول'/.test(app), 'public/app.js: مفيش مقارنة على نص رسالة الجلسة');
  const gates = (app.match(/authGate\(/g) || []).length;
  ok(gates >= 8, 'public/app.js: البوابة مستخدمة في كل المواضع (' + gates + ')', gates);
  ok(/<script src="\/authgate\.js/.test(fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8')), 'index.html بيحمّل authgate.js');
  ok(/typeof dzAuth !== 'undefined'/.test(app), 'app.js: fallback لو الملف المشترك مش محمّل (نشر مختلط مايوقعش الشاشة)');
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  ok(!/forbid\('سجّل الدخول/.test(srv), 'server.js: مفيش forbid للجلسة (كلها 401)');
  const central = /if \(!u\) \{ const _e = new HttpErr\(401, 'سجّل الدخول'\); _e\.extra = [^\n]*code: 'AUTH_REQUIRED'/;
  ok(central.test(srv), 'server.js: البوابة المركزية (app.js:2635) بتحمل AUTH_REQUIRED');
  const bad401 = (srv.match(/HttpErr\(401,\s*'سجّل الدخول[^']*'\s*\)/g) || []).length;
  ok(bad401 <= 1, 'server.js: مفيش 401 جلسة من غير كود (غير البوابة المركزية اللي بتضيفه بعدها)', bad401);

  // ---------- ٤) الموافقة: «موافق»/«موافق عليه» = «معتمد» ----------
  const SK = require('../statuskeys');
  for (const v of ['معتمد', 'موافق', 'موافق عليه', 'تمت الموافقة', 'موافقة']) ok(SK.isApproved(v), 'قارئ الموافقة بيعرف: ' + v);
  for (const v of ['بانتظار الموافقة', 'مرفوض', '', null]) ok(!SK.isApproved(v), 'مش موافقة: ' + JSON.stringify(v));
  const readers = ['agentroom.js', 'datagaps.js', 'external.js', 'entrypermits.js', 'track.js', 'guide.js', 'partnerdesk.js'];
  for (const f of readers) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    ok(!/approval\s*(===|!==)\s*'معتمد'/.test(src), f + ': المقارنة على نص الموافقة اتشالت');
    ok(/require\('\.\/statuskeys'\)/.test(src), f + ': بيستخدم statuskeys');
  }
  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; });
