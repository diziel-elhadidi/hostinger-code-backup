#!/usr/bin/env node
'use strict';
// scripts/gate-verdict.js — 2026-12-27 (أمر main، قاعدة محمد ١ «عدّاد واحد»):
// البوابة تقرا حكم العدّاد الرسمي (tools/test-verdict.mjs) من عمود verdict، مش من نص اللوج.
//
// السياسة (أمر main ٢٧/١٢/٢٠٢٦ ١٠:١٠ص + شروط محمد ١٠:١١ص):
//   PASS          ⇒ تعدّي
//   PASS-BY-EXIT  ⇒ تعدّي، والعدد بيطلع في اللوج (مقاس بأقل دليل — لازم ينزل مع الوقت)
//   EMPTY-PASS    ⇒ توقف (صفر فحوص مش نجاح)
//   FAIL · CRASH · SKIP · INVALID · أي قيمة تانية · عمود ناقص ⇒ توقف
// البوابة اللي بتعدّي على ملف مش متقاس هي نفس البوابة اللي ضحكت علينا.
const fs = require('node:fs');
function die(msg) { console.log(msg); process.exit(2); }
const a = process.argv.slice(2);
let tsv = '';
for (let i = 0; i < a.length; i++) if (a[i] === '--tsv') tsv = a[i + 1] || '';
if (!tsv) die('GATE_VERDICT_NO_TSV — مفيش --tsv، مفيش حكم');
if (!fs.existsSync(tsv)) die('GATE_VERDICT_TSV_MISSING ' + tsv);
const lines = fs.readFileSync(tsv, 'utf8').split('\n')
  .filter((l) => l.trim() !== '' && l.indexOf('\t') >= 0 && !/^#/.test(l) && !/^TOTALS\b/.test(l));
if (!lines.length) die('GATE_VERDICT_TSV_EMPTY ' + tsv);
const head = lines[0].split('\t').map((s) => s.trim().toLowerCase());
const vIdx = head.indexOf('verdict');
const fIdx = head.indexOf('file');
if (vIdx < 0) die('GATE_VERDICT_NO_COLUMN — سطر الرأس مفيهوش عمود verdict: ' + lines[0].slice(0, 120));
const rows = lines.slice(1).map((l) => l.split('\t'));
const okVerdicts = { PASS: 1, 'PASS-BY-EXIT': 1 };
const pass = [];
const buckets = { 'PASS-BY-EXIT': [], 'EMPTY-PASS': [], FAIL: [], CRASH: [], SKIP: [], INVALID: [], UNKNOWN: [] };
for (const r of rows) {
  const f = (r[fIdx >= 0 ? fIdx : 0] || '').trim();
  const v = (r[vIdx] || '').trim().toUpperCase();
  if (okVerdicts[v]) { pass.push(f); if (v === 'PASS-BY-EXIT') buckets['PASS-BY-EXIT'].push(f); continue; }
  if (Object.prototype.hasOwnProperty.call(buckets, v)) buckets[v].push(f);
  else buckets.UNKNOWN.push(f + ' (حكم غير معروف: ' + (v || '<فاضي>') + ')');
}
const bad = buckets['EMPTY-PASS'].length + buckets.FAIL.length + buckets.CRASH.length +
  buckets.SKIP.length + buckets.INVALID.length + buckets.UNKNOWN.length;
console.log('GATE_VERDICT rows=' + rows.length + ' pass=' + pass.length +
  ' pass_by_exit=' + buckets['PASS-BY-EXIT'].length + ' empty_pass=' + buckets['EMPTY-PASS'].length +
  ' fail=' + buckets.FAIL.length + ' crash=' + buckets.CRASH.length +
  ' skip=' + buckets.SKIP.length + ' invalid=' + buckets.INVALID.length + ' unknown=' + buckets.UNKNOWN.length);
const show = (label, arr, why) => {
  if (!arr.length) return;
  console.log('  ' + label + ' ' + arr.length + ' — ' + why);
  for (const f of arr.slice(0, 15)) console.log('    ' + f);
  if (arr.length > 15) console.log('    … و' + (arr.length - 15) + ' كمان');
};
show('PASS-BY-EXIT', buckets['PASS-BY-EXIT'], 'خرج ٠ بلا سطر ملخص — مقاس بأقل دليل، بيتعدّى وبيتحسب');
show('EMPTY-PASS', buckets['EMPTY-PASS'], 'صفر فحوص — مش نجاح');
show('FAIL', buckets.FAIL, 'فشل مؤكد');
show('CRASH', buckets.CRASH, 'انهيار/تايم أوت/exit 2 بلا SKIP');
show('SKIP', buckets.SKIP, 'تخطي — البوابة ما بتعدّيش على تخطي');
show('INVALID', buckets.INVALID, 'تناقض في الحكم — مش متقاس');
show('UNKNOWN', buckets.UNKNOWN, 'حكم مش مفهوم');
if (bad) { console.log('GATE_VERDICT_RESULT BLOCK — ' + bad + ' ملف مش PASS من ' + rows.length); process.exit(1); }
console.log('GATE_VERDICT_RESULT PASS — ' + rows.length + ' ملف (منهم ' + buckets['PASS-BY-EXIT'].length + ' PASS-BY-EXIT)');
process.exit(0);
