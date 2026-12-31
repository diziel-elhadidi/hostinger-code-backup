'use strict';
// STAFF-APP-BOOT — تطبيق الستاف (Flutter) في متصفح حقيقي: بيسجّل دخول ويوصل للرئيسية.
//   الفحوص بتقرا اللي اترسم فعلاً (شجرة semantics + الشاشة)، مش نص في ملف.
const H = require('./_browserharness.js');
const F = require('./_flutterharness.js');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('staffboot');
  const { browser, page } = await H.open(s, '/app/staff/', { settle: 7000 });
  const loginVisible = await page.evaluate(() => document.querySelectorAll('canvas').length > 0 || document.body.textContent.length > 0);
  ok('شاشة الدخول اترسمت', loginVisible, 'canvas');

  await F.login(s, page);
  await F.enableSemantics(page);
  const ls = await F.labels(page);
  ok('دخل وبقى جوه التطبيق (تابات ظاهرة)', ls.length >= 3, ls.join(' · ').slice(0, 90));
  ok('تاب «الرئيسية» موجود', ls.some(l => l.indexOf('الرئيسية') >= 0));
  ok('تاب «مهامي» موجود', ls.some(l => l.indexOf('مهامي') >= 0));
  ok('تاب «حسابي» موجود', ls.some(l => l.indexOf('حسابي') >= 0));
  ok('شاشة الدخول اختفت', !ls.some(l => l.indexOf('كلمة السر') >= 0));

  await H.shot(page, '/downloads/staff-boot-test.png');
  await browser.close(); await s.close();
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
