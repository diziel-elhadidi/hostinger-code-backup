'use strict';
// P04 · API-NO-TIMEOUT — النداءات الخام (fetch مباشر مش عدّي على api()) كانت بلا مهلة:
// طلب معلّق = شاشة معلّقة للأبد بلا رسالة.
// القياس هنا على المتصفح الحقيقي: بنفتح التطبيق، بنتأكد إن الحارس اتركّب، وبنضرب fetch على
// سيرفر بيرد على الاتصال ومايردّش أبدًا — لازم يترفض بمهلة، ونداء عادي لازم يفضل شغال.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04rawfetch');
  const { page } = await H.open(s, '/');
  // تعليق الطلب على نفس الأصل: أي طلب فيه __hang مابيتجاوبش خالص (محاكاة سيرفر معلّق)
  await page.setRequestInterception(true);
  page.on('request', (req) => { if (req.url().includes('__hang')) return; req.continue().catch(() => {}); });
  const guarded = await page.evaluate(() => window.__dzFetchGuarded === true);
  ok(guarded, 'حارس المهلة اتركّب على window.fetch');

  const res = await page.evaluate(async (port) => {
    window.__dzRawFetchTimeout = 400;   // مهلة قصيرة للقياس بس
    const t0 = Date.now();
    let how = 'ok';
    try { await window.fetch('/api/__hang'); }
    catch (e) { how = (e && e.name) || 'error'; }
    const ms = Date.now() - t0;
    // نداء عادي على نفس الحارس: لازم ينجح
    let normal = 0;
    try { const r = await window.fetch('/api/meta', { headers: { 'X-Requested-With': 'app' } }); normal = r.status; } catch (e) { normal = -1; }
    return { how: how, ms: ms, normal: normal };
  });
  console.log('  (' + JSON.stringify(res) + ')');
  ok(res.how === 'AbortError', 'النداء المعلّق بيتقطع بمهلة (AbortError) مش يستنى للأبد', res.how);
  ok(res.ms < 5000, 'القطع بيحصل في وقت المهلة مش بعدها بكتير', 'ms=' + res.ms);
  ok(res.normal === 200, 'النداءات العادية على نفس الحارس شغالة', 'status=' + res.normal);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-rawfetch — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
