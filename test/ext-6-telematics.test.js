'use strict';
// test/ext-6-telematics.test.js — البند الخارجي ٦: التليماتكس (جهاز التتبع) (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/ext-6-telematics.test.js
// // المطلوب: التليماتكس ورا مفتاح telematics_enabled مقفول افتراضيًا لحد ما الأجهزة تتعاقد.
// التتبع بالموبايل (track.js) شغال ومش مربوط بالمفتاح ده — المفتاح لجهاز التتبع بس.
const { boot, common } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR } = boot('ext6telematics');
(async () => {
  await common(ok, EXT, ROOT, 'TELEMATICS');

  const na = EXT.notAvailable('TELEMATICS');
  ok(na && na.code === 'FEATURE_NOT_AVAILABLE' && na.feature === 'TELEMATICS', 'الرد الموحّد بكود FEATURE_NOT_AVAILABLE');
  ok(/مش متاحة/.test(na.error) && /not available yet/i.test(na.error_en), 'الرد الموحّد بالعربي والإنجليزي');
  ok(EXT.list().some((g) => g.code === 'TELEMATICS' && g.item === 6), 'الميزة ظاهرة في قايمة الحالة (/api/ext/status) بالرقم 6');

  const TR = require('../track');
  ok(typeof TR.savePoints === 'function' && typeof TR.route === 'function', 'تتبع الموبايل (track.js) موجود ومش متأثر بالمفتاح');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED ext-6 — ' + fails + '/' + checks : '\nOK ext-6 — ' + checks + '/' + checks + ' فحص: التليماتكس مقفول بمفتاحه وبرسالة واضحة باللغتين، وتتبع الموبايل مش متأثر');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
