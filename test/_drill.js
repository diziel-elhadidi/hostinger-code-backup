'use strict';
// 2026-12-19 (أمر main): كل تيست محتاج مجلد بيانات مؤقت ياخده من هنا.
// القاعدة واحدة في كل مكان (envguard.js isDrillDir): الاسم يبدأ `dz-test-` + ملف `.drill` جوه المجلد.
// مفيش استثناء واسع في الـCI — كان بيسمح بأي مسار جوه RUNNER_TEMP، والتيست اللي كان المفروض يمسكه كان محجوب.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
function mk(tag) {
  const t = String(tag || 't').replace(/[^A-Za-z0-9]+/g, '') || 't';
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-' + t + '-'));
  try { fs.writeFileSync(path.join(d, '.drill'), ''); } catch (e) { }
  return d;
}
module.exports = { mk };
