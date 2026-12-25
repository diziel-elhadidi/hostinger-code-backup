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

module.exports = { countMarks };
