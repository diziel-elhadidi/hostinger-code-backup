'use strict';
// test/ext-3-eta-receipt.test.js — البند الخارجي ٣: الإيصال الإلكتروني (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-3-eta-receipt.test.js
// // المطلوب: الإيصال الإلكتروني نفس منظومة ETA وله مفتاحه المستقل eta_receipt_enabled (مقفول افتراضيًا)،
// عشان يفتح لوحده لما تسجيل المصلحة يوصل، من غير ما يفتح الفاتورة معاه.
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext3receipt');
(async () => {
  await common(ok, EXT, ROOT, 'ETA_RECEIPT');
  const INV = require('../invoices');
  const call = async () => { let out = null;
    await INV.route({ req: { url: '/api/invoices/eta/status', headers: {} }, res: {}, url: new URL('http://x/api/invoices/eta/status'), p: ['invoices', 'eta', 'status'], method: 'GET', u: { role: 'admin', username: 'boss' }, send: (r, s, b) => { out = { s, b }; return true; }, bad: (m) => { throw new Error(m); }, nf: () => { throw new Error('nf'); }, forbid: (m) => { throw new Error(m); }, readBody: async () => ({}) });
    return out; };
  let out = await call();
  ok(!!out.b.receipt && out.b.receipt.available === false, 'الإيصال مقفول في رد الحالة');
  ok(/مش متاحة/.test(out.b.receipt.message_ar || '') && /not available yet/i.test(out.b.receipt.message_en || ''), 'رسالة الإيصال عربي + إنجليزي');
  ok(EXT.enabled('ETA_RECEIPT') === false && EXT.enabled('ETA_INVOICE') === false, 'مفتاحين منفصلين، الاتنين مقفولين');
  EXT.set('ETA_RECEIPT', true, 'boss');
  out = await call();
  ok(out.b.receipt.available === true, 'فتح الإيصال لوحده فتحه هو بس');
  ok(out.b.available === false, 'والفاتورة لسه مقفولة (مفيش فتح بالتبعية)');
  EXT.set('ETA_RECEIPT', false, 'boss');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-3 — ' + fails + '/' + checks : '\nOK ext-3 — ' + checks + '/' + checks + ' فحص: الإيصال الإلكتروني ورا مفتاحه المستقل، ومقفول بيفصل عن الفاتورة، والشاشة بتقول مش متاح باللغتين');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
