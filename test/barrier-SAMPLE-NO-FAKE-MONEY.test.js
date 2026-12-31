'use strict';
// ============================================================================
// test/barrier-SAMPLE-NO-FAKE-MONEY.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   الخطر: صفوف الأمثلة اللي بتظهر على الشاشة الفاضية (قاعدة محمد ١٤ ديسمبر) كانت بتحط
//   **أرقام فلوس وهمية** على كشف الحساب (١٨٬٠٠٠ · ١٠٬٠٠٠ · ٢٢٬٥٠٠) وعلى العقود (١٢٬٥٠٠ · ٩٬٨٠٠).
//   عميل يفتح كشفه ويلاقي مبلغ مش بتاعه = كارثة ثقة.
//   الفحص: (١) مفيش خانة فلوس وهمية في جدول الأمثلة (الجدول نفسه لسه موجود)،
//          (٢) الملاحظة اللي فوقه بتقول «مثال — مش بياناتك».
//   node test/barrier-SAMPLE-NO-FAKE-MONEY.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { harness } = require('./_barrier');
const T = harness('SAMPLE-NO-FAKE-MONEY');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function sampleTable() {
  const i = SRC.indexOf('const DZ_SAMPLE_TBL = {');
  if (i < 0) throw new Error('DZ_SAMPLE_TBL مش موجودة');
  let d = 0, j = -1;
  for (let k = SRC.indexOf('{', i); k < SRC.length; k++) {
    const c = SRC[k];
    if (c === '{') d++;
    else if (c === '}') { d--; if (d === 0) { j = k; break; } }
  }
  const body = SRC.slice(i + 'const DZ_SAMPLE_TBL = '.length, j + 1);
  return vm.runInNewContext('(' + body + ')', {});
}

const TBL = sampleTable();
const screens = Object.keys(TBL);
T.ok(screens.length >= 3, '١ · جدول الأمثلة لسه موجود (قاعدة محمد ١٤ ديسمبر: الشاشة الفاضية ما تتشالش)', screens);

// أي خانة فيها أرقام فلوس؟ (رقم بفواصل أو بفاصلة عشرية أو جنيه)
const MONEY = /(\d{1,3}(,\d{3})+)|(\d+\.\d+)|ج\.م|جنيه/;
for (const k of screens) {
  const cells = [];
  for (const row of (TBL[k].r || [])) for (const c of row) cells.push(String(c));
  const bad = cells.filter((c) => MONEY.test(c));
  T.ok(bad.length === 0, '١ · شاشة «' + k + '»: مفيش رقم فلوس وهمي في صفوف الأمثلة', bad);
}

// تحديدًا: كشف الحساب والعقود — الشاشتين اللي كان فيهم فلوس
for (const k of ['statement', 'contracts']) {
  if (!TBL[k]) continue;
  const cells = (TBL[k].r || []).flat().map(String);
  T.ok(!cells.some((c) => /\d{1,3}(,\d{3})/.test(c)), '٢ · «' + k + '»: مفيش أي مبلغ بفواصل ألاف', cells);
}

// (٣) الملاحظة بتفرّق بين المثال والحقيقي
T.ok(/مثال — مش بياناتك/.test(SRC), '٣ · الملاحظة فوق الجدول بتقول «مثال — مش بياناتك»', '');
T.ok(/مش بتتحفظ|ولا تُحفظ|مش حقيقية/.test(SRC), '٣ · وبتقول إنها مش حقيقية ومش بتتحفظ', '');
T.done();
