'use strict';
// scripts/release-record.js — تسجيل نشرة في سجل الإصدارات (بند UJ-IT-7).
//
// كل نشرة = صف واحد. الأمر ده هو الخطوة الأخيرة في مسار النشر الموثق (docs/DEPLOY-RUNBOOK.md).
// بيكتب مباشرة في <DATA_DIR>/releases.jsonl — مش محتاج السيرفر شغّال ولا HTTP.
//
// الاستخدام:
//   node scripts/release-record.js --env=prod --commit=<sha> --base=<sha> \
//     --branch=release --files=7 --gates="gate-fast,parity" --approved="محمد" \
//     --result=ok --parity=ok --prod=<sha> --test=<sha> --release=<sha> --note="..."
//   node scripts/release-record.js --env=test --commit=<sha> --dry-run     # يعرض الصف من غير ما يكتب
//
// الخروج: 0 = اتسجل · 1 = اترفض (السبب مطبوع) · 2 = استخدام غلط
const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith('--' + n + '=')); return a === undefined ? d : a.slice(n.length + 3); };
const has = (n) => process.argv.includes('--' + n);

const data = arg('data', '');
if (data) process.env.DATA_DIR = data;

const R = require('../releases');

const commit = arg('commit', '');
if (!commit) { console.error('لازم --commit=<sha>'); process.exit(2); }

const row = {
  env: arg('env', ''),
  commit,
  base: arg('base', ''),
  branch: arg('branch', ''),
  files: arg('files', ''),
  gates: arg('gates', ''),
  approved_by: arg('approved', ''),
  result: arg('result', 'ok'),
  note: arg('note', ''),
  by: arg('by', process.env.DZ_ACTOR || 'release-record'),
  deployed_at: arg('deployed-at', ''),
};

const pv = arg('parity', '');
if (pv) {
  row.parity = {
    verdict: pv === 'ok' ? 'same' : pv === 'diff' ? 'differs' : pv === 'unknown' ? 'unknown' : pv,
    prod: arg('prod', ''),
    test: arg('test', ''),
    release: arg('release', ''),
    note: arg('parity-note', ''),
  };
}

if (has('dry-run')) {
  console.log(JSON.stringify({ dry_run: true, row, file: R.file() }, null, 1));
  process.exit(0);
}

const r = R.append(row);
if (!r.ok) { console.error('RELEASE_RECORD_REJECTED: ' + r.why); process.exit(1); }
console.log(JSON.stringify({ recorded: !r.duplicate, duplicate: !!r.duplicate, file: R.file(), row: r.row, total: r.total }, null, 1));
