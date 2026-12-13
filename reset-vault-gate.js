#!/usr/bin/env node
'use strict';
/* reset-vault-gate.js — مخرج الطوارئ لقفل الخزنة (من SSH بس، مش راوت ويب)
   الاستخدام:
     node reset-vault-gate.js                 # يفصل القفل تمامًا ويمسح الجلسات والمحاولات
     node reset-vault-gate.js --open-enroll   # يفتح نافذة تسجيل ١٥ دقيقة (بعد إعادة تعيين)
     node reset-vault-gate.js --status        # يعرض الحالة
   تشغيله لازم يكون بمجلد التطبيق مع نفس DATA_DIR بتاعه:
     DATA_DIR=/home/u203575446/domains/test.diziel.app/ops-data node reset-vault-gate.js --status
*/
const G = require('./vaultgate');
const arg = process.argv[2] || '';

if (arg === '--status') {
  console.log(JSON.stringify({ enrolled: G.enrolled(), enroll_open: G.enrollWindowOpen() }, null, 2));
} else if (arg === '--open-enroll') {
  const mins = parseInt(process.argv[3], 10) || 15;
  console.log('نافذة التسجيل مفتوحة لحد: ' + G.openEnroll(mins));
} else {
  G.resetAll();
  console.log('تم فصل قفل الخزنة ومسح الجلسات والمحاولات. النافذة مقفولة — افتحها بـ --open-enroll قبل ما تسجّل.');
}
