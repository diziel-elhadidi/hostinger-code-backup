'use strict';
// STAFF-LOGIN-SUBMIT-NOT-CLICKABLE — اتهام إن زرار «دخول» في شاشة دخول الموظف مش قابل للضغط.
//   الفحص سلوكي على التطبيق الحقيقي في Chrome:
//   ١) الضغط بخانات فاضية ⇒ الشاشة بتتفاعل (مفيش دخول، والزرار شغال)
//   ٢) الضغط بعد ملء الخانات ⇒ POST /api/login حقيقي على الشبكة
//   ٣) بعد النداء بنوصل جوه التطبيق (تابات ظاهرة)
const H = require('./_browserharness.js');
const F = require('./_flutterharness.js');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('stafflogin');

  // ---------- مرحلة أ: خانات فاضية على صفحة جديدة ----------
  {
    const { browser, page } = await H.open(s, '/app/staff/', { settle: 8000 });
    const calls = [];
    page.on('request', r => { const u = r.url(); if (u.indexOf('/api/login') >= 0) calls.push(r.method() + ' ' + u.replace(s.base, '')); });
    await page.mouse.click(F.SEL.login.x, F.SEL.login.y);
    await H.sleep(2500);
    ok('ضغطة على «دخول» بخانات فاضية ما بتبعتش نداء دخول', calls.length === 0, 'calls=' + calls.length);
    await F.enableSemantics(page);
    const ls = await F.labels(page);
    ok('ما دخلناش التطبيق بخانات فاضية', !ls.some(l => l.indexOf('مهامي') >= 0), ls.join('·').slice(0, 60));
    await H.shot(page, '/downloads/staff-login-empty.png');
    await browser.close();
  }

  // ---------- مرحلة ب: ملء وضغط على صفحة جديدة ----------
  {
    const { browser, page } = await H.open(s, '/app/staff/', { settle: 8000 });
    const calls = [];
    page.on('request', r => { const u = r.url(); if (u.indexOf('/api/login') >= 0) calls.push(r.method() + ' ' + u.replace(s.base, '')); });
    await page.mouse.click(F.SEL.user.x, F.SEL.user.y); await H.sleep(300);
    await page.keyboard.type('melhadidi', { delay: 25 });
    await page.mouse.click(F.SEL.pass.x, F.SEL.pass.y); await H.sleep(300);
    await page.keyboard.type(s.password, { delay: 25 });
    await page.mouse.click(F.SEL.login.x, F.SEL.login.y);
    await H.sleep(6000);
    ok('الضغط على «دخول» بعت POST /api/login فعلاً', calls.some(c => /^POST \/api\/login/.test(c)), calls.join(' | ') || 'مفيش نداء');
    await page.mouse.click(F.SEL.locOk.x, F.SEL.locOk.y); await H.sleep(4000);
    await F.enableSemantics(page);
    const ls = await F.labels(page);
    ok('وصلنا جوه التطبيق (تابات)', ls.length >= 3, ls.join(' · ').slice(0, 80));
    await H.shot(page, '/downloads/staff-login-submit.png');
    await browser.close();
  }

  await s.close();
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
