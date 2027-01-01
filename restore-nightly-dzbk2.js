#!/usr/bin/env node
'use strict';
// بند 432: أداة استرجاع offline — تتشغل على جهاز المالك (مش على السيرفر)، بالمفتاح الخاص اللي اتسلّمله
// وقت توليد زوج مفاتيح النسخة الليلية. السيرفر ما بيحتفظش بالخاص خالص، فالاسترجاع لازم يحصل هنا.
//
// الاستخدام:
//   node restore-nightly-dzbk2.js <مسار ملف .dzbk> <مسار ملف المفتاح الخاص .pem> [مسار ملف الإخراج .db]
//
// لو الإخراج اتسيب فاضي، هيتكتب جنب ملف الـdzbk بنفس الاسم ومسافة .db.
const fs = require('node:fs');
const path = require('node:path');
const { decryptKey2WithPrivate } = require('./bkcrypto');

function main() {
  const [, , bkPath, keyPath, outPath] = process.argv;
  if (!bkPath || !keyPath) {
    console.error('الاستخدام: node restore-nightly-dzbk2.js <ملف .dzbk> <ملف المفتاح الخاص .pem> [ملف الإخراج .db]');
    process.exit(1);
  }
  const buf = fs.readFileSync(bkPath);
  if (!buf.subarray(0, 5).equals(Buffer.from('DZBK2'))) {
    console.error('الملف ده مش بصيغة DZBK2 (مفتاح عام/خاص). لو نسخة قديمة بكلمة سر (DZBK1)، استخدم شاشة الاسترجاع العادية في النظام بكلمة السر القديمة.');
    process.exit(1);
  }
  const pem = fs.readFileSync(keyPath, 'utf8');
  const raw = decryptKey2WithPrivate(buf, pem);
  const out = outPath || bkPath.replace(/\.dzbk$/i, '') + '.db';
  fs.writeFileSync(out, raw, { mode: 0o600 });
  console.log('تم الاسترجاع:', out, '(' + raw.length + ' بايت)');
  console.log('نصيحة: افحص سلامتها قبل الاعتماد عليها — sqlite3 "' + out + '" "PRAGMA integrity_check;"');
}
main();
