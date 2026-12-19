'use strict';
// 2026-12-19 (أمر main): كل تيست محتاج مجلد بيانات مؤقت ياخده من هنا.
// القاعدة واحدة في كل مكان (envguard.js isDrillDir): الاسم يبدأ `dz-test-` + ملف `.drill` جوه المجلد.
// مفيش استثناء واسع في الـCI — كان بيسمح بأي مسار جوه RUNNER_TEMP، والتيست اللي كان المفروض يمسكه كان محجوب.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
function mk(tag) {
  const t = String(tag || 't').replace(/[^A-Za-z0-9]+/g, '') || 't';
  // 2026-12-19: نفس القاعدة في المكانين — الـCI بياخد dz-test-* تحت os.tmpdir() (=RUNNER_TEMP)،
  // وعلى السيرفر بياخد restore-drill-* تحت شجرة التيست (الاسمين هما اللي envguard.isDrillDir بيقبلهم).
  let d;
  if (String(process.env.DZ_ENVGUARD_CI || '') === '1' || !fs.existsSync(DRILL_ROOT)) {
    d = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-' + t + '-'));
  } else {
    d = fs.mkdtempSync(path.join(DRILL_ROOT, 'restore-drill-' + t + '-'));
  }
  try { fs.writeFileSync(path.join(d, '.drill'), ''); } catch (e) { }
  return d;
}
module.exports = { mk };
