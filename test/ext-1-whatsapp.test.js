'use strict';
// test/ext-1-whatsapp.test.js — البند الخارجي ١: ربط واتساب (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-1-whatsapp.test.js
// // المطلوب: قناة واتساب في channels.js مش stub ميت — ورا مفتاح whatsapp_enabled مقفول افتراضيًا.
// مقفول = رسالة «مش متاحة دلوقتي» بالعربي والإنجليزي مع سببها، مش خطأ فادح ولا ٢٠٠ كاذبة.
// مفتوح = القناة بتقبل الإرسال (وبتشتكي إن المزود مش موصول، وهي حالة مختلفة عن القفل).
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext1whatsapp');
(async () => {
  await common(ok, EXT, ROOT, 'WHATSAPP');
  const CH = require('../channels');
  const wa = CH.CHANNELS.whatsapp;
  ok(wa.enabled() === false, 'قناة واتساب مقفولة افتراضيًا');
  ok(wa.why() === 'feature_not_available:WHATSAPP', 'سبب القفل مسمّى (feature_not_available:WHATSAPP)', wa.why());
  let err = null; try { await wa.send({ phone: '01000000000' }, '123456', 5); } catch (e) { err = e; }
  ok(!!err && !!err.featureNotAvailable, 'الإرسال وهي مقفولة بيرمي خطأ ومعه جسم الرد الواضح');
  ok(/مش متاحة/.test((err.featureNotAvailable || {}).error || ''), 'نص الرد عربي: «مش متاحة»');
  ok(/not available yet/i.test((err.featureNotAvailable || {}).error_en || ''), 'نص الرد إنجليزي: not available yet');
  ok(CH.active().id === 'email', 'اختيار قناة الدخول بيرجع للإيميل وهي مقفولة (مفيش كسر للدخول)');
  EXT.set('WHATSAPP', true, 'boss');
  ok(wa.enabled() === true, 'المفتاح مفتوح → القناة بتقبل');
  let err2 = null; try { await wa.send({ phone: '01000000000' }, '123456', 5); } catch (e) { err2 = e; }
  ok(!!err2 && !err2.featureNotAvailable && /WhatsApp Business API/.test(err2.message), 'مفتوح بس المزود مش موصول → رسالة تانية مختلفة (مش رسالة القفل)', err2 && err2.message);
  EXT.set('WHATSAPP', false, 'boss');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-1 — ' + fails + '/' + checks : '\nOK ext-1 — ' + checks + '/' + checks + ' فحص: واتساب ورا مفتاح whatsapp_enabled، مقفول برسالة واضحة بالعربي والإنجليزي، والفتح أدمن ومسجّل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
