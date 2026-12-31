'use strict';
// P10 · الموقع العام — حاسبة السعر (/calculator): UI-021 و UI-022
//   UI-021: الحاسبة بتعرض رقم واحد بعنوان غامض.
//   UI-022: لما الحاسبة مقفولة (pricing.enabled=false) الصفحة لازم تقول مقفولة، مش تعرض صفر أو تفضل شغالة.
// القياس: صفحة حقيقية في متصفح حقيقي + تغيير الإعداد الحقيقي.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10calc');
  const { browser, page } = await H.open(s, '/calculator', { settle: 3500 });
  const txt = async () => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ');
  let t = await txt();
  ok(page.httpStatus === 200, 'صفحة /calculator بترد 200', 'status=' + page.httpStatus);
  ok(t.length > 40, 'الصفحة فيها نص ظاهر', 'len=' + t.length);
  console.log('  (نص الصفحة: ' + t.slice(0, 200) + ')');

  // الحالة المقفولة
  const cur = (s.D.getSettings() || {}).pricing || {};
  s.D.setSetting('pricing', Object.assign({}, cur, { enabled: false, public_on: false }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await H.sleep(3000);
  const t2 = await txt();
  console.log('  (نص الصفحة وهي مقفولة: ' + t2.slice(0, 200) + ')');
  // UI-021: الرقم المعروض لازم يكون معنون وواضح (سعر استرشادي + تفصيل الشرائح)
  ok(/سعر استرشادي|استرشادي/.test(t), 'UI-021: الرقم معنون «سعر استرشادي» مش رقم سايب', (t.match(/سعر استرشادي[^.]{0,60}/) || ['—'])[0]);
  ok(/الشريحة|السعر\/طن|تفصيل الشرائح/.test(t), 'UI-021: فيه تفصيل شرائح تحت الرقم', (t.match(/الشريحة[^ ]{0,20}/) || ['—'])[0]);
  const saysClosed = /مقفول|مغلقة|غير متاح|مش متاح|قريب/.test(t2);
  ok(saysClosed, 'لما الحاسبة مقفولة الصفحة بتقول مقفولة', String(saysClosed));
  const stillWorks = /احسب|السعر|جنيه/.test(t2) && !saysClosed;
  ok(!stillWorks, 'وهي مقفولة مش بتفضل تعرض حاسبة شغالة', String(stillWorks));

  await H.shot(page, '/downloads/p10-calculator-closed.png');
  await browser.close(); await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-calculator — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
