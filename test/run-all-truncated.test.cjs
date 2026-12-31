'use strict';
// test/run-all-truncated.test.cjs — RUN-ALL-TRUNCATED (٢٥ ديسمبر ٢٠٢٦، أمر محمد).
// العيب: الران الكامل ٧٣٠ ملف وممكن يتقتل في النص ويبان كأنه خلص — مفيش مهلة للران كله،
// ومفيش سطر أخير إجباري فيه عدد الملفات اللي اتشغلت من الإجمالي وكود الخروج.
const fs = require('node:fs');
const path = require('node:path');
const H = (() => { let ok = 0, bad = 0; return {
  ok(c, m, d) { if (c) { ok++; console.log('  ✓ ' + m); } else { bad++; console.log('  ✗ ' + m + (d ? ' — ' + d : '')); } },
  done() { console.log('\nالنتيجة: ' + ok + ' ✓ / ' + bad + ' ✗'); console.log('COUNTER ok=' + ok + ' bad=' + bad); process.exit(bad ? 1 : 0); } }; })();

const SRC = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
H.ok(/RUN_DEADLINE_EXCEEDED/.test(SRC), 'فيه مهلة للران كله بقطع صريح', 'مفيش');
H.ok(/RUN_ALL_DEADLINE_MS/.test(SRC), 'المهلة قابلة للتعديل من البيئة', 'مفيش');
H.ok(/timeout:\s*180000/.test(SRC), 'لكل ملف تيست مهلة (١٨٠ ثانية)', 'مفيش');
// ٣١ ديسمبر ٢٠٢٦: أرضية المهلة ١٢٠ ثانية لكل فحص — 41-VAT-SWITCH-TWO-RULES بياخد ٩٣ ثانية،
// وأي مهلة أقل بتخليه يبان «فاشل» وهو سليم. الفحص بيقرا الرقم من الهارنس ويتحقق من الأرضية.
const _tmo = (SRC.match(/timeout:\s*(\d{4,})/) || [])[1];
H.ok(Number(_tmo) >= 120000, 'مهلة الفحص الواحد ≥ ١٢٠ ثانية (٤١-VAT بياخد ٩٣ ثانية)', 'timeout=' + _tmo);
H.ok(/function summaryLine/.test(SRC), 'فيه سطر ملخص إجباري', 'مفيش');
// RUN-ALL-NESTED-LOCK: الفحصين دول كانوا بيقيسوا **نص الكود** (توقيع printTotal وترتيب process.exit).
//   الكود اتغير بقصد (دالة onDeadline مسماة + مهلة من البيئة)، فبنقيس السلوك نفسه: نادى onDeadline
//   في عملية منفصلة واقرا سطر الملخص وكود الخروج.
const { spawnSync } = require('node:child_process');
const dl = spawnSync(process.execPath, ['-e', 'process.env.RUN_ALL_EXPORT_ONLY="1";const m=require(' + JSON.stringify(path.join(__dirname, 'run-all.js')) + ');m.onDeadline();'],
  { env: Object.assign({}, process.env, { RUN_ALL_EXPORT_ONLY: '1', RUN_ALL_DEADLINE_MS: '1000' }), encoding: 'utf8', timeout: 20000 });
const dlOut = String(dl.stdout || '') + String(dl.stderr || '');
H.ok(/RUN_SUMMARY\s+files_ran=\d+\/\d+/.test(dlOut), 'الملخص بيتطبع في كل خروج بمعرفة كود الخروج', dlOut.slice(-160));
H.ok(dl.status === 1 && /RUN_DEADLINE_EXCEEDED/.test(dlOut), 'قطع المهلة بيخرج بكود فشل (١) مش نجاح', 'status=' + dl.status + ' ' + dlOut.slice(-120));

process.env.RUN_ALL_EXPORT_ONLY = '1';
let RA = null;
try { RA = require('./run-all.js'); } catch (e) { RA = null; }
H.ok(RA && typeof RA.summaryLine === 'function', 'الملخص متاح للاختبار', RA ? typeof RA.summaryLine : 'null');
const line = RA && RA.summaryLine ? RA.summaryLine({ finished: 3, total: 10, bad: 2, skipped: 1, crashed: 0, code: 1 }) : '';
H.ok(/files_ran=3\/10/.test(line), 'السطر بيقول كام ملف اتشغّل من الإجمالي', line);
H.ok(/failed_files=2/.test(line), 'السطر بيقول عدد الفاشلة', line);
H.ok(/exit=1/.test(line), 'السطر بيقول كود الخروج', line);
H.done();
