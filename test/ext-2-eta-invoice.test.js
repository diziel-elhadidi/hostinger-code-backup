'use strict';
// test/ext-2-eta-invoice.test.js — البند الخارجي ٢: الفاتورة الإلكترونية (ETA) (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-2-eta-invoice.test.js
// // المطلوب: الفاتورة الإلكترونية في invoices.js ورا مفتاح eta_enabled (المفتاح الموجود للمالك).
// مقفول = شاشة الحالة بتقول «مش متاحة دلوقتي» بالعربي والإنجليزي، مش خطأ ولا بناء صامت.
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext2eta');
(async () => {
  await common(ok, EXT, ROOT, 'ETA_INVOICE');
  const INV = require('../invoices');
  const call = async () => { let out = null;
    await INV.route({ req: { url: '/api/invoices/eta/status', headers: {} }, res: {}, url: new URL('http://x/api/invoices/eta/status'), p: ['invoices', 'eta', 'status'], method: 'GET', u: { role: 'admin', username: 'boss' }, send: (r, s, b) => { out = { s, b }; return true; }, bad: (m) => { throw new Error(m); }, nf: () => { throw new Error('nf'); }, forbid: (m) => { throw new Error(m); }, readBody: async () => ({}) });
    return out; };
  let out = await call();
  ok(!!out && out.s === 200, 'شاشة حالة ETA بترد 200');
  ok(out.b.available === false, 'الرد بيقول مش متاحة');
  ok(/مش متاحة/.test(out.b.message_ar || '') && /not available yet/i.test(out.b.message_en || ''), 'رسالة القفل عربي + إنجليزي');
  ok(out.b.eta_enabled === false, 'eta_enabled لسه false في الإعدادات');
  EXT.set('ETA_INVOICE', true, 'boss');
  out = await call();
  ok(out.b.available === true && out.b.message_ar === '', 'المفتاح مفتوح → الشاشة متاحة ومفيش رسالة قفل');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-2 — ' + fails + '/' + checks : '\nOK ext-2 — ' + checks + '/' + checks + ' فحص: حالة ETA بتعلن القفل باللغتين، والمفتاح بيفتح الشاشة، والحفظ للمالك ومسجّل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
