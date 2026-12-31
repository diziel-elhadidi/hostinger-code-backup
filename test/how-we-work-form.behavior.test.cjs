'use strict';
// HOW-WE-WORK-FORM — فورم التأهيل في /how-we-work كان **مكسور من الأصل**: نص متعدد السطور جوه '...'
//   في السطر `var t=[…]` ⇒ SyntaxError ⇒ السكربت كله ميت (ومعاه الـCSP كان بيقتله كمان).
//   الفحص سلوكي: الصفحة الحقيقية في متصفح حقيقي، والتحقق بتاع الفورم لازم يشتغل.
const H = require('./_browserharness.js');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };
(async () => {
  const s = await H.start('hww');
  const { browser, page } = await H.open(s, '/how-we-work', { settle: 2500 });
  const errs = []; page.on('pageerror', e => errs.push(String(e.message).slice(0, 90)));
  await page.reload({ waitUntil: 'domcontentloaded' }); await H.sleep(2000);
  ok('سكربت الصفحة بيتم تحميله بدون خطأ', errs.length === 0, errs[0] || 'نضيف');

  const hasForm = await page.evaluate(() => !!document.getElementById('qf'));
  ok('فورم التأهيل موجود', hasForm);

  if (hasForm) {
    await page.evaluate(() => { const b = document.querySelector('#qf button[type=submit]'); if (b) b.click(); });
    await H.sleep(800);
    const st = await page.evaluate(() => { const e = document.getElementById('qf-err'); return e ? { txt: (e.textContent || '').trim(), hidden: e.hidden } : null; });
    ok('الضغط على الإرسال بخانات فاضية بيطلع رسالة تحقق', !!(st && st.txt && !st.hidden), st ? JSON.stringify(st).slice(0, 60) : 'مفيش #qf-err');
  }
  await H.shot(page, '/downloads/how-we-work.png');
  await browser.close(); await s.close();
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
