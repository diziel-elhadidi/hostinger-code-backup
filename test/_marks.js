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
// 2026-12-25 6:17 م (قرار محمد، عبر main): الحكم من الطباعة مش من كود الخروج.
// ملف بيطبع علامة فشل وبيخرج ٠ = FAIL. وملف خرج ٠ ومفيش عنده أي علامة نجاح ولا فشل = FAIL (no-verdict).
// السبب: مئات الملفات كانت بتطبع ✗ وتخرج ٠، فكانت بتتحول WARN والران يبان أخضر.
function summarize(out, rc) {
  const m = countMarks(out);
  const saidOk = /^\s*(ok|OK)\b/m.test(String(out || '')) || m.pass > 0;
  let status, why = '';
  if (rc === 2) status = 'SKIP';
  else if (rc !== 0 && rc !== 1) { status = 'CRASH'; why = 'rc=' + rc; }
  else if (m.fail > 0) { status = 'FAIL'; why = 'marks=' + m.fail; }
  else if (rc === 1) { status = 'FAIL'; why = 'rc=1'; }
  else if (!saidOk) { status = 'FAIL'; why = 'no-verdict'; }
  else status = 'OK';
  return { status, pass: m.pass, fail: m.fail, why };
}

module.exports = { countMarks, summarize };
