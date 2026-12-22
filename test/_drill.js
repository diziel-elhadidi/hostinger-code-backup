'use strict';
// 2026-12-19 (أمر main): كل تيست محتاج مجلد بيانات مؤقت ياخده من هنا.
// القاعدة واحدة في كل مكان (envguard.js isDrillDir): الاسم يبدأ `dz-test-` + ملف `.drill` جوه المجلد.
// مفيش استثناء واسع في الـCI — كان بيسمح بأي مسار جوه RUNNER_TEMP، والتيست اللي كان المفروض يمسكه كان محجوب.
// 2026-12-22 (أمر main): كل مجلد بيتعمله هنا بيتشال لما العملية تخلص — كانت المجلدات بتتراكم
// (٣٦ مجلد × ١٦٠ ميغا في ٢٠ دقيقة) لحد ما كوتا السيرفر تقرب من الحد. KEEP_DRILL=1 بيوقف المسح للتشخيص.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
const _made = [];
let _hooked = false;

function _hook() {
  if (_hooked) return;
  _hooked = true;
  process.on('exit', () => {
    if (String(process.env.KEEP_DRILL || '') === '1') return;
    for (const d of _made) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { } }
  });
}

function mk(tag) {
  const t = String(tag || 't').replace(/[^A-Za-z0-9]+/g, '') || 't';
  // 2026-12-19: نفس القاعدة في المكانين — الـCI بياخد dz-test-* تحت os.tmpdir() (=RUNNER_TEMP)،
  // وعلى السيرفر بياخد restore-drill-* تحت شجرة التيست (الاسمين هما اللي envguard.isDrillDir بيقبلهم).
  let d;
  const rnd = () => Math.random().toString(36).slice(2, 8);
  if (String(process.env.DZ_ENVGUARD_CI || '') === '1' || !fs.existsSync(DRILL_ROOT)) {
    d = path.join(os.tmpdir(), 'dz-test-' + t + '-' + rnd());
  } else {
    d = path.join(DRILL_ROOT, 'restore-drill-' + t + '-' + rnd());
  }
  fs.mkdirSync(d, { recursive: true });
  try { fs.writeFileSync(path.join(d, '.drill'), ''); } catch (e) { }
  _made.push(d);
  _hook();
  return d;
}
module.exports = { mk };
