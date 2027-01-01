'use strict';
// ops/paygate-allowlist-check.js — بوابة ما قبل النشر: قايمة المصرّح لهم لتغيير وضع بوابات الفلوس.
// القاعدة (٢٥ ديسمبر ٢٠٢٦): لو القايمة فاضية، أو فيها id مش موجود في برود، أو ناقصة 3/159 ⇒ النشر مايتمش.
//   node ops/paygate-allowlist-check.js            # خروج ١ لو الشرط فشل
//   DZ_PROD_DB=/path/app.db node ops/paygate-allowlist-check.js
//
// ٢ يناير ٢٠٢٧ (تنضيف الكود): الفحص كان بينادي برنامج sqlite3 من الشل — مش مضمون إنه مركّب على
// الاستضافة، وفشله كان بيقفل البوابة لسبب مش من الكود. بقى بيقرا القاعدة بـnode:sqlite (نفس اللي
// التطبيق بيستخدمه) في وضع قراءة فقط، فمفيش اعتماد على أداة خارجية ومفيش أي كتابة.
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const A = require(path.join(ROOT, 'paygateauth'));
const DB = process.env.DZ_PROD_DB || '/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db';
let bad = 0;
const say = (c, l, x) => { if (!c) { bad++; console.log('PAYGATE_ALLOW_FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('ok ' + l); };

const list = A.allowedIds();
say(list.length > 0, 'القايمة مش فاضية', JSON.stringify(list));
say(list.includes(3) && list.includes(159), 'فيها 3 و159', JSON.stringify(list));
say(!list.includes(4), 'مفيهاش 4 (حساب متعطّل)', JSON.stringify(list));

function openRO(file) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  return db;
}
try {
  const fs = require('fs');
  if (!fs.existsSync(DB)) throw new Error('ملف قاعدة برود مش موجود: ' + DB);
  const db = openRO(DB);
  try {
    for (const id of list) {
      const row = db.prepare('SELECT id, active FROM users WHERE id=?').get(Number(id));
      say(!!row, 'الحساب ' + id + ' موجود في برود', row ? 'id=' + row.id : 'مش موجود');
      if (row) say(Number(row.active) === 1, 'الحساب ' + id + ' نشط', 'active=' + row.active);
    }
  } finally { try { db.close(); } catch (e) {} }
} catch (e) {
  bad++;
  console.log('PAYGATE_ALLOW_FAIL تعذر قراءة قاعدة برود — ' + (e && e.message));
}
console.log('PAYGATE_ALLOWLIST ' + (bad ? 'BLOCKED' : 'OK') + ' failures=' + bad);
process.exit(bad ? 1 : 0);
