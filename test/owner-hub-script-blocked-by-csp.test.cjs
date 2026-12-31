'use strict';
// OWNER-HUB-CSP-BLOCKS-SCRIPT — شاشة الملاك (/owner-hub) سكربتها inline، وسياسة CSP بتمنع inline
//   من غير nonce/hash ⇒ المتصفح بيرمي السكربت كله، والصفحة بتفضل «بيحمّل…» للأبد.
//   الفحص: متصفح حقيقي + سيرفر حقيقي ⇒ السكربت لازم يكون اشتغل والبيانات تتحمّل.
const H = require('./_browserharness.js');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
(async () => {
  const s = await H.start('hubcsp');
  const { browser, page } = await H.open(s, '/owner-hub', { settle: 3000 });
  const calls = [];
  page.on('request', r => { const u = r.url(); if (u.indexOf('/api/') >= 0) calls.push(u.replace(s.base, '')); });

  const g = await page.evaluate(() => ({ api: typeof window.api, load: typeof window.loadReq }));
  ok('سكربت الشاشة اشتغل (window.api موجود)', g.api === 'function', 'api=' + g.api);
  ok('دالة تحميل الطلبات موجودة', g.load === 'function', 'loadReq=' + g.load);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await H.sleep(2500);
  ok('الصفحة بتطلب بيانات فعلًا', calls.length > 0, calls.slice(0, 3).join(' | ') || 'مفيش أي طلب');

  const txt = await page.evaluate(() => (document.body.innerText || '').replace(/\s+/g, ' '));
  ok('مفيش «بيحمّل…» عالقة في الجدول', !/بيحمّل…/.test(txt), txt.slice(0, 60));
  await H.shot(page, '/downloads/owner-hub-csp.png');
  await browser.close(); await s.close();
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
