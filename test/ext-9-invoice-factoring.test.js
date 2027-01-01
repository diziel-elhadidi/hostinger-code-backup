'use strict';
// test/ext-9-invoice-factoring.test.js — البند الخارجي ٩: تمويل الفواتير (factoring) (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-9-invoice-factoring.test.js
// // المطلوب: تمويل الفواتير ورا مفتاح invoice_factoring_enabled مقفول افتراضيًا لحد ما بنك/شريك تمويل يتعاقد.
// مفيش مسار بيدّعي إنه شغال — الشاشة بتقرأ /api/ext وبتقول «مش متاحة دلوقتي» بالسبب.
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext9factoring');
(async () => {
  await common(ok, EXT, ROOT, 'INVOICE_FACTORING');

  const na = EXT.notAvailable('INVOICE_FACTORING');
  ok(na && na.code === 'FEATURE_NOT_AVAILABLE' && na.feature === 'INVOICE_FACTORING', 'الرد الموحّد بكود FEATURE_NOT_AVAILABLE');
  ok(/مش متاحة/.test(na.error) && /not available yet/i.test(na.error_en), 'الرد الموحّد بالعربي والإنجليزي');
  ok(EXT.list().some((g) => g.code === 'INVOICE_FACTORING' && g.item === 9), 'الميزة ظاهرة في قايمة الحالة (/api/ext/status) بالرقم 9');

  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-9 — ' + fails + '/' + checks : '\nOK ext-9 — ' + checks + '/' + checks + ' فحص: تمويل الفواتير مقفول بمفتاحه وبرسالة واضحة باللغتين، ومفيش مسار بيدّعي إنه شغال');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
