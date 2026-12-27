'use strict';
// 2026-12-27 (أمر محمد): حارس الشيت لازم يقرا تاب «المطلوب للقفل» في شيت الأوامر
// 1n6TMEGq_XCJ0qI8HCYBqN1Utkz7msZbIZWJKsxFuNbM — بالأعمدة الـ١٤ بتاعته — ويرفض أي
// مصدر تاني أو ترويسة متغيّرة. الحارس اللي بيطلع أخضر على مصدر غلط أخطر من حارس مش موجود.
//   node test/sheet-guard-lock-tab.test.js
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const GUARD = path.join(ROOT, 'tools', 'sheet-guard', 'guard.mjs');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'sheet-guard', 'config.json'), 'utf8'));

const HEADER = [
  'الكود',
  'المطلوب للقفل (كلود ٢٥ ديسمبر)',
  'الدليل (قياس كلود ٢٥ ديسمبر على 1f53202d)',
  'السبب',
  'يعمل إيه (توثيق مانع — كلود ٢٦ ديسمبر)',
  'نوع المستخدم',
  'مكان الكود على 64f7cf41',
  'الحالة بالقياس',
  'الدليل',
  'الناقص للقفل',
  'ملخص (معادلات)',
  'فاضي (خلايا العدّاد K2:L32)',
  'خلاف مع عمود I في القايمة الرئيسية (موانع)',
  'يمنع الإطلاق؟'
];

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const skipped = (l, x) => console.log('SKIPPED ' + l + (x ? ' — ' + x : ''));

ok(CFG.spreadsheetId === '1n6TMEGq_XCJ0qI8HCYBqN1Utkz7msZbIZWJKsxFuNbM', 'الإعداد موجّه لشيت الأوامر', String(CFG.spreadsheetId));
ok(String(CFG.tab || '').trim() === 'المطلوب للقفل', 'الإعداد موجّه لتاب «المطلوب للقفل»', String(CFG.tab));
ok(JSON.stringify(CFG.expectedHeader) === JSON.stringify(HEADER), 'الإعداد فيه الترويسة الـ١٤ بالحرف', String((CFG.expectedHeader || []).length) + ' عمود');
ok(String(CFG.columnHeaders.status[0]) === 'الحالة بالقياس' && String(CFG.columnHeaders.evidence[0]) === 'الدليل' && String(CFG.columnHeaders.id[0]) === 'الكود', 'الحالة = H · الدليل = I · الكود = A');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-lock-'));
const row = (id, lock, status, evidence) => [id, lock, 'قياس كلود', 'سبب', 'توثيق', 'عميل', 'server.js:10', status, evidence, '', '', '', '', 'لا'];
const run = (args) => spawnSync(process.execPath, [GUARD].concat(args).concat(['--repo', ROOT]), { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// (أ) شكل رد السيرفر {tabs:{…, rows:{…}}} + الترويسة الصح — لازم يتقرا
const good = path.join(tmp, 'good.json');
fs.writeFileSync(good, JSON.stringify({
  generated_at: 'x', today: 'y',
  tabs: {
    'المطلوب للقفل': {
      title: 'المطلوب للقفل',
      fields: HEADER.map((l, i) => ({ k: 'c' + i, l })),
      rows: {
        '0': row('L-1', 'مقفول', 'لم يبدأ', 'test/a.test.js'),
        '1': row('L-2', 'مفتوح', 'شغال', 'test/b.test.js')
      }
    }
  }
}));
const r1 = run(['--from-json', good, '--strict', '--json']);
let rep = null; try { rep = JSON.parse(r1.stdout); } catch (e) { rep = null; }
ok(r1.status === 0, 'شكل {tabs:{…rows:{…}}} بيتقرا والتاب الصح بيعدّي', (r1.stderr || '').slice(0, 180));
ok(!!(rep && rep.counts && rep.counts.rows === 2), 'صفوف التاب اتقرأت (٢)', rep && rep.counts ? String(rep.counts.rows) : 'مفيش تقرير');
ok(!!(rep && rep.sheet && rep.sheet.source_tab === 'المطلوب للقفل'), 'التقرير بيثبت إن المصدر هو التاب الصح', rep && rep.sheet ? String(rep.sheet.source_tab) : 'مفيش تقرير');

// (ب) نفس التاب بس الترويسة اتغيّرت — لازم يفشل برسالة واضحة
const badHeader = path.join(tmp, 'badheader.json');
const H2 = HEADER.slice();
H2[7] = 'الحالة';                 // H اتغيّر من «الحالة بالقياس»
fs.writeFileSync(badHeader, JSON.stringify({
  tabs: { 'المطلوب للقفل': { title: 'المطلوب للقفل', fields: H2.map((l, i) => ({ k: 'c' + i, l })), rows: { '0': row('L-1', 'مقفول', 'لم يبدأ', 'test/a.test.js') } } }
}));
const r2 = run(['--from-json', badHeader, '--strict', '--json']);
ok(r2.status !== 0, 'ترويسة متغيّرة = فشل مش عدّي', 'status=' + r2.status);
ok(/اتغيّرت/.test(String(r2.stderr || '')), 'الرسالة بتقول الترويسة اتغيّرت', String(r2.stderr || '').slice(0, 160));

// (ج) مصدر فيه تابات بس مش التاب المطلوب — لازم يفشل صريح
const wrong = path.join(tmp, 'wrong.json');
fs.writeFileSync(wrong, JSON.stringify({
  tabs: { employees: { title: 'الموظفين', fields: HEADER.map((l, i) => ({ k: 'c' + i, l })), rows: { '0': row('E-1', 'x', 'لم يبدأ', 'test/a.test.js') } } }
}));
const r3 = run(['--from-json', wrong, '--strict', '--json']);
ok(r3.status !== 0, 'مصدر فيه تاب تاني = فشل صريح مش عدّي', 'status=' + r3.status);
ok(/مش فيه تاب/.test(String(r3.stderr || '')), 'الرسالة بتقول التاب المطلوب مش موجود', String(r3.stderr || '').slice(0, 160));

// (د) المصدر المؤقت اللي على السيرفر (تصدير جداول الداشبورد) — لازم يترفض
if (process.env.SHEET_SYNC_URL) {
  const r4 = run(['--url', process.env.SHEET_SYNC_URL, '--header', 'X-Sync-Key: ' + (process.env.SHEET_SYNC_KEY || ''), '--strict', '--json']);
  ok(r4.status !== 0, 'المصدر المؤقت (تصدير الداشبورد) مرفوض صريح', 'status=' + r4.status + ' · ' + String(r4.stderr || '').slice(0, 140));
} else {
  skipped('فحص المصدر المؤقت', 'SHEET_SYNC_URL مش مضبوط');
}

// (هـ) القراءة الحقيقية للشيت — محتاجة مفتاح Google + الشيت متشارك للقراءة
if (process.env.SHEET_API_KEY) {
  const r5 = run(['--strict', '--json']);
  let rr = null; try { rr = JSON.parse(r5.stdout); } catch (e) { rr = null; }
  const n = rr && rr.counts ? rr.counts.rows : 0;
  ok(n >= 2487, 'تاب «المطلوب للقفل» بيرجّع ٢٤٨٧ صف على الأقل', 'rows=' + n + ' · ' + String(r5.stderr || '').slice(0, 140));
} else {
  skipped('قراءة تاب «المطلوب للقفل» من الشيت', 'SHEET_API_KEY مش موجود — محتاج مفتاح والشيت متشارك للقراءة (قرار محمد)');
}

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK — الحارس بيقرا الأعمدة الصح وبيرفض المصادر/الترويسات الغلط' + (process.env.SHEET_API_KEY ? ' وبيقرا الشيت' : ' (القراءة الحقيقية SKIPPED)'));
