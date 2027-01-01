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
// MARK-DIALECTS (2026-12-25 6:40 م): الشجرة بتطبع بنيّن ٥ لهجات نجاح على الأقل — ✓/✗ عربي،
// `ok `/`x ` إنجليزي، `PASS `/`FAIL ` (١٢٢ ملف)، `OK — … N/N فحص` (٣٠+ ملف)، `YES`/`NO` + `RESULT PASS n/n`،
// و`N passed, M failed`. النسخة الأولى كانت بتعرف العربي والإنجليزي بس، فسجّلت ~٣٩ ملف سليم «no-verdict».
// ده نفس نوع الغلط اللي كلود لقطه: الحكم لازم يقرأ اللي الملف بيقوله فعلاً، مش لهجة واحدة.
// MARKS-START-OF-LINE-ONLY: العلامة لازم تكون في أول السطر — `x ` أو `✗` جوه نص أو مصفوفة مش فشل.
// و`x` متبوعة بـ`=` أو رقم = بيانات (x = 5)، مش علامة.
const FAIL_LINE = /^(?:✗|✘|✖|×|x[ \t](?![=\d])|X[ \t](?![=\d])|FAIL\b|FAILED\b|not ok\b|NO[ \t]|NO$|RESULT[ \t]+FAIL)/;
const PASS_LINE = /^(?:✓|✔|ok[ \t]|ok$|OK[ \t]|OK$|pass[ \t]|pass$|PASS[ \t]|PASS$|PASSED\b|YES[ \t]|YES$|RESULT\s+PASS)/;
function judge(out, rc) {
  const s = String(out || '');
  const lines = s.split('\n').map((l) => l.replace(/^[ \t]+/, ''));
  // (١) ملخصات عددية بكل لهجات الشجرة
  let sumFail = null, sumPass = 0, m;
  if ((m = s.match(/(\d+)[ \t]*ناجح[ \t]*[،,][ \t]*(\d+)[ \t]*فاشل/))) { sumPass = +m[1]; sumFail = +m[2]; }
  else if ((m = s.match(/(\d+)[ \t]*pass(?:ed)?[ \t]*[،,·•∙⋅\-–]?[ \t]*(\d+)[ \t]*fail(?:ed)?/i))) { sumPass = +m[1]; sumFail = +m[2]; }
  // RUNALL-CAPTURES-ALL-DIALECTS (2027-01-01، أمر main): ١٨٤ ملف كانوا بيتقروا «بلا حكم».
  // اللهجات الناقصة اللي لقيتها بالتشغيل الفردي: «N ok / N fail» · «N OK / N X» · TAP «# pass N / # fail N»
  // · «النتيجة: نجح N · فشل N» (نجح مش ناجح). كلها بتتحسب دلوقتي — واللي مش معروف بيطلع UNRECOGNIZED.
  else if ((m = s.match(/(\d+)[ \t]*ok[ \t]*\/[ \t]*(\d+)[ \t]*fail/i))) { sumPass = +m[1]; sumFail = +m[2]; }
  else if ((m = s.match(/(\d+)[ \t]*OK[ \t]*\/[ \t]*(\d+)[ \t]*X\b/))) { sumPass = +m[1]; sumFail = +m[2]; }
  else if ((m = s.match(/(\d+)[ \t]*(?:ناجح|نجح)[ \t]*[،,·•∙⋅\-–]?[ \t]*(\d+)[ \t]*فاشل/))) { sumPass = +m[1]; sumFail = +m[2]; }
  // «النتيجة: نجح 3 · فشل 2» — الرقم بعد الكلمة، مش قبلها
  else if ((m = s.match(/(?:ناجح|نجح)[ \t]*(\d+)[^\n]{0,8}?فشل[ \t]*(\d+)/))) { sumPass = +m[1]; sumFail = +m[2]; }
  else if ((m = s.match(/#[ \t]*pass[ \t]+(\d+)/))) { sumPass = +m[1]; const f = s.match(/#[ \t]*fail[ \t]+(\d+)/); sumFail = f ? +f[1] : 0; }
  else if ((m = s.match(/pass[ \t]*=[ \t]*(\d+)[ \t]*fail[ \t]*=[ \t]*(\d+)/i))) { sumPass = +m[1]; sumFail = +m[2]; }
  // «54 ok, 0 failed» — لهجة agent-roster وباقي التيستات اللي بتطبع عدّاد ok/failed
  else if ((m = s.match(/(\d+)[ \t]*ok[ \t]*[،,][ \t]*(\d+)[ \t]*fail(?:ed)?/i))) { sumPass = +m[1]; sumFail = +m[2]; }
  else if ((m = s.match(/RESULT[ \t]+(PASS|FAIL)[ \t]+(\d+)[ \t]*\/[ \t]*(\d+)/i))) {
    if (m[1].toUpperCase() === 'PASS') { sumPass = +m[2]; sumFail = Math.max(0, +m[3] - +m[2]); }
    else { sumPass = 0; sumFail = 1; }
  }
  else if ((m = s.match(/✓\s*(\d+)[^\n]{0,24}?✗\s*(\d+)/)) || (m = s.match(/(\d+)\s*✓[^\n]{0,24}?(\d+)\s*✗/))) { sumPass = +m[1]; sumFail = +m[2]; }
  else if ((m = s.match(/(\d+)[ \t]*\/[ \t]*(\d+)[ \t]*(?:فحص|ok\b|OK\b)/))) { sumPass = +m[1]; sumFail = Math.max(0, +m[2] - +m[1]); }
  // (٢) سطور العلامات — سطر بيبدأ بالعلامة، مش أي علامة في نص السطر
  const failLines = lines.filter((l) => FAIL_LINE.test(l)).length;
  const passLines = lines.filter((l) => PASS_LINE.test(l)).length;
  const fail = Math.max(failLines, sumFail === null ? 0 : sumFail);
  const pass = Math.max(passLines, sumPass);
  // (٣) دليل نجاح صريح
  const saidOk = pass > 0 || /0\s*✗/.test(s) || /\bPASSED\b/.test(s) || /ALL OK/i.test(s) || /ALL PASS/i.test(s) || /كله نجح/.test(s);
  let status = 'OK', why = '';
  // انهيار Node: آخر سطر «Node.js v22.x» = استثناء غير ملتقط، مش «بلا حكم»
  const nodeCrash = /Node\.js v\d+\.\d+\.\d+/.test(s) && rc !== 0;
  if (rc === 2 && /^\s*SKIP/m.test(s)) status = 'SKIP';
  else if (nodeCrash) { status = 'CRASH'; why = 'node-exception'; }
  else if (rc !== 0 && rc !== 1) { status = 'CRASH'; why = 'rc=' + rc; }
  else if (fail > 0) { status = 'FAIL'; why = 'marks=' + fail; }
  else if (rc === 1) { status = 'FAIL'; why = 'rc=1'; }
  // RUNALL-NO-SILENT-PASS (2027-01-01، أمر main): خروج ٠ من غير أي لهجة معروفة = UNRECOGNIZED.
  // مش نجاح ومش سكوت — بيظهر في TOTAL بعدّاده، عشان «تغطية وهمية» تبان مش تتخبى.
  else if (!saidOk) { status = 'UNRECOGNIZED'; why = 'no-verdict'; }
  return { status, pass, fail, why };
}

// متوافق مع الاسم القديم
function summarize(out, rc) {
  const j = judge(out, rc);
  return { status: j.status, pass: j.pass, fail: j.fail, why: j.why, warn: false };
}

module.exports = { countMarks, summarize, judge };
