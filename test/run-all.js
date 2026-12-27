'use strict';

// 2026-12-22 (أمر main): مسح مجلدات الحفر القديمة قبل الرن وبعده — الرنات اللي بتعمل spawn لسيرفر
// بتسيب مجلدات ماسكها العملية الابنة، والكوتا بتقرب من الحد.
function sweepDrills(why) { try { const r = require('./_drill').sweep({ minAgeMinutes: 10 }); console.log('DRILL_SWEEP ' + why + ' removed=' + r.removed + ' kept_in_use=' + r.kept_in_use + ' kept_young=' + r.kept_young + ' freed_mb=' + Math.round(r.bytes / 1048576)); } catch (e) { console.log('DRILL_SWEEP ' + why + ' failed: ' + (e && e.message)); } }
// يشغّل كل اختبارات test/*.test.js ورا بعض ويطبع عدد النجاح لكل ملف. خروج 0 بس لو الكل نجح.
//   node test/run-all.js
// documents.test.js يعمل كتدريب: يجب تشغيله من نسخة الكود داخل domains/test.diziel.app/ (وإلا يرجع كود 2 ويُعدّ «متخطّى» لا نجاحًا).
// 2026-12-22 (أمر main): SKIP مش نجاح. المسار الغلط = فشل صريح، وصفر فحوص = فشل صريح.
// 2026-12-22 (أمر main): التدريب يبدأ من نسخة حقيقية منضّفة (548 جدول) مش مجلد فاضي (82).
const { spawnSync } = require('node:child_process');
const { countMarks, summarize } = require('./_marks');   // HARNESS-ENGLISH-OK-MARKERS + RUNALL-SUMMARIZE-REPORT (مرحلة ١: قياس بس، مش حكم)
const fs = require('node:fs'); const path = require('node:path');
const dir = __dirname;
// rule 1: the only counter for the repo - verdict from tools/test-verdict.mjs, not from marks in text
const TV = require(path.join(dir, '..', 'tools', 'test-verdict.mjs'));
const ONLY = String(process.env.RUN_ALL_ONLY || process.env.RUNALL_ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
const files = fs.readdirSync(dir).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f)).sort().filter((f) => !ONLY.length || ONLY.includes(f));
// ===== RUN-ALL-TRUNCATED (أمر محمد ٢٧ ديسمبر ٢٠٢٦): سطر ملخص إجباري · مهلة كلية · حاجز تصدير · حاجز تكرار =====
function summaryLine(st) {
  const x = st || {};
  return 'RUN_SUMMARY files_ran=' + (x.finished == null ? 0 : x.finished) + '/' + (x.total == null ? files.length : x.total)
    + ' failed_files=' + (x.bad || 0) + ' skipped_files=' + (x.skipped || 0) + ' crashed_files=' + (x.crashed || 0)
    + ' exit=' + (x.code == null ? 0 : x.code);
}
const LOCK_STALE_MIN = Number(process.env.RUN_ALL_LOCK_IDLE_MIN || 60);
const LOCK_PATH = process.env.RUN_ALL_LOCK_PATH || '/home/u203575446/domains/test.diziel.app/.run-all.lock'; // مسار ثابت: DRILL_ROOT بيتعرّف بعد البلوك ده
if (process.env.RUN_ALL_EXPORT_ONLY === '1') { module.exports = { summaryLine, lockVerdict, lockIsRunner, LOCK_STALE_MIN, heartbeat, LOCK_PATH }; return; }
if (process.env.RUN_ALL_INSIDE === '1') { console.error('NESTED_RUN_REFUSED — الرانر مايتشغّلش جوه رانر (RUN_ALL_INSIDE=1)'); process.exit(1); }
const RUN_DEADLINE_MS = Number(process.env.RUN_ALL_DEADLINE_MS || 0) || 10800000;
const DEADLINE_AT = Date.now() + RUN_DEADLINE_MS;

// 2026-12-23 (أمر main): التيست اللي بيفترض قاعدة فاضية بيعلنها في هيدره صراحةً:
//   // needs: empty-db
// وبياخد دريل فاضي (السكيما بتتبني من التطبيق نفسه) بدل نسخة القاعدة الحقيقية (548 جدول).
// السبب: تيستات كتير بتفشل في الران وبتعدّي لوحدها لأنها بتشوف بيانات شبه حقيقية.
const needsEmptyDb = (f) => {
  try {
    const head = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').slice(0, 40).join('\n');
    return /^\s*\/\/\s*needs:\s*empty-db\b/m.test(head);
  } catch (e) { return false; }
};
// فلتر تشغيل جزئي للتحقق: RUN_ALL_ONLY=a.test.js,b.test.js
{
  const only = (process.env.RUN_ALL_ONLY || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (only.length) { const set = new Set(only); const kept = files.filter((f) => set.has(f)); const missing = only.filter((n) => !files.includes(n)); console.log('RUN_ALL_ONLY files=' + kept.length + (missing.length ? ' MISSING=' + missing.join(',') : '')); files.length = 0; for (const f of kept) files.push(f); }
}

// 2026-12-24 (أمر محمد عبر تليجرام 245324016): قيود بيئة موثّقة تمرّرها البوابة (scripts/predeploy-gate.sh)
// بعد ما تتحقق من سبب ودليل كل سطر في test/env-unmeasurable.txt. الملف بيتشال من الران وبيتطبع SKIP صريح —
// مش نجاح ومش مخفي.
{
  const envSkip = (process.env.RUN_ALL_SKIP || '').split(',').map((x) => x.trim()).filter(Boolean);
  if (envSkip.length) {
    const kept = files.filter((f) => !envSkip.includes(f));
    const missing = envSkip.filter((n) => !files.includes(n));
    console.log('ENV_SKIP files=' + (envSkip.length - missing.length) + (missing.length ? ' MISSING=' + missing.join(',') : ''));
    for (const n of envSkip) if (files.includes(n)) console.log('SKIP ' + n + ' (قيد بيئة موثّق — البوابة مرّرته)');
    files.length = 0; for (const f of kept) files.push(f);
  }
}

// 2026-12-22 (أمر main): قفل تشغيل. القالب ملف واحد مشترك — رانين كاملين في نفس الوقت بيدمّروا بعض.
function lockPidAlive(pid) { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); } }
function lockIsRunner(pid) {
  if (!pid) return false;
  try { const c = fs.readFileSync('/proc/' + pid + '/cmdline', 'utf8').replace(/\0/g, ' ').trim(); return /run-all/.test(c); } catch (e) { return false; }
}
// الحكم على قفل: السرقة بتقيس سكون (آخر heartbeat) مش عمر العملية، وصاحب الـpid لازم يكون رانر فعلا.
function lockVerdict(cur, nowMs) {
  if (!cur || !cur.pid) return { stale: true, why: 'empty', idle_min: null };
  const now = nowMs || Date.now();
  const last = Number(cur.heartbeat_ms || cur.started_ms || 0);
  const idleMin = last ? (now - last) / 60000 : Infinity;
  if (!lockPidAlive(cur.pid)) return { stale: true, why: 'dead_pid', idle_min: idleMin };
  if (!lockIsRunner(cur.pid)) return { stale: true, why: 'not_runner', idle_min: idleMin };
  if (idleMin >= LOCK_STALE_MIN) return { stale: true, why: 'idle', idle_min: idleMin };
  return { stale: false, why: 'active', idle_min: idleMin };
}
function heartbeat() {
  try {
    const cur = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
    if (cur && cur.pid === process.pid) { cur.heartbeat_ms = Date.now(); fs.writeFileSync(LOCK_PATH, JSON.stringify(cur)); }
  } catch (e) { }
}
function takeLock() {
  let cur = null; try { cur = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8')); } catch (e) {}
  if (cur && cur.pid) {
    const v = lockVerdict(cur);
    if (!v.stale) {
      console.error('ANOTHER_RUN_ACTIVE ' + cur.pid + ' ' + (cur.sha || 'unknown'));
      console.error('FAIL: ران تاني شغال على نفس القالب (PID ' + cur.pid + '، سكون ' + Math.round(v.idle_min || 0) + ' دقيقة، sha ' + (cur.sha || 'unknown') + ') — مش بنقيس فوقه.');
      process.exit(1);
    }
    console.log('LOCK_STEAL old_pid=' + cur.pid + ' why=' + v.why + ' idle_min=' + Math.round(v.idle_min || 0) + ' sha=' + (cur.sha || 'unknown'));
  }
  let sha = 'unknown'; try { sha = require('node:child_process').execSync('git rev-parse HEAD', { cwd: path.resolve(dir, '..') }).toString().trim().slice(0, 12); } catch (e) {}
  fs.writeFileSync(LOCK_PATH, JSON.stringify({ pid: process.pid, sha, started_ms: Date.now(), started_at: new Date().toISOString(), files: files.length }));
  console.log('LOCK_ACQUIRED pid=' + process.pid + ' sha=' + sha);
}
function releaseLock() { try { const cur = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8')); if (cur && cur.pid === process.pid) fs.unlinkSync(LOCK_PATH); } catch (e) {} }
takeLock();
process.on('exit', releaseLock);
sweepDrills('start');
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';

// (١) المسار الغلط: الفحوص ما بتشتغلش أصلًا، فده خطأ مش تخطّي.
if (!path.resolve(dir, '..').startsWith(DRILL_ROOT + '/')) {
  console.error('FAIL: مسار غلط — شغّل من نسخة الكود جوه ' + DRILL_ROOT + ' (envguard بيمنع أي مكان تاني).');
  console.error('FAIL: ده مش SKIP — صفر فحص اتشغّل، فمفيش أي نتيجة تتحسب.');
  process.exit(1);
}

// (٢) قالب التدريب: نسخة حقيقية منضّفة. من غيرها الفحوص بتقع على مخطط ناقص، فمفيش دليل.
const seed = require('./_drillseed');
const tpl = seed.ensureTemplate({});
if (!tpl.template) {
  console.error('FAIL: مفيش قالب تدريب — ' + (tpl.reason || 'سبب غير معروف'));
  console.error('FAIL: تشغيل الفحوص على قاعدة فاضية (82 جدول) مش دليل، فمش بنشغّلها.');
  process.exit(1);
}
console.log('SEED ' + (tpl.reused ? '(معاد استخدامه) ' : '(جديد) ') + 'tables=' + tpl.tables + (tpl.source ? ' from=' + path.basename(tpl.source) : '') + (tpl.scrubbed && tpl.scrubbed.cols !== undefined ? ' masked_cols=' + tpl.scrubbed.cols + ' masked_rows=' + tpl.scrubbed.rows : ''));
if (tpl.tables > 0 && tpl.tables < 500) console.log('WARN: القالب فيه ' + tpl.tables + ' جدول — أقل من مخطط برود (548).');

let bad = 0, checks = 0, skipped = 0, okFiles = 0, warned = 0; const rows = []; const warnFiles = []; const sumFailExit0 = []; const verdictRows = [];   // GATE-VERDICT-1227   // RUNALL-SUMMARIZE-REPORT
// 2026-12-22 (أمر main): مفيش انقطاع صامت. سطر تقدّم لكل ملف (اللي بدأ مش اللي خلص)،
// وTOTAL يتطبع في كل خروج. SIGKILL مش هيتلقط — عشان كده التقدّم لكل ملف هو الضمانة.
let started = 0, finished = 0, currentFile = '', totalPrinted = false, crashed = 0, passByExit = 0;
const printTotal = (why) => {
  if (totalPrinted) return; totalPrinted = true;
  console.log(`\nTOTAL checks=${checks} ok_files=${okFiles} skipped_files=${skipped} failed_files=${bad} crashed_files=${crashed} pass_by_exit=${passByExit} of ${files.length} ran=${finished} started=${started}`);
  if (why) console.log(`RUN_CUT_SHORT at ${finished}/${files.length} (${why}) — آخر ملف بدأ: ${currentFile || '—'}`);
};

// 2026-12-22 (أمر main): teardown حقيقي — أي خروج أو قتل بيسيب مجلدات restore-drill-* ورا البرنامج.
// ٨٣ مجلد اتسابوا في تشغيل واحد = ٦.٧ جيجا على كوتة ١٠٢. بنمسح مجلدات التشغيل ده بس، مش مجلدات غيرنا.
const created = new Set();
const cleanup = (why) => {
  if (!created.size) return;
  let gone = 0;
  for (const d of Array.from(created)) {
    try { fs.rmSync(d, { recursive: true, force: true }); created.delete(d); gone++; }
    catch (e) { console.error('run-all teardown: فشل مسح ' + d + ' — ' + (e && e.message)); }
  }
  if (why) console.error('run-all teardown: ' + why + ' — اتمسح ' + gone + ' · متبقي ' + created.size);
};
process.on('exit', () => { printTotal(finished < files.length ? 'exit' : null); cleanup('exit'); });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { printTotal(sig); cleanup(sig); process.exit(130); });
process.on('uncaughtException', (e) => { console.error('run-all: uncaught — ' + (e && e.message)); printTotal('uncaughtException'); cleanup('uncaughtException'); process.exit(1); });
for (const f of files) {
  if (Date.now() > DEADLINE_AT) {
    console.error('RUN_DEADLINE_EXCEEDED after ' + Math.round(RUN_DEADLINE_MS / 60000) + ' دقيقة — الملفات اللي اشتغلت ' + finished + '/' + files.length);
    console.log(summaryLine({ finished, total: files.length, bad, skipped, crashed, code: 1 }));
    printTotal('deadline');
    cleanup('deadline');
    process.exit(1);
  }
  // كل اختبار ياخد DATA_DIR تدريب لوحده (restore-drill-<اسم> + .drill) وبيتمسح بعده
  let dd = null;
  for (let attempt = 0; attempt < 8 && !dd; attempt++) {
    const cand = path.join(DRILL_ROOT, 'restore-drill-t' + Math.random().toString(36).slice(2, 8));
    try { fs.mkdirSync(cand); dd = cand; created.add(cand); }
    catch (e) { if (e && e.code !== 'EEXIST') { console.error('run-all: مش قادر أعمل مجلد دريل — ' + (e && e.message)); process.exit(1); } }
  }
  if (!dd) { console.error('run-all: مش لاقي اسم مجلد دريل فاضي بعد ٨ محاولات'); process.exit(1); }
  const wantEmpty = needsEmptyDb(f);
  seed.seedDrill(dd, wantEmpty ? null : tpl.template);
  if (wantEmpty) console.log('SEED_EMPTY ' + f);
  started++; currentFile = f;
  console.log('PROGRESS ' + started + '/' + files.length + ' ' + f);
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: path.resolve(dir, '..'), encoding: 'utf8', timeout: 180000, env: Object.assign({}, process.env, { DATA_DIR: dd, RUN_ALL_INSIDE: '1' }) });
  try { fs.rmSync(dd, { recursive: true, force: true }); created.delete(dd); } catch (e) { console.error('run-all teardown: فشل مسح ' + dd + ' — ' + (e && e.message)); }
  const out = (r.stdout || '') + (r.stderr || '');
  // 2026-12-23 (أمر main): العدّاد بيقرا كل صيغ المخرج. قبل كده كان بيحسب ✓/✗ بس،
  // فتيستات بتطبع «ok …» أو «N ناجح، M فاشل» أو «N pass · M fail» كانت بتظهر ✓0 ✗0
  // — يعني فشلها كان بيتقرا صفر. رقم غلط أخطر من مفيش رقم.
  const counts = (o) => {
    let m = o.match(/(\d+)\s*ناجح\s*[،,]\s*(\d+)\s*فاشل/);
    if (m) return { pass: +m[1], fail: +m[2], src: 'summary-ar' };
    m = o.match(/(\d+)\s*pass\b[^\n]*?(\d+)\s*fail/i);
    if (m) return { pass: +m[1], fail: +m[2], src: 'summary-en' };
    // 2026-12-25 (أمر main): «✓N ✗M» ملخص مش علامة، وسطر الملخص نفسه ما بيتعدّش علامات حرة.
    const SUM1 = /✓\s*(\d+)[^\n]{0,24}?✗\s*(\d+)/;
    const SUM2 = /(\d+)\s*✓[^\n]{0,24}?(\d+)\s*✗/;
    let sumPass = 0, sumFail = 0, hasSum = false;
    { const a = o.match(SUM1); const b = a ? null : o.match(SUM2); const mm = a || b; if (mm) { hasSum = true; sumPass = +mm[1]; sumFail = +mm[2]; } }
    const oNoSum = o.split('\n').filter((l) => !SUM1.test(l) && !SUM2.test(l)).join('\n');
    const freePass = (oNoSum.match(/✓(?!\s*\d)/g) || []).length + (oNoSum.match(/^\s*ok\s/gm) || []).length;
    const freeFail = (oNoSum.match(/✗(?!\s*\d)/g) || []).length + (oNoSum.match(/^\s*(not ok|fail)\b/gm) || []).length;
    const pass = Math.max(freePass, sumPass);
    const fail = Math.max(freeFail, sumFail);
    return { pass, fail, src: hasSum ? 'summary-marks' : 'markers' };
  };
  // rule 1: verdict from tools/test-verdict.mjs only
  const v = TV.verdictFrom(f, r.status, r.signal, out);
  if (process.env.RUN_ALL_VERDICT_TSV) verdictRows.push(v);   // GATE-VERDICT-1227
  const pass = v.ok === '' ? 0 : +v.ok; const fail = v.fail === '' ? 0 : +v.fail;
  checks += v.total === '' ? (pass + fail) : +v.total;
  // 2026-12-22 (أمر main): exit 2 = SKIP بس لو الملف نفسه كتب سطر SKIP.
  // أي كود تاني (ومش 0/1) = CRASHED — انهيار مش تخطّي، وبيتحسب فشل. إشارة قتل/تايم أوت كمان CRASHED.
  const saidSkip = /^\s*SKIP/m.test(out);
  // 2026-12-25 (أمر main): كود الخروج هو الحكم الوحيد — مفيش استنتاج من نص التيست.
  // ملف خرج ٠ وفيه سطر بيبدأ بـ✗ = WARN في تقرير منفصل (تيست بايظ محتاج إصلاح)، مش فشل.
  const warnMark = r.status === 0 && /^\s*✗/m.test(out);
  const status = (v.verdict === 'PASS' || v.verdict === 'PASS-BY-EXIT') ? 'OK' : v.verdict === 'SKIP' ? 'SKIP' : v.verdict === 'CRASH' ? 'CRASH' : v.verdict === 'INVALID' ? 'INVALID' : v.verdict === 'EMPTY-PASS' ? 'EMPTY' : 'FAIL';
  if (v.verdict === 'PASS-BY-EXIT') passByExit++;
  if (status === 'SKIP') skipped++;
  else if (status === 'OK') { okFiles++; if (warnMark) { warned++; warnFiles.push(f); } }
  else { bad++; if (status === 'CRASH') crashed++; }
  // RUNALL-SUMMARIZE-REPORT (مرحلة ١ — أمر main ٢٥ ديسمبر): تقرير منفصل بحكم summarize() على كل ملف خرج ٠.
  // قياس بس: كود الخروج والعدّادات مابتتغيّرش هنا. القرار (FAIL ولا لأ) لسه عند main.
  if (r.status === 0) {
    const v = summarize(out, r.status);
    if (v.status === 'FAIL') sumFailExit0.push({ f, arabic: /^\s*✗/m.test(out), latin: /^x[ \t]/m.test(out), pass: v.pass, fail: v.fail });
  }
  rows.push(`${status.padEnd(5)} ${f.padEnd(34)} ✓${pass} ✗${fail}`);
  finished++;
  heartbeat();
  if (status !== 'OK') console.log(out.split('\n').filter((l) => /✗|FAILED|SKIP|Error/.test(l)).slice(0, 8).join('\n'));
}
// 2026-12-23 (أمر main، H282): مسح في آخر الران كمان — نجح أو فشل — مش في البداية بس.
sweepDrills('end');
seed.dropTemplate();
// GATE-VERDICT-1227 (أمر main ٢٧ ديسمبر ٢٠٢٦): البوابة بتقرا أحكام العدّاد من ملف — بنكتبه بـTV.tsvRow مش بحكم تاني.
if (process.env.RUN_ALL_VERDICT_TSV) {
  const vpath = process.env.RUN_ALL_VERDICT_TSV;
  const body = [TV.HEADER].concat(verdictRows.map((v) => TV.tsvRow(v))).join('\n') + '\n';
  try { fs.writeFileSync(vpath, body); console.log('VERDICT_TSV ' + vpath + ' rows=' + verdictRows.length); }
  catch (e) { console.error('FAIL: مش قادر أكتب ملف الأحكام ' + vpath + ' — ' + (e && e.message)); process.exit(1); }
}
console.log('\n' + rows.join('\n'));
// RUNALL-SUMMARIZE-REPORT — تقرير القياس (مش حكم، ومش بيغيّر كود الخروج)
if (sumFailExit0.length) {
  const nA = sumFailExit0.filter((x) => x.arabic).length;
  const nL = sumFailExit0.filter((x) => x.latin && !x.arabic).length;
  const nB = sumFailExit0.filter((x) => x.arabic && x.latin).length;
  const top = sumFailExit0.slice().sort((a, b) => b.fail - a.fail).slice(0, 10);
  console.log('\nSUMMARIZE-FAIL-EXIT0 ' + sumFailExit0.length + ' — ملفات خرجت ٠ وsummarize() بيقول عليها FAIL (تقرير قياس، مش حكم):');
  console.log('SUMMARIZE-MARK-KIND arabic-only=' + nA + ' latin-x-only=' + nL + ' both=' + nB);
  console.log(top.map((x) => 'SUMMARIZE  ' + String(x.fail).padStart(4) + '✗  ' + x.f.padEnd(36) + (x.arabic ? '✗' : '') + (x.latin ? 'x' : '')).join('\n'));
}
if (warnFiles.length) console.log('\nWARN-FILES ' + warned + ' — خرجوا ٠ وفيهم سطر ✗ (تيستات محتاجة إصلاح، مش دليل نجاح):\n' + warnFiles.map((x) => 'WARN  ' + x).join('\n'));
printTotal(null);

// (٣) صفر فحص = مفيش دليل. فشل صريح بدل «كله تمام».
if (checks === 0) {
  console.error('FAIL: لم يُشغَّل أي فحص — ' + files.length + ' ملف، كلهم SKIP أو بلا فحوص.');
  process.exit(1);
}
console.log(summaryLine({ finished, total: files.length, bad, skipped, crashed, code: bad ? 1 : 0 }));
if (bad) process.exit(1);
// (٤) التخطّي بسبب شرط مش متحقق = تحذير، مش نجاح ومش فشل.
if (skipped) console.log('WARN: ' + skipped + ' ملف متخطّى (شرط مش متحقق) — مش فشل، بس مش دليل برضه.');
sweepDrills('end');
process.exit(0);
