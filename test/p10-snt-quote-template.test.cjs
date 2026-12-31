'use strict';
// P10 · UI-209 — «قالب عرض سعر رسمي متاح لأي حد بالرابط، باسم SNT / Spider Network Transportation مش ديزل»
// القياس: طلب HTTP بدون أي جلسة على صفحة القالب، وبنقرا الهوية اللي بتظهر جوه الصفحة الحقيقية.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10snt');
  const r = await fetch(s.base + '/snt-quote.html');   // بدون كوكي: أي حد بالرابط
  const r2 = await fetch(s.base + '/snt-quote.html', { headers: { cookie: s.cookie } });   // بجلسة ستاف
  const h2 = await r2.text();
  console.log('  (بجلسة: status=' + r2.status + ' len=' + h2.length + ' · SNT=' + /SNT/.test(h2) + ' · Spider=' + /Spider Network/.test(h2) + ')');
  const html = await r.text();
  console.log('  (status=' + r.status + ' len=' + html.length + ')');
  ok(r.status === 401, 'الصفحة مش متاحة بدون تسجيل دخول (الوصول مقفول)', 'status=' + r.status);
  ok(/SNT/.test(h2), 'الهوية SNT ظاهرة للستاف', '');
  ok(/Spider Network/.test(h2), 'اسم Spider Network ظاهر للستاف', '');
  // النص المطلوب: الهوية تكون ديزل مش SNT
  const dizielBrand = /ديزل/.test(h2);
  ok(dizielBrand, 'الهوية على القالب باسم ديزل (المطلوب في البند) — حالياً SNT', 'diziel=' + dizielBrand + ' snt=' + /SNT/.test(h2));

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-snt — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
