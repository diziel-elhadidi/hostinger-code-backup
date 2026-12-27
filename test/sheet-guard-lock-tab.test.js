'use strict';
// 2026-12-27 (أمر محمد): حارس الشيت لازم يقرا تاب «المطلوب للقفل» في شيت الأوامر
// 1n6TMEGq_XCJ0qI8HCYBqN1Utkz7msZbIZWJKsxFuNbM — ويرفض أي مصدر تاني.
// الحارس اللي بيطلع أخضر على مصدر غلط أخطر من حارس مش موجود.
//   node test/sheet-guard-lock-tab.test.js
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const GUARD = path.join(ROOT, 'tools', 'sheet-guard', 'guard.mjs');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'sheet-guard', 'config.json'), 'utf8'));

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const skipped = (l, x) => console.log('SKIPPED ' + l + (x ? ' — ' + x : ''));

ok(CFG.spreadsheetId === '1n6TMEGq_XCJ0qI8HCYBqN1Utkz7msZbIZWJKsxFuNbM', 'الإعداد موجّه لشيت الأوامر', String(CFG.spreadsheetId));
ok(String(CFG.tab || '').trim() === 'المطلوب للقفل', 'الإعداد موجّه لتاب «المطلوب للقفل»', String(CFG.tab));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-lock-'));
const FIELDS = [{ k: 'id', l: 'المعرّف' }, { k: 'name', l: 'البند' }, { k: 'evidence', l: 'الدليل' }, { k: 'status', l: 'الحالة التنفيذية' }];
const run = (args) => spawnSync(process.execPath, [GUARD].concat(args).concat(['--repo', ROOT]), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// (أ) شكل رد السيرفر الجديد {tabs:{…, rows:{…}}} — لازم يتقرا
const good = path.join(tmp, 'good.json');
fs.writeFileSync(good, JSON.stringify({
  generated_at: 'x', today: 'y',
  tabs: {
    'المطلوب للقفل': {
      title: 'المطلوب للقفل', fields: FIELDS,
      rows: {
        '0': { 0: 'L-1', 1: 'بند أول', 2: 'test/a.test.js', 3: 'لم يبدأ' },
        '1': { 0: 'L-2', 1: 'بند تاني', 2: 'test/b.test.js', 3: 'شغال' }
      }
    }
  }
}));
const r1 = run(['--from-json', good, '--strict', '--json']);
let rep = null; try { rep = JSON.parse(r1.stdout); } catch (e) { rep = null; }
ok(r1.status === 0, 'شكل {tabs:{…rows:{…}}} بيتقرا والتاب الصح بيعدّي', (r1.stderr || '').slice(0, 180));
ok(!!(rep && rep.counts && rep.counts.rows === 2), 'صفوف التاب اتقرأت (٢)', rep && rep.counts ? String(rep.counts.rows) : 'مفيش تقرير');
ok(!!(rep && rep.sheet && rep.sheet.source_tab === 'المطلوب للقفل'), 'التقرير بيثبت إن المصدر هو التاب الصح', rep && rep.sheet ? String(rep.sheet.source_tab) : 'مفيش تقرير');

// (ب) مصدر فيه تابات بس مش التاب المطلوب — لازم يفشل صريح
const wrong = path.join(tmp, 'wrong.json');
fs.writeFileSync(wrong, JSON.stringify({
  tabs: { employees: { title: 'الموظفين', fields: FIELDS, rows: { '0': { 0: 'E-1', 1: 'x', 2: 'test/a.test.js', 3: 'لم يبدأ' } } } }
}));
const r2 = run(['--from-json', wrong, '--strict', '--json']);
ok(r2.status !== 0, 'مصدر فيه تاب تاني = فشل صريح مش عدّي', 'status=' + r2.status);
ok(/مش فيه تاب/.test(String(r2.stderr || '')), 'الرسالة بتقول التاب المطلوب مش موجود', String(r2.stderr || '').slice(0, 160));

// (ج) المصدر المؤقت اللي على السيرفر (تصدير جداول الداشبورد) — لازم يترفض
if (process.env.SHEET_SYNC_URL) {
  const r3 = run(['--url', process.env.SHEET_SYNC_URL, '--header', 'X-Sync-Key: ' + (process.env.SHEET_SYNC_KEY || ''), '--strict', '--json']);
  ok(r3.status !== 0, 'المصدر المؤقت (تصدير الداشبورد) مرفوض صريح', 'status=' + r3.status + ' · ' + String(r3.stderr || '').slice(0, 140));
} else {
  skipped('فحص المصدر المؤقت', 'SHEET_SYNC_URL مش مضبوط');
}

// (د) القراءة الحقيقية للشيت — محتاجة مفتاح Google + الشيت متشارك للقراءة
if (process.env.SHEET_API_KEY) {
  const r4 = run(['--strict', '--json']);
  let rr = null; try { rr = JSON.parse(r4.stdout); } catch (e) { rr = null; }
  const n = rr && rr.counts ? rr.counts.rows : 0;
  ok(n >= 2487, 'تاب «المطلوب للقفل» بيرجّع ٢٤٨٧ صف على الأقل', 'rows=' + n + ' · ' + String(r4.stderr || '').slice(0, 140));
} else {
  skipped('قراءة تاب «المطلوب للقفل» من الشيت', 'SHEET_API_KEY مش موجود — محتاج مفتاح والشيت متشارك للقراءة (قرار محمد)');
}

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK — الحارس بيرفض المصادر الغلط صريح' + (process.env.SHEET_API_KEY ? ' وبيقرا التاب الصح' : ' (القراءة الحقيقية SKIPPED)'));
