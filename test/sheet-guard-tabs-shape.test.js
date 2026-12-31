'use strict';
// test/sheet-guard-tabs-shape.test.js — 2026-12-27 (أمر main):
//   الشيت-إكسبورت بقى يرجّع {tabs:{<تاب>:{fields,rows}}} بدل {values}/{rows}.
//   اللي بنثبته هنا: الحارس بيقرا الشكلين، والنتيجة **متطابقة** — الشكل القديم مش اتكسر،
//   والتاب الغلط بيرفض برسالة بتسمّي التابات اللي رجعت.
// التشغيل: node test/sheet-guard-tabs-shape.test.js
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-sg-tabs-'));
const fake = path.join(tmp, 'repo');
fs.mkdirSync(path.join(fake, 'test'), { recursive: true });
fs.writeFileSync(path.join(fake, 'server.js'), "'use strict';\n");
fs.writeFileSync(path.join(fake, 'test', 'pass.test.js'), "console.log('ok');\nprocess.exit(0);\n");
fs.writeFileSync(path.join(fake, 'test', 'fail.test.js'), "console.log('✗ فشل');\nprocess.exit(1);\n");

const rows = [
  { id: 'T-1', name: 'صف سليم', status: 'مقفول', evidence: 'test/pass.test.js أخضر', lastMove: '' },
  { id: 'T-2', name: 'دليل بيسمّي كود', status: 'مقفول', evidence: 'server.js', lastMove: '' },
  { id: 'T-3', name: 'تيست فاشل', status: 'مقفول', evidence: 'test/fail.test.js', lastMove: '' },
  { id: 'T-4', name: 'دليل فاضي', status: 'شغال', evidence: '', lastMove: '' }
];
const TAB = 'بنود الكود';
const fields = [
  { k: 'section', l: 'القسم' }, { k: 'name', l: 'البند' }, { k: 'id', l: 'المعرّف' },
  { k: 'evidence', l: 'الدليل' }, { k: 'ownerSection', l: 'القسم المسؤول' },
  { k: 'status', l: 'الحالة التنفيذية' }, { k: 'owner', l: 'الوكيل المسؤول' },
  { k: 'lastMove', l: 'آخر حركة' }
];

const oldSnap = path.join(tmp, 'old.json');
const newSnap = path.join(tmp, 'new.json');
const badSnap = path.join(tmp, 'bad.json');
fs.writeFileSync(oldSnap, JSON.stringify({ spreadsheet_id: 'test', tab: TAB, rows }));
fs.writeFileSync(newSnap, JSON.stringify({ generated_at: '2026-12-27T00:00:00Z', today: '2026-12-27', tabs: { [TAB]: { title: 'بنود الكود', fields, rows } } }));
fs.writeFileSync(badSnap, JSON.stringify({ tabs: { operations: { fields: [{ k: 'code', l: 'الكود' }], rows: [['x']] } } }));

const run = (snap, extra) => spawnSync(process.execPath, [GUARD, '--from-json', snap, '--repo', fake, '--json', ...(extra || [])], { cwd: fake, encoding: 'utf8', timeout: 120000, env: { ...process.env, NODE_ENV: 'test' } });

const outOld = path.join(tmp, 'old-report.json');
const outNew = path.join(tmp, 'new-report.json');
const rOld = run(oldSnap, ['--out', outOld, '--run-tests']);
const rNew = run(newSnap, ['--out', outNew, '--run-tests']);
ok(rOld.status === 0, 'الشكل القديم {rows} لسه بيعدي (rc=0)', { rc: rOld.status, err: (rOld.stderr || '').slice(0, 200) });
ok(rNew.status === 0, 'الشكل الجديد {tabs} بيعدي (rc=0)', { rc: rNew.status, err: (rNew.stderr || '').slice(0, 200) });

const read = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return {}; } };
const o = read(outOld), n = read(outNew);
ok(o.counts && o.counts.rows === rows.length, 'الشكل القديم قرا كل الصفوف', o.counts);
ok(n.counts && n.counts.rows === rows.length, 'الشكل الجديد قرا كل الصفوف', n.counts);
const ids = (rep) => (rep.failures || []).map((f) => f.id).sort();
ok(JSON.stringify(ids(o)) === JSON.stringify(ids(n)), 'نفس الصفوف الفاشلة بالظبط في الشكلين', { old: ids(o), new: ids(n) });
ok(ids(n).includes('T-2') && ids(n).includes('T-3'), 'الشكل الجديد بيفشل دليل الكود والتيست الفاشل', ids(n));
ok(!ids(n).includes('T-1'), 'الشكل الجديد بيسيب الصف السليم', ids(n));

const rBad = run(badSnap);
ok(rBad.status !== 0, 'تاب مش موجود → فشل (مش نجاح صامت)', { rc: rBad.status });
ok(String(rBad.stderr || '').includes('operations') || String(rBad.stdout || '').includes('operations'), 'رسالة الرفض بتسمّي التابات اللي رجعت', (rBad.stderr || rBad.stdout || '').slice(-200));

console.log('تيستات شكل رد الحارس: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
