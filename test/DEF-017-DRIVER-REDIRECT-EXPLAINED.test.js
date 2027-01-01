'use strict';
// ============================================================================
// test/DEF-017-DRIVER-REDIRECT-EXPLAINED.test.js — ١ يناير ٢٠٢٧
// العيب (DEF-017 · UI-WEB-DRIVER-002): /driver/ بتحوّل على صفحة التحميل **بصمت** — مفيش أي كلام
//   عربي يقول للسواق إنه بيشتغل من التطبيق، فهو بيوصل على صفحة فيها تلات تطبيقات ومش عارف هو مين فيهم.
// اتحدّث ١ يناير ٢٠٢٧ (DRIVER-PORTAL-0101 — محمد: «اعمله بوابة»): التحويل على /download اتشال،
//   و/driver/ بقت بوابة ويب للسواق. الرسالة على صفحة التحميل اتحدّثت: بتوجّهه للبوابة بدل ما تقول
//   «مفيش بوابة ويب للسواق». التيست بيثبت الحالتين: البوابة ٢٠٠، والرسالة بتقول الحقيقة الجديدة.
//   node test/DEF-017-DRIVER-REDIRECT-EXPLAINED.test.js
// ============================================================================
const H = require('./_evharness').boot('def017');
let pass = 0, fail = 0;
const loc = (r) => String(((r && r.headers) || {}).Location || ((r && r.headers) || {}).location || '');
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

(async () => {
  // ١) /driver/ بقت بوابة، مفيش تحويل على صفحة التحميل
  const r = await H.call('GET', '/driver/');
  ok(r.status === 200, '١) /driver/ بيرد صفحة بوابة (٢٠٠)', { s: r.status });
  ok(!loc(r), '١) مفيش تحويل على /download', loc(r));
  ok(/app-manifest\/driver\.json/.test(String(r.body || '')), '١) الصفحة بتخدم بوابة السواق (مانيفست السواق)');
  const r2 = await H.call('GET', '/driver/#/home');
  ok(r2.status === 200, '١) /driver/#/home (لينك الإشعارات) بيفتح البوابة', { s: r2.status });

  // ٢) صفحة التحميل فيها الرسالة العربي
  const dl = await H.call('GET', '/download');
  ok(dl.status === 200, '٢) صفحة التحميل بتفتح', { s: dl.status });
  const html = String(dl.body || '');
  ok(/بوابة السواق/.test(html), '٢) الرسالة العربي موجودة على صفحة التحميل', html.slice(0, 120));
  ok(/\/driver\//.test(html) && !/مفيش بوابة ويب للسواق/.test(html), '٢) الرسالة بتوجّهه للبوابة /driver/ ومش بتقول إن مفيش بوابة ويب');
  ok(/تطبيق التشغيل \(السواق والشريك\)/.test(html), '٢) الرسالة بتسمّي التطبيق اللي السواق محتاجه بالاسم اللي على الصفحة');
  ok(/class="drivernote"/.test(html), '٢) الرسالة في بلوك ظاهر مش كومنت ولا نص مخفي');
  ok((html.match(/class="card"/g) || []).length === 3, '٢) التلات تطبيقات لسه معروضة (مفيش شاشة اتشالت)', { n: (html.match(/class="card"/g) || []).length });

  // ٣) النسخة الإنجليزية كمان
  const en = await H.call('GET', '/download?lang=en', { headers: { 'accept-language': 'en-US,en;q=0.9' } });
  ok(en.status === 200 && /driver portal/i.test(String(en.body || '')), '٣) النسخة الإنجليزية فيها نفس التوضيح', { s: en.status });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
