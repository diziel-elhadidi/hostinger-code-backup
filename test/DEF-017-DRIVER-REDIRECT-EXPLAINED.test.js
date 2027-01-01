'use strict';
// ============================================================================
// test/DEF-017-DRIVER-REDIRECT-EXPLAINED.test.js — ١ يناير ٢٠٢٧
// العيب (DEF-017 · UI-WEB-DRIVER-002): /driver/ بتحوّل على صفحة التحميل **بصمت** — مفيش أي كلام
//   عربي يقول للسواق إنه بيشتغل من التطبيق، فهو بيوصل على صفحة فيها تلات تطبيقات ومش عارف هو مين فيهم.
// الإصلاح: التحويل نفسه زي ما هو (قرار ٢٩ ديسمبر: /driver/ ⇒ /download، ومتثبت بتيستات متكومتة)،
//   واتضافت رسالة عربي أعلى صفحة التحميل تشرح إن السواق بيشتغل من تطبيق التشغيل ومفيش بوابة ويب للسواق.
//   node test/DEF-017-DRIVER-REDIRECT-EXPLAINED.test.js
// ============================================================================
const H = require('./_evharness').boot('def017');
let pass = 0, fail = 0;
const loc = (r) => String(((r && r.headers) || {}).Location || ((r && r.headers) || {}).location || '');
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

(async () => {
  // ١) التحويل لسه زي ما هو — قرار ٢٩ ديسمبر متكسرش
  const r = await H.call('GET', '/driver/');
  ok(r.status === 301, '١) /driver/ لسه بتحوّل (٣٠١)', { s: r.status });
  ok(loc(r) === '/download', '١) الوجهة لسه /download', loc(r));
  const r2 = await H.call('GET', '/driver/#/home');
  ok(r2.status === 301 && loc(r2) === '/download', '١) /driver/#/home (لينك الإشعارات) بيوصل لنفس المكان', { s: r2.status, l: loc(r2) });

  // ٢) صفحة التحميل فيها الرسالة العربي
  const dl = await H.call('GET', '/download');
  ok(dl.status === 200, '٢) صفحة التحميل بتفتح', { s: dl.status });
  const html = String(dl.body || '');
  ok(/بوابة السواق/.test(html), '٢) الرسالة العربي موجودة: بيقول للسواق إنه بيشتغل من التطبيق', html.slice(0, 120));
  ok(/مفيش بوابة ويب للسواق/.test(html), '٢) الرسالة بتقول صريح إن مفيش بوابة ويب للسواق');
  ok(/تطبيق التشغيل \(السواق والشريك\)/.test(html), '٢) الرسالة بتسمّي التطبيق اللي السواق محتاجه بالاسم اللي على الصفحة');
  ok(/class="drivernote"/.test(html), '٢) الرسالة في بلوك ظاهر مش كومنت ولا نص مخفي');
  ok((html.match(/class="card"/g) || []).length === 3, '٢) التلات تطبيقات لسه معروضة (مفيش شاشة اتشالت)', { n: (html.match(/class="card"/g) || []).length });

  // ٣) النسخة الإنجليزية كمان
  const en = await H.call('GET', '/download?lang=en', { headers: { 'accept-language': 'en-US,en;q=0.9' } });
  ok(en.status === 200 && /driver portal/i.test(String(en.body || '')), '٣) النسخة الإنجليزية فيها نفس التوضيح', { s: en.status });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
