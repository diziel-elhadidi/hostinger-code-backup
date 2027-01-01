'use strict';
// test/ext-4-contract-esign.test.js — البند الخارجي ٤: التوقيع والختم الإلكتروني للعقود (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-4-contract-esign.test.js
// // المطلوب: التوقيع الإلكتروني للعقود ورا مفتاح contract_esign_enabled مقفول افتراضيًا،
// لحد ما مزوّد توقيع معتمد يتعاقد. مقفول = «مش متاحة دلوقتي» + ناقص إيه، بالعربي والإنجليزي.
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext4esign');
(async () => {
  await common(ok, EXT, ROOT, 'CONTRACT_ESIGN');

  const na = EXT.notAvailable('CONTRACT_ESIGN');
  ok(na && na.code === 'FEATURE_NOT_AVAILABLE' && na.feature === 'CONTRACT_ESIGN', 'الرد الموحّد بكود FEATURE_NOT_AVAILABLE');
  ok(/مش متاحة/.test(na.error) && /not available yet/i.test(na.error_en), 'الرد الموحّد بالعربي والإنجليزي');
  ok(EXT.list().some((g) => g.code === 'CONTRACT_ESIGN' && g.item === 4), 'الميزة ظاهرة في قايمة الحالة (/api/ext/status) بالرقم 4');

  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-4 — ' + fails + '/' + checks : '\nOK ext-4 — ' + checks + '/' + checks + ' فحص: التوقيع الإلكتروني مقفول بمفتاحه وبرسالة واضحة باللغتين، والفتح أدمن ومسجّل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
