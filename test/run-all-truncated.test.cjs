'use strict';
// test/run-all-truncated.test.cjs — RUN-ALL-TRUNCATED (٢٥ ديسمبر ٢٠٢٦، أمر محمد).
// العيب الأصلي: الران الكامل ممكن يتقتل في النص ويبان كأنه خلص — مفيش مهلة للران كله، ومفيش سطر أخير إجباري.
// ٢٧ ديسمبر: التيست ده كان بينادي الرانر كله عبر require (الحاجز ما كانش موجود) فقعد ٣٠+ دقيقة وماسك القفل.
// دلوقتي: بيستخدم حاجز التصدير (RUN_ALL_EXPORT_ONLY) وبيموت بعد ١٥ ثانية لو علّق.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const guard = setTimeout(() => { console.log('FAIL: test exceeded 15s - exiting 3'); process.exit(3); }, 15000);
if (guard.unref) guard.unref();

const H = (() => { let ok = 0, bad = 0; return {
  ok(c, m, d) { if (c) { ok++; console.log('  ✓ ' + m); } else { bad++; console.log('  ✗ ' + m + (d ? ' — ' + d : '')); } },
  done() { console.log('\nالنتيجة: ' + ok + ' ✓ / ' + bad + ' ✗'); console.log('COUNTER ok=' + ok + ' bad=' + bad); process.exit(bad ? 1 : 0); } }; })();

const SRC = fs.readFileSync(path.join(__dirname, 'run-all.js'), 'utf8');
H.ok(/RUN_ALL_DEADLINE_MS/.test(SRC), 'المهلة الكلية قابلة للتعديل من البيئة', 'مفيش');
H.ok(/RUN_DEADLINE_EXCEEDED/.test(SRC), 'فيه قطع صريح لما المهلة تخلص', 'مفيش');
H.ok(/timeout:\s*180000/.test(SRC), 'لكل ملف تيست مهلة (١٨٠ ثانية)', 'مفيش');
H.ok(/function summaryLine/.test(SRC), 'فيه سطر ملخص إجباري', 'مفيش');
H.ok(/RUN_ALL_EXPORT_ONLY === '1'/.test(SRC), 'حاجز تصدير قبل أي قفل', 'مفيش');
H.ok(/NESTED_RUN_REFUSED/.test(SRC) && /RUN_ALL_INSIDE: '1'/.test(SRC), 'حاجز تكرار + العلامة في بيئة كل ملف', 'مفيش');

const LOCK = '/home/u203575446/domains/test.diziel.app/.run-all.lock';
const lockBefore = (() => { try { return fs.readFileSync(LOCK, 'utf8'); } catch (e) { return null; } })();
process.env.RUN_ALL_EXPORT_ONLY = '1';
let RA = null;
try { RA = require('./run-all.js'); } catch (e) { RA = null; }
const lockAfter = (() => { try { return fs.readFileSync(LOCK, 'utf8'); } catch (e) { return null; } })();
H.ok(RA && typeof RA.summaryLine === 'function', 'الملخص متاح للاختبار', RA ? typeof RA.summaryLine : 'null');
H.ok(lockAfter === lockBefore, 'القفل ما اتلمسش وقت التصدير', { before: lockBefore, after: lockAfter });

const line = RA && RA.summaryLine ? RA.summaryLine({ finished: 3, total: 10, bad: 2, skipped: 1, crashed: 0, code: 1 }) : '';
H.ok(/files_ran=3\/10/.test(line), 'السطر بيقول كام ملف اتشغّل من الإجمالي', line);
H.ok(/failed_files=2/.test(line), 'السطر بيقول عدد الفاشلة', line);
H.ok(/exit=1/.test(line), 'السطر بيقول كود الخروج', line);

const child = spawnSync(process.execPath, [path.join(__dirname, 'run-all.js')], { env: Object.assign({}, process.env, { RUN_ALL_INSIDE: '1', RUN_ALL_EXPORT_ONLY: '' }), encoding: 'utf8', timeout: 20000 });
H.ok(child.status === 1 && /NESTED_RUN_REFUSED/.test(String(child.stderr || '')), 'الرانر بيرفض يشتغل جوه رانر (كود ١ + NESTED_RUN_REFUSED)', { code: child.status, err: String(child.stderr || '').slice(0, 120) });
H.done();
