'use strict';
// _marks.js — عدّاد علامات نتائج التيست، مشترك بين test/run-all.js والتيستات اللي بتختبره.
// ليه ملف لوحده: run-all.js بينفّذ نفسه وقت الـrequire (قفل + sweep + خروج)، فمينفعش تيست يطلبه.
//
// HARNESS-ENGLISH-OK-MARKERS (2026-12-25): الاختبارات في الشجرة بتطبع علامتين مختلفتين —
// عربي (✓ / ✗) وإنجليزي (`ok ` / `x ` في أول السطر، زي 338-twofa-grace و477-login-guard-google).
// العدّاد القديم كان بيعد العربي بس، فسجّل ✓0 ✗0 لتيست فيه ١٢ ناجح.
function countMarks(out) {
  const s = String(out || '');
  return {
    pass: (s.match(/✓/g) || []).length + (s.match(/^ok[ \t]/gm) || []).length,
    fail: (s.match(/✗/g) || []).length + (s.match(/^x[ \t]/gm) || []).length
  };
}

// RUNALL-COUNTS-X-MARK-AS-OK (2026-12-25): الحالة كانت من كود الخروج بس — `r.status === 0 ? 'OK'`.
// يعني تيست بيطبع ✗ ويخرج 0 كان بيتسجل OK، وscripts/predeploy-gate.sh بياخد rc فيورّث نفس العمى.
//
// 2026-12-25 6:17 م (قرار محمد، عبر main) + مراجعة كلود 6:33 م — القاعدة النهائية، مصدر واحد للحكم:
//   فشل  = سطر بيبدأ بـ✗ (بعد تشطيب المسافات) · أو سطر بيبدأ بـx ومسافة · أو عدّاد ✗ أكبر من صفر
//           («0 ✗» = نجاح، مش فشل) · أو «N فاشل / N fail» أكبر من صفر.
//   نجاح = خروج ٠ + دليل نجاح (✓ أو «ok » أو «0 ✗» أو PASSED أو ALL OK / ALL PASS).
//   خروج ٠ ومفيش أي دليل = FAIL no-verdict (ملف مش قادر يشهد).
//   SKIP = كود ٢ + الملف كتب SKIP. CRASH = كود خارج ٠/١/٢.
function judge(out, rc) {
  const s = String(out || '');
  const lines = s.split('\n').map((l) => l.trim());
  // (١) ملخصات عددية: «N ناجح، M فاشل» · «N pass · M fail» · «✓N ✗M» · «N✓ M✗»
  let sumFail = null, sumPass = 0;
  let m = s.match(/(\d+)\s*ناجح\s*[،,]\s*(\d+)\s*فاشل/);
  if (m) { sumPass = +m[1]; sumFail = +m[2]; }
  if (sumFail === null) { m = s.match(/(\d+)\s*pass\b[^\n]*?(\d+)\s*fail/i); if (m) { sumPass = +m[1]; sumFail = +m[2]; } }
  if (sumFail === null) {
    m = s.match(/✓\s*(\d+)[^\n]{0,24}?✗\s*(\d+)/) || s.match(/(\d+)\s*✓[^\n]{0,24}?(\d+)\s*✗/);
    if (m) { sumPass = +m[1]; sumFail = +m[2]; }
  }
  // (٢) سطور فشل حقيقية — سطر بيبدأ بالعلامة، مش أي علامة في النص
  const failLines = lines.filter((l) => /^✗/.test(l) || /^x[ \t]/.test(l) || /^not ok\b/i.test(l)).length;
  const passLines = lines.filter((l) => /^✓/.test(l) || /^ok[ \t]/.test(l)).length;
  const fail = Math.max(failLines, sumFail === null ? 0 : sumFail);
  const pass = Math.max(passLines, sumPass);
  // (٣) دليل نجاح صريح
  const saidOk = /0\s*✗/.test(s) || /\bPASSED\b/.test(s) || /ALL OK/i.test(s) || /ALL PASS/i.test(s) || pass > 0;
  let status = 'OK', why = '';
  if (rc === 2 && /^\s*SKIP/m.test(s)) status = 'SKIP';
  else if (rc !== 0 && rc !== 1) { status = 'CRASH'; why = 'rc=' + rc; }
  else if (fail > 0) { status = 'FAIL'; why = 'marks=' + fail; }
  else if (rc === 1) { status = 'FAIL'; why = 'rc=1'; }
  else if (!saidOk) { status = 'FAIL'; why = 'no-verdict'; }
  return { status, pass, fail, why };
}

// متوافق مع الاسم القديم
function summarize(out, rc) {
  const j = judge(out, rc);
  return { status: j.status, pass: j.pass, fail: j.fail, why: j.why, warn: false };
}

module.exports = { countMarks, summarize, judge };
