'use strict';
// ============================================================================
// test/portal-payments-cheque-strict.test.js (٢٨ ديسمبر ٢٠٢٦ — قرار main)
//   مسار سداد العميل /api/portal/payments كان بيتحقق من رقم الشيك بـ`length < 2`،
//   بينما مسار إيصالات التحويل بيتحقق `/^[0-9]{3,20}$/`. الفرق كان ثقب: «١٢» وحروف
//   كانوا بيعدّوا على مسار فلوس.
//   الفحص هنا على المسار الحقيقي: أقل من ٣ خانات ⇒ مرفوض · حروف وأرقام وشرطة (٣–٢٠) ⇒ مقبول ·
//   أرقام عربية ⇒ مقبولة (بتتحول) · رقم شيك حقيقي ⇒ مقبول.
//   node test/portal-payments-cheque-strict.test.js
// ============================================================================
const H = require('./_evharness').boot('portal-payments-cheque');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const CH = { 'x-app-area': 'client' };
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

(async () => {
  H.ins('parties', { code: 'CL-PAY', name: 'عميل سداد', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.D.bump();
  const ck = H.sess(H.user('pay_client', 'portal', { party: 'CL-PAY', perms: JSON.stringify({ owner: true, accounts: true }) }));
  const post = (chq) => H.call('POST', '/api/portal/payments', { cookie: ck, headers: CH, body: { amount: 500, method: 'شيك', cheque_no: chq, name: 'c.png', data: PNG } });

  const two = await post('12');
  ok(two.status >= 400 && two.status < 500, '١) رقم شيك بخانتين (١٢) ⇒ مرفوض', two.status + ' ' + String(two.body).slice(0, 120));

  // ٢٨ ديسمبر ٢٠٢٦ — قرار main النهائي: القاعدة ٣–٢٠ خانة تقبل أرقام وحروف وشرطة.
  // اللي بيترفض هو الطول (زي «١٢»)، مش الحروف. «AB1234» شيك مرجعي صحيح.
  const letters = await post('AB1234');
  ok(letters.status === 200, '٢) رقم شيك فيه حروف (AB1234) ⇒ مقبول', letters.status + ' ' + String(letters.body).slice(0, 120));

  const empty = await post('');
  ok(empty.status >= 400 && empty.status < 500, '٣) شيك من غير رقم ⇒ مرفوض', empty.status + ' ' + String(empty.body).slice(0, 120));

  const arabic = await post('١٢٣٤٥٦');
  ok(arabic.status === 200, '٤) أرقام عربية (١٢٣٤٥٦) ⇒ مقبولة بعد التحويل', arabic.status + ' ' + String(arabic.body).slice(0, 120));

  const real = await post('123456');
  ok(real.status === 200, '٥) رقم شيك حقيقي (١٢٣٤٥٦) ⇒ مقبول', real.status + ' ' + String(real.body).slice(0, 120));

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
