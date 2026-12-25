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
// القاعدة: أي علامة فشل في المخرَج = FAIL، حتى لو العملية خرجت بصفر.
// 2026-12-25 (أمر main): كود الخروج هو الحكم الوحيد — مفيش استنتاج من نص التيست.
// خروج ٠ وفيه سطر بيبدأ بـ✗ = WARN (تيست بايظ محتاج إصلاح) مش فشل. غير كده الحالة من الكود.
function summarize(out, rc) {
  const m = countMarks(out);
  const warn = rc === 0 && /^\s*✗/m.test(String(out || ''));
  const status = rc === 0 ? 'OK' : rc === 2 ? 'SKIP' : rc === 1 ? 'FAIL' : 'CRASH';
  return { status, pass: m.pass, fail: m.fail, warn };
}

module.exports = { countMarks, summarize };
