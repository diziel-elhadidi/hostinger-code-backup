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
const fs = require('node:fs'); const path = require('node:path');
const dir = __dirname;
const files = (function () {
  const all = fs.readdirSync(dir).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f)).sort();
  if (!process.env.RUN_FILES) return all;
  // 2026-12-22: إعادة تشغيل قايمة محددة بنفس الهارنس (تصنيف الفاشلين بالسبب الحقيقي)
  const want = process.env.RUN_FILES.split(',').map((x) => x.trim()).filter(Boolean);
  const missing = want.filter((w) => !all.includes(w));
  if (missing.length) { console.error('FAIL: ملفات في القايمة مش موجودة: ' + missing.join(', ')); process.exit(1); }
  console.log('RUN_FILES subset=' + want.length + ' of ' + all.length);
  return all.filter((f) => want.includes(f));
})();

// 2026-12-22 (أمر main): قفل تشغيل. القالب ملف واحد مشترك — رانين كاملين في نفس الوقت بيدمّروا بعض.
const LOCK_PATH = '/home/u203575446/domains/test.diziel.app/.run-all.lock'; // مسار ثابت: DRILL_ROOT بيتعرّف بعد البلوك ده
const LOCK_STALE_MIN = 60;
function lockPidAlive(pid) { if (!pid) return false; try { process.kill(pid, 0); return true; } catch (e) { return !!(e && e.code === 'EPERM'); } }
function takeLock() {
  let cur = null; try { cur = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8')); } catch (e) {}
  if (cur && cur.pid) {
    const ageMin = (Date.now() - (cur.started_ms || 0)) / 60000;
    const alive = lockPidAlive(cur.pid);
    if (alive && ageMin < LOCK_STALE_MIN) {
      console.error('ANOTHER_RUN_ACTIVE ' + cur.pid + ' ' + (cur.sha || 'unknown'));
      console.error('FAIL: ران تاني شغال على نفس القالب (PID ' + cur.pid + '، بدأ من ' + Math.round(ageMin) + ' دقيقة، sha ' + (cur.sha || 'unknown') + ') — مش بنقيس فوقه.');
      process.exit(1);
    }
    console.log('LOCK_STEAL old_pid=' + cur.pid + ' alive=' + alive + ' age_min=' + Math.round(ageMin) + ' sha=' + (cur.sha || 'unknown'));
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
// 2026-12-22 (أمر main): قالب تالف = ران مرفوض، مش ران فاشل.
const _tplSize = (function () { try { return fs.statSync(tpl.template).size; } catch (e) { return 0; } })();
if (!(tpl.tables >= 543) || !(_tplSize >= 1048576)) {
  console.error('FAIL: القالب تالف — tables=' + tpl.tables + ' size=' + _tplSize + ' (الحد: 543 جدول و1MB). الران مرفوض مش فاشل.');
  process.exit(1);
}
let GATE_SHA = 'unknown'; try { GATE_SHA = require('node:child_process').execSync('git rev-parse HEAD', { cwd: path.resolve(dir, '..') }).toString().trim().slice(0, 12); } catch (e) {}
console.log('TEMPLATE tables=' + tpl.tables + ' reused=' + !!tpl.reused + (tpl.purged ? ' purged_rows=' + (tpl.purged.cleared_rows || 0) + ' cleared_tables=' + (tpl.purged.cleared_tables || 0) : ''));
console.log('GATE_SHA=' + GATE_SHA + ' HARNESS_SHA=' + GATE_SHA + ' CODE_SHA=' + (function(){ try { return require('node:child_process').execSync('git rev-parse --short=10 HEAD', { cwd: path.resolve(dir, '..') }).toString().trim(); } catch (e) { return 'unknown'; } })() + (process.env.RUN_FILES ? ' RUN_FILES=' + files.length : '') );

let bad = 0, checks = 0, skipped = 0, okFiles = 0, timeouts = 0; const rows = []; const contraRows = [];

// 2026-12-22 (أمر main — عيب العدّ الخامس): سطر الملخص بيكتب «✗» حتى لما الفشل صفر
//   '\n' + (fail ? 'FAILED' : 'OK') + ' — ✓' + pass + ' ✗' + fail
// فأي عدّاد بيدوّر على ✗ كان بيحسب سطر الملخص فحصًا فاشلًا (+١ وهمي لكل ملف بيكتبه).
// الحل: نستثني سطر الملخص، ونشيل «✗0»، ونعدّ اللي قبل «—» بس.
// 2026-12-22 (قرار محمد 222002538): علامات الفشل زي ما المستخدم بيشوفها — مش شكل الطباعة.
function failMarkers(out) {
  let n = 0, xstyle = 0;
  for (const raw of String(out).split('\n')) {
    // 2026-12-22 (فجوة اتكشفت في uj-exp-01-3): سطر ملخص بيقول فشل + خروج ٠ = متناقض، مش يتستثنى.
    const summ = raw.match(/✗\s*(\d+)/) || raw.match(/(\d+)\s*✗/);
    if (/^\s*(OK|FAILED)\s*—/.test(raw) || /النتيجة|passed/.test(raw)) {
      if (summ && Number(summ[1]) > 0) n++;
      continue;
    }
    if (/^\s*(✓|ok\b)/.test(raw)) continue;
    let b = raw.replace(/[✗x]\s*0(?![0-9])/g, '').replace(/\b0\s*✗/g, '');
    if (b.includes('✗')) n++;
    else if (/^\s*x\s/.test(b)) { n++; xstyle++; }
    else if (/^\s*FAIL(ED)?\b/.test(b)) n++;
  }
  return { n, xstyle };
}
function countMarks(out, mark) {
  let n = 0;
  for (const raw of String(out).split('\n')) {
    // 2026-12-22 (فخ اتكشف في uj-exp-01-3): سطر الملخص «النتيجة: 9 ✓ / 0 ✗» فيه ✓ و✗ حرفيًا،
    // وكان بيتحسب فحص زيادة + فشل وهمي. العدّاد لازم يستثنيه زي ما failMarkers بيعمل.
    if (/^\s*(OK|FAILED)\s*—/.test(raw)) continue;
    if (/النتيجة|\bpassed\b|✓\s*\d+\s*[/·]?\s*\d*\s*✗/.test(raw) && /\d+\s*✓|✗\s*\d+/.test(raw)) continue;
    let line = raw.split('—')[0];
    line = line.replace(new RegExp(mark + '\\s*0(?![0-9])', 'g'), '');
    line = line.replace(new RegExp('\\b0\\s*' + mark, 'g'), '');
    n += line.split(mark).length - 1;
  }
  return n;
}
// 2026-12-22 (أمر main): مفيش انقطاع صامت. سطر تقدّم لكل ملف (اللي بدأ مش اللي خلص)،
// وTOTAL يتطبع في كل خروج. SIGKILL مش هيتلقط — عشان كده التقدّم لكل ملف هو الضمانة.
let started = 0, finished = 0, currentFile = '', totalPrinted = false, crashed = 0;
const printTotal = (why) => {
  if (totalPrinted) return; totalPrinted = true;
  console.log(`\nTOTAL checks=${checks} ok_files=${okFiles} skipped_files=${skipped} failed_files=${bad} crashed_files=${crashed} of ${files.length} ran=${finished} started=${started}`);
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
  // كل اختبار ياخد DATA_DIR تدريب لوحده (restore-drill-<اسم> + .drill) وبيتمسح بعده
  let dd = null;
  for (let attempt = 0; attempt < 8 && !dd; attempt++) {
    const cand = path.join(DRILL_ROOT, 'restore-drill-t' + Math.random().toString(36).slice(2, 8));
    try { fs.mkdirSync(cand); dd = cand; created.add(cand); }
    catch (e) { if (e && e.code !== 'EEXIST') { console.error('run-all: مش قادر أعمل مجلد دريل — ' + (e && e.message)); process.exit(1); } }
  }
  if (!dd) { console.error('run-all: مش لاقي اسم مجلد دريل فاضي بعد ٨ محاولات'); process.exit(1); }
  seed.seedDrill(dd, tpl.template);
  started++; currentFile = f;
  console.log('PROGRESS ' + started + '/' + files.length + ' ' + f);
  // 2026-12-22 (أمر main): 180 ثانية مش كفاية لـregression.test.js (2:17+ وبيعمل --check لكل ملف)
  const FILE_TIMEOUT = (f === 'regression.test.js') ? 600000 : Number(process.env.FILE_TIMEOUT_MS || 180000);
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: path.resolve(dir, '..'), encoding: 'utf8', timeout: FILE_TIMEOUT, env: Object.assign({}, process.env, { DATA_DIR: dd }) });
  try { fs.rmSync(dd, { recursive: true, force: true }); created.delete(dd); } catch (e) { console.error('run-all teardown: فشل مسح ' + dd + ' — ' + (e && e.message)); }
  const out = (r.stdout || '') + (r.stderr || '');
  if (process.env.FULL_LOG) { try { fs.appendFileSync(process.env.FULL_LOG, '\n===== FILE ' + f + ' rc=' + r.status + ' =====\n' + out); } catch (e) {} }
  const pass = countMarks(out, '✓'); const fail = countMarks(out, '✗');
  const FM = failMarkers(out);
  const contra = (r.status === 0 && FM.n > 0) ? 'PRINTED_FAIL_EXIT_0' : ((r.status !== 0 && FM.n === 0) ? 'EXIT_FAIL_NO_MARK' : '');
  if (contra) contraRows.push({ file: f, kind: contra, rc: r.status, marks: FM.n });
  checks += pass + fail;
  // 2026-12-22 (أمر main): exit 2 = SKIP بس لو الملف نفسه كتب سطر SKIP.
  // أي كود تاني (ومش 0/1) = CRASHED — انهيار مش تخطّي، وبيتحسب فشل. إشارة قتل/تايم أوت كمان CRASHED.
  const saidSkip = /^\s*SKIP/m.test(out);
  const timedOut = (r.status === null && r.signal);
  const status = timedOut ? 'TIMEOUT'
    : r.status === 0 ? 'OK'
    : r.status === 1 ? 'FAIL'
    : (r.status === 2 && saidSkip) ? 'SKIP'
    : 'CRASH';
  if (status === 'TIMEOUT') { timeouts++; bad++; }   // 2026-12-22 (أمر main): التايم أوت فشل في حكم البوابة
  else if (status === 'SKIP') skipped++;
  else if (status === 'OK') okFiles++;
  else { bad++; if (status === 'CRASH') crashed++; }
  rows.push(`${status.padEnd(5)} ${f.padEnd(34)} ✓${pass} ✗${fail}`);
  finished++;
  if (status !== 'OK') console.log(out.split('\n').filter((l) => /✗|FAILED|SKIP|Error/.test(l)).slice(0, 8).join('\n'));
}
seed.dropTemplate();
console.log('\n' + rows.join('\n'));
printTotal(null);
console.log('CONTRADICT total=' + contraRows.length + ' printed_fail_exit_0=' + contraRows.filter((x) => x.kind === 'PRINTED_FAIL_EXIT_0').length + ' exit_fail_no_mark=' + contraRows.filter((x) => x.kind === 'EXIT_FAIL_NO_MARK').length);
for (const c of contraRows) console.log('CONTRADICT_ROW ' + c.kind + ' rc=' + c.rc + ' marks=' + c.marks + ' ' + c.file);
// 2026-12-22: قايمة الران تتولّد من الران نفسه (كانت في wt-base بس فملف الفرع ما اتكتبش)
if (process.env.BASELINE_OUT || process.env.CANDIDATE_OUT) {
  const outPath = process.env.BASELINE_OUT || process.env.CANDIDATE_OUT;
  const label = process.env.BASELINE_OUT ? 'baseline_sha' : 'candidate_sha';
  const sha = process.env.BASE_SHA || process.env.CAND_SHA || 'unknown';
  const badFiles = rows.filter((r) => !/^OK/.test(r)).map((r) => r.trim().split(/\s+/)[1]);
  fs.writeFileSync(outPath, '#' + label + '=' + sha + '\n# files_ran=' + rows.length + '\n# failed=' + badFiles.length + '\n' + badFiles.join('\n') + '\n');
  console.log('LIST_OUT ' + outPath + ' failed=' + badFiles.length + ' files=' + rows.length + ' sha=' + sha);
}

// (٣) صفر فحص = مفيش دليل. فشل صريح بدل «كله تمام».
if (checks === 0) {
  console.error('FAIL: لم يُشغَّل أي فحص — ' + files.length + ' ملف، كلهم SKIP أو بلا فحوص.');
  process.exit(1);
}
if (bad) process.exit(1);
// (٤) التخطّي بسبب شرط مش متحقق = تحذير، مش نجاح ومش فشل.
if (skipped) console.log('WARN: ' + skipped + ' ملف متخطّى (شرط مش متحقق) — مش فشل، بس مش دليل برضه.');
sweepDrills('end');
process.exit(0);
