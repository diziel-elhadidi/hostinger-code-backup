'use strict';
// P04 · PAY-METHODS-TWO-LISTS — قايمتين لوسائل الدفع في نفس النظام.
// القياس (٣١ ديسمبر ٢٠٢٦): payfields.js كان فيه قايمة مكتوبة في الكود («محفظة إلكترونية» و«بطاقة»،
// وناقصة «محفظة إيزي كاش»)، وmeta.js فيه قايمة تانية للشاشة (٥ قيم، ناقصة «بطاقة»).
// القرار: مصدر واحد = meta.DEFAULT_LISTS.pay_methods، وpayfields.js يقرا منه.
// الدليل: بننادي الوحدات الحقيقية وبنقرا الـAPI الحقيقي — مش فحص نص الملفات.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04paymethods');
  const M = require('../meta');
  const PF = require('../payfields');
  const PM = require('../paymethod');
  const want = ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك', 'بطاقة'];

  const metaList = M.DEFAULT_LISTS.pay_methods;
  console.log('  meta = ' + JSON.stringify(metaList));
  ok(JSON.stringify(metaList) === JSON.stringify(want), 'قايمة meta هي القايمة الموحّدة بالحرف', JSON.stringify(metaList));

  const pfList = PF.METHODS;
  console.log('  payfields = ' + JSON.stringify(pfList));
  ok(JSON.stringify(pfList) === JSON.stringify(metaList), 'payfields.js بيقرا نفس القايمة (مش قايمة تانية في الكود)', JSON.stringify(pfList));
  ok(pfList.indexOf('محفظة إيزي كاش') >= 0, '«محفظة إيزي كاش» موجودة في القايمة اللي بيفحص بيها payfields');
  ok(pfList.indexOf('بطاقة') >= 0, '«بطاقة» موجودة (كانت في payfields وناقصة في meta)');
  ok(pfList.indexOf('محفظة إلكترونية') < 0, '«محفظة إلكترونية» اتشالت (كانت في payfields بس ومش في الشاشة)');

  // نفس المصدر للبوابة اللي على العرض (paymethod.js) ولـAPI
  const pmList = PM.list();
  ok(JSON.stringify(pmList) === JSON.stringify(want), 'paymethod.list() (بوابة العرض) نفس القايمة', JSON.stringify(pmList));
  const r = await fetch(s.base + '/api/payfields/methods', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const body = await r.json().catch(() => null);
  console.log('  /api/payfields/methods = ' + r.status + ' ' + JSON.stringify(body));
  ok(r.status === 200 && body && JSON.stringify(body.methods) === JSON.stringify(want), 'الـAPI بيرجّع القايمة الموحّدة', r.status + ' ' + JSON.stringify(body));

  // وسيلة برّه القايمة بتترفض من بوابة العرض
  let threw = false; try { PM.assert('محفظة إلكترونية'); } catch (e) { threw = e.code === 'PAY_METHOD_INVALID'; }
  ok(threw, '«محفظة إلكترونية» بقت مرفوضة على العرض (كانت مقبولة في payfields)');

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-paymethods — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
