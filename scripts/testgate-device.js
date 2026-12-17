'use strict';
// مفاتيح أجهزة الفحص لبوابة التيست:  node scripts/testgate-device.js add <اسم> | revoke <اسم> | list
// المفتاح بيتطبع مرة واحدة وقت الإضافة على الشاشة بس؛ الملف فيه الهاش بس. الإلغاء بيسري من غير restart.
const crypto = require('node:crypto');
const fs = require('node:fs');
const { DEVICES_FILE, sha256 } = require('../testgate');

const [cmd, name] = process.argv.slice(2);
function die(m) { console.error(m); process.exit(1); }
let list = {};
try { list = JSON.parse(fs.readFileSync(DEVICES_FILE, 'utf8')); }
catch (e) { if (e.code !== 'ENOENT') die('ملف الأجهزة مش مقري: ' + e.message); }
function save() {
  const tmp = DEVICES_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, DEVICES_FILE);
}
const has = Object.prototype.hasOwnProperty.call(list, name || '');

if (cmd === 'list') {
  for (const [n, d] of Object.entries(list)) console.log(n + ' | ' + d.added + ' | ' + (d.revoked ? 'ملغي ' + d.revoked : 'شغال'));
} else if (cmd === 'add') {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(name || '')) die('اسم الجهاز: حروف إنجليزي وأرقام و . _ - بس');
  if (has) die('الاسم مستخدم قبل كده — اختار اسم جديد');
  const key = crypto.randomBytes(32).toString('base64url');
  list[name] = { hash: sha256(key), added: new Date().toISOString() };
  save();
  console.log(key);
} else if (cmd === 'revoke') {
  if (!has) die('مفيش جهاز بالاسم ده');
  list[name].revoked = list[name].revoked || new Date().toISOString();
  save();
  console.log('اتلغى: ' + name);
} else die('الاستعمال: add <اسم> | revoke <اسم> | list');
