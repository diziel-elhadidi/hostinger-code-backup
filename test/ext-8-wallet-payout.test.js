'use strict';
// test/ext-8-wallet-payout.test.js — البند الخارجي ٨: محفظة السواق والدفع الفوري (إنستاباي) (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-8-wallet-payout.test.js
// // المطلوب: إنشاء لينك دفع (محفظة السواق/إنستاباي) في paylink.js ورا مفتاح wallet_payout_enabled مقفول افتراضيًا.
// مقفول = 409 بالرسالة الواضحة بالعربي والإنجليزي قبل أي كلام مع مزود الدفع.
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext8wallet');
(async () => {
  await common(ok, EXT, ROOT, 'WALLET_PAYOUT');
  const PL = require('../paylink');
  const call = async () => { let out = null; try {
    await PL.route({ req: {}, res: {}, url: new URL('http://x/api/pay/link'), p: ['pay', 'link'], method: 'POST', u: { role: 'admin', username: 'boss' }, send: (r, s, b) => { out = { s, b }; return true; }, readBody: async () => ({ bol: 'BOL-NOPE', milestone: 'deposit', amount: 100 }), bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); }, nf: () => { throw new Error('nf'); } });
  } catch (e) { out = { thrown: e.message, status: e.status }; } return out; };
  let out = await call();
  ok(!!out && out.s === 409 && out.b.code === 'FEATURE_NOT_AVAILABLE', 'إنشاء لينك دفع وهو مقفول بيرد 409', JSON.stringify(out));
  ok(/مش متاحة/.test(out.b.error) && /not available yet/i.test(out.b.error_en), 'رسالة القفل عربي + إنجليزي');
  EXT.set('WALLET_PAYOUT', true, 'boss');
  out = await call();
  ok(!!out && out.s !== 409, 'المفتاح مفتوح → الطلب بيعدي بوابة المفتاح (وبيفشل بعدها على البوليصة الغلط)', JSON.stringify(out));
  EXT.set('WALLET_PAYOUT', false, 'boss');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-8 — ' + fails + '/' + checks : '\nOK ext-8 — ' + checks + '/' + checks + ' فحص: لينك الدفع مقفول بمفتاحه وبيرد 409 واضح باللغتين، والفتح أدمن ومسجّل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
