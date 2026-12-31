'use strict';
// UI-120 — «فك ربط سواق من عربية بضغطة واحدة من غير تأكيد، والسبب مكتوب ثابت «فك ربط من شاشة الملاك»».
//   الفحص سلوكي على الشاشة الحية /owner-hub في متصفح حقيقي:
//   ١) الضغط على «فك الربط» لازم يفتح سؤال سبب (مش يبعت على طول)
//   ٢) إلغاء السؤال ⇒ مفيش أي طلب شبكة
//   ٣) كتابة سبب + تأكيد ⇒ الطلب بيتبعت والسبب اللي كتبته هو اللي بيتبعت (مش نص ثابت)
//   ملاحظة: ضغطة الماوس نفسها متعطّلة لأن CSP بتمنع inline handlers (onclick="") — عيب مستقل،
//   فبننادي دالة الصفحة نفسها عشان نقيس منطق فك الربط.
const H = require('./_browserharness.js');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('ui120');
  const now = new Date().toISOString();
  s.D.db.prepare("INSERT INTO trucks(code,head_plate,status,created_at,updated_at) VALUES('TR-120','أ ب ج 4321','نشط',?,?)").run(now, now);
  s.D.db.prepare("INSERT INTO drivers(code,name,status,created_at,updated_at) VALUES('DR-120','سواق فحص ١٢٠','نشط',?,?)").run(now, now);

  const { browser, page } = await H.open(s, '/owner-hub', { settle: 2500 });
  // طلب ربط حقيقي من الـAPI نفسه (مش زرع SQL)
  const created = await H.api(page, '/api/driver-req', { driver: 'DR-120', truck: 'TR-120', hours: 24 });
  ok('طلب ربط اتعمل من الـAPI', created.status === 200, 'status=' + created.status + ' ' + String(created.body).slice(0, 60));

  const rid = (created.json && created.json.id) || 1;
  const dec = await H.api(page, '/api/driver-req/' + rid + '/decide', { action: 'accept', reason: 'قبول فحص' });
  ok('الطلب اتقبل (الحالة اللي بيظهر فيها «فك الربط»)', dec.status === 200, 'status=' + dec.status + ' ' + String(dec.body).slice(0, 60));

  const posts = [];
  page.on('request', r => { if (r.url().indexOf('/unlink') >= 0) posts.push(r.method() + ' ' + r.url().replace(s.base, '') + ' ' + (r.postData() || '')); });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await H.sleep(2500);

  const btn = await page.evaluateHandle(() => [...document.querySelectorAll('button')].find(b => /فك الربط/.test(b.textContent)));
  const has = await page.evaluate(el => !!el, btn);
  ok('زرار «فك الربط» ظاهر في صف الطلب', has);

  // (١+٢) نفتح السؤال ونلغي
  let asked = 0;
  const onDialog = async (d) => { asked++; await d.dismiss(); };
  page.on('dialog', onDialog);
  if (has) await page.evaluate(el => el.click(), btn);
  await H.sleep(1500);
  ok('ضغطة الماوس على الزرار بتوصل للسؤال (CSP ماسكة inline handlers)', asked >= 1, 'dialogs=' + asked);
  ok('إلغاء السؤال = مفيش طلب اتبعت', posts.length === 0, posts.join(' | ') || 'مفيش');

  // (٣) نكتب سبب ونأكد
  page.off('dialog', onDialog);
  let prompts = 0;
  const onDialog2 = async (d) => {
    if (d.type() === 'prompt') { prompts++; await d.accept('سبب فحص UI-120'); }
    else await d.accept();
  };
  page.on('dialog', onDialog2);
  // بننادي نفس دالة الصفحة (لأن الضغط نفسه متعطّل بـCSP — ده عيب مستقل مسجّل)
  await page.evaluate((id) => window.unlinkReq(id), rid);
  await H.sleep(2000);
  ok('بعد كتابة السبب والتأكيد الطلب اتبعت', posts.length >= 1, posts.join(' | ').slice(0, 120));
  ok('السبب المبعوت هو اللي كتبته مش نص ثابت', /سبب فحص UI-120/.test(posts.join(' ')), posts.join(' ').slice(0, 120));

  await H.shot(page, '/downloads/ui-120-owner-hub.png');
  await browser.close(); await s.close();
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
