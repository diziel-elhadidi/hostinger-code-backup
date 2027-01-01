'use strict';
// test/ext-5-insurance-sale.test.js — البند الخارجي ٥: بيع التأمين على النقلة (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-5-insurance-sale.test.js
// // المطلوب: بيع التأمين على النقلة ورا مفتاح insurance_sale_enabled مقفول افتراضيًا.
// مقفول = POST بيرد 409 بالرسالة الواضحة بالعربي والإنجليزي. مفتوح = المسار بيكمل، ولو الإصدار
// نفسه لسه مش مبني بيرد 501 صريح — مش 200 كاذبة بتقول «تم».
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext5insure');
(async () => {
  await common(ok, EXT, ROOT, 'INSURANCE_SALE');
  const IS = require('../insure');
  const mk = (method) => { let out = null; const ctx = { req: {}, res: {}, url: new URL('http://x/api/insure-sale'), p: ['insure-sale'], method, u: { role: 'admin', username: 'boss' }, send: (r, s, b) => { out = { s, b }; return true; }, readBody: async () => ({}), forbid: (m) => { throw new Error(m); }, nf: () => { throw new Error('nf'); }, bad: (m) => { throw new Error(m); } };
    return IS.route(ctx).then(() => out); };
  let out = await mk('GET');
  ok(!!out && out.s === 200 && out.b.available === false, 'شاشة بيع التأمين بتقول مش متاحة');
  out = await mk('POST');
  ok(!!out && out.s === 409 && out.b.code === 'FEATURE_NOT_AVAILABLE', 'محاولة البيع وهي مقفولة بترد 409 بالكود');
  ok(/مش متاحة/.test(out.b.error) && /not available yet/i.test(out.b.error_en), 'رسالة 409 عربي + إنجليزي');
  EXT.set('INSURANCE_SALE', true, 'boss');
  out = await mk('POST');
  ok(!!out && out.s === 501 && out.b.code === 'FEATURE_NOT_BUILT', 'المفتاح مفتوح → 501 صريح إن الإصدار لسه بيتبني (مفيش ادعاء إنه شغال)');
  EXT.set('INSURANCE_SALE', false, 'boss');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-5 — ' + fails + '/' + checks : '\nOK ext-5 — ' + checks + '/' + checks + ' فحص: بيع التأمين بيرد 409 بالرسالة الواضحة وهو مقفول، وبيكمل للمسار لما يتفتح، والفتح أدمن ومسجّل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
