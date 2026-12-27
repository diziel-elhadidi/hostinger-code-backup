'use strict';
// test/sheet-guard.test.js — بند UJ-CI-03: الحارس على الشيت نفسه لازم يكون محروس.
//   اللي بنثبته هنا: حارس الشيت (tools/sheet-guard/guard.mjs) بيفشل الصفوف اللي دليلها
//   كلام/كود مش تيست، وبيفشل التيست المش موجود/الفاشل/المحجوب، وبيفشل الحالة اللي بره
//   القايمة السبعة، وبيفشل «مستبعد/موقوف» بلا سبب — وبيعدّي الصف السليم.
// التشغيل: node test/sheet-guard.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
  else { pass++; console.log('ok ' + l); }
};

const REPO = path.join(__dirname, '..');
const GUARD = path.join(REPO, 'tools', 'sheet-guard', 'guard.mjs');

ok(fs.existsSync(GUARD), 'حارس الشيت موجود: tools/sheet-guard/guard.mjs');
ok(fs.existsSync(path.join(REPO, 'tools', 'sheet-guard', 'config.json')), 'ملف الإعدادات موجود');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-sheet-guard-'));
const fake = path.join(tmp, 'repo');
fs.mkdirSync(path.join(fake, 'test'), { recursive: true });
fs.writeFileSync(path.join(fake, 'server.js'), "'use strict';\n");
fs.writeFileSync(path.join(fake, 'test', 'pass.test.js'), "console.log('ok التيست شغال');\nprocess.exit(0);\n");
fs.writeFileSync(path.join(fake, 'test', 'fail.test.js'), "console.log('✗ التيست فاشل');\nprocess.exit(1);\n");
fs.writeFileSync(path.join(fake, 'test', 'skip.test.js'), "console.log('SKIP: محتاج حاجة مش موجودة');\nprocess.exit(0);\n");
fs.writeFileSync(path.join(fake, 'test', 'shell.test.sh'), '#!/bin/bash\necho "PASS التيست شغال"\nexit 0\n');

const rows = [
  { id: 'G-1', name: 'صف سليم', status: 'مقفول', evidence: 'تيست test/pass.test.js أخضر', lastMove: '' },
  { id: 'G-2', name: 'بلا دليل', status: 'مقفول', evidence: '', lastMove: '' },
  { id: 'G-3', name: 'دليل كود مش تيست', status: 'على برود', evidence: 'server.js:1883 + meta.js — الصفحة بتفتح', lastMove: '' },
  { id: 'G-4', name: 'تيست مش موجود', status: 'مرفوع على فرع', evidence: 'test/ghost.test.js', lastMove: '' },
  { id: 'G-5', name: 'تيست فاشل', status: 'مقفول', evidence: 'test/fail.test.js', lastMove: '' },
  { id: 'G-6', name: 'تيست محجوب', status: 'مقفول', evidence: 'test/skip.test.js', lastMove: '' },
  { id: 'G-7', name: 'ادعاء إنجاز بصيغة مش في جدول المرادفات', status: 'مقفول نهائي', evidence: 'test/pass.test.js', lastMove: '' },
  { id: 'G-8', name: 'مستبعد بلا سبب', status: 'مستبعد', evidence: '', lastMove: '' },
  { id: 'G-9', name: 'مستبعد بسبب مكتوب', status: 'مستبعد', evidence: '', lastMove: 'قرار محمد ١٩/١٢: البند اتلغى لعدم الحاجة' },
  { id: 'G-10', name: 'شغال مش متقدم', status: 'شغال', evidence: '', lastMove: '' },
  { id: 'G-11', name: 'تيست شل', status: 'مقفول', evidence: 'test/shell.test.sh أخضر', lastMove: '' },
  { id: 'G-12', name: 'صف مفتوح بحالة مش معروفة ومش ادعاء', status: 'قيد المراجعة', evidence: '', lastMove: '' }
];

const snap = path.join(tmp, 'snap.json');
fs.writeFileSync(snap, JSON.stringify({ spreadsheet_id: 'test', tab: 'بنود الكود', rows }, null, 1));
const out = path.join(tmp, 'report.json');

const run = (args) => spawnSync(process.execPath, [GUARD, ...args], {
  cwd: fake, encoding: 'utf8', timeout: 120000, env: { ...process.env, NODE_ENV: 'test' }
});

const base = ['--from-json', snap, '--repo', fake, '--out', out, '--json'];

const warn = run([...base, '--run-tests']);
ok(warn.status === 0, 'الوضع التحذيري بيرجع 0 حتى مع فشل صفوف', { rc: warn.status, err: (warn.stderr || '').slice(0, 300) });
ok(fs.existsSync(out), 'تقرير JSON اتكتب');

let rep = {};
try { rep = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) { ok(false, 'تقرير JSON مقروء', String(e)); }

const ids = (code) => (rep.failures || []).filter((f) => (f.reasons || []).some((r) => r.code === code)).map((f) => f.id);
ok(rep.counts && rep.counts.rows === rows.length, 'كل الصفوف اتقرت', rep.counts);
ok((rep.counts.byReason || {}).no_evidence === 1, 'دليل فاضي → no_evidence', rep.counts.byReason);
ok(ids('no_commit_ref').includes('G-3'), 'صف «على برود» بدليل بلا كوميت → فشل (G-3)', ids('no_commit_ref'));
ok(ids('test_missing').includes('G-4'), 'تيست مذكور ومش موجود → فشل (G-4)', ids('test_missing'));
ok(ids('test_failed').includes('G-5'), 'تيست فاشل → فشل الصف (G-5)', ids('test_failed'));
ok(ids('test_skipped').includes('G-6'), 'تيست محجوب → فشل الصف (G-6)', ids('test_skipped'));
ok(ids('status_unknown').includes('G-7'), 'حالة بره القايمة السبعة → فشل (G-7)', ids('status_unknown'));
ok(ids('reason_missing').includes('G-8'), 'مستبعد بلا سبب → فشل (G-8)', ids('reason_missing'));
ok(!(rep.failures || []).some((f) => f.id === 'G-9'), 'مستبعد بسبب مكتوب → مش فاشل (G-9)');
ok(!(rep.failures || []).some((f) => f.id === 'G-10'), '«شغال» مش محتاج دليل (G-10)');
ok((rep.passes || []).some((p) => p.id === 'G-1'), 'الصف السليم عدّى (G-1)', rep.counts);
ok((rep.passes || []).some((p) => p.id === 'G-9'), 'المستبعد بسبب عدّى (G-9)');
ok(rep.counts.fail === 7, 'عدد الفاشل بالظبط 7', rep.counts.fail);
ok(!(rep.failures || []).some((f) => f.id === 'G-12'), 'صف مفتوح بحالة مش من القايمة مش في الفشل (سكوب الحارس على ادعاء الإنجاز)', (rep.failures || []).map((f) => f.id));
ok(rep.counts.openSkipped === 1, 'عدد الحالات المش معروفة بيتطبع (openSkipped=1)', rep.counts);
ok((rep.passes || []).some((p) => p.id === 'G-11'), 'تيست شل (.test.sh) بيتشغل بالـbash ويعدّي (G-11)', rep.counts);

const strict = run(['--from-json', snap, '--repo', fake, '--strict', '--json']);
ok(strict.status === 1, 'الوضع الصارم بيرجع 1 مع الفشل', { rc: strict.status });

// لقطة كلها سليمة → صفر فشل و rc=0 مع --strict
const clean = path.join(tmp, 'clean.json');
fs.writeFileSync(clean, JSON.stringify({ rows: [rows[0], rows[8]] }, null, 1));
const cleanRun = run(['--from-json', clean, '--repo', fake, '--run-tests', '--strict', '--json']);
ok(cleanRun.status === 0, 'لقطة سليمة + صارم → 0', { rc: cleanRun.status, out: (cleanRun.stdout || '').slice(-300) });

// مفيش مفتاح ومفيش مصدر → خطأ استخدام (2) ورسالة واضحة
const noKey = spawnSync(process.execPath, [GUARD, '--repo', fake], {
  cwd: fake, encoding: 'utf8', timeout: 60000,
  env: { ...process.env, SHEET_API_KEY: '', GOOGLE_SHEETS_API_KEY: '', SHEETS_API_KEY: '' }
});
ok(noKey.status === 2, 'بلا مفتاح وبلا لقطة → خروج 2', { rc: noKey.status, err: (noKey.stderr || '').slice(0, 200) });

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* لا شيء */ }

console.log('تيستات حارس الشيت: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
