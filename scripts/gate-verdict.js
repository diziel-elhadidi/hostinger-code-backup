#!/usr/bin/env node
'use strict';
// scripts/gate-verdict.js — 2026-12-27 (أمر main، قاعدة محمد ١ «عدّاد واحد»):
// البوابة تقرا حكم العدّاد الرسمي (tools/test-verdict.mjs) من عمود verdict، مش من نص اللوج.
// PASS = عدّى · FAIL/CRASH/INVALID = توقف · SKIP = توقف (التخطي مش دليل — أمر محمد 25/12/2026).
// مفيش ملف أحكام أو مفيش عمود verdict = توقف (fail closed). البوابة اللي بتعدّي على ملف مش متقاس
// هي نفس البوابة اللي ضحكت علينا.
const fs = require('node:fs');
function die(msg) { console.log(msg); process.exit(2); }
const a = process.argv.slice(2);
let tsv = '';
for (let i = 0; i < a.length; i++) if (a[i] === '--tsv') tsv = a[i + 1] || '';
if (!tsv) die('GATE_VERDICT_NO_TSV — مفيش --tsv، مفيش حكم');
if (!fs.existsSync(tsv)) die('GATE_VERDICT_TSV_MISSING ' + tsv);
const lines = fs.readFileSync(tsv, 'utf8').split('\n').filter((l) => l.trim() !== '');
if (!lines.length) die('GATE_VERDICT_TSV_EMPTY ' + tsv);
const head = lines[0].split('\t').map((s) => s.trim().toLowerCase());
const vIdx = head.indexOf('verdict');
const fIdx = head.indexOf('file');
if (vIdx < 0) die('GATE_VERDICT_NO_COLUMN — سطر الرأس مفيهوش عمود verdict: ' + lines[0].slice(0, 120));
const rows = lines.slice(1).map((l) => l.split('\t'));
const pass = [];
const stop = { FAIL: [], CRASH: [], INVALID: [], SKIP: [], UNKNOWN: [] };
for (const r of rows) {
  const f = (r[fIdx >= 0 ? fIdx : 0] || '').trim();
  const v = (r[vIdx] || '').trim().toUpperCase();
  if (v === 'PASS') { pass.push(f); continue; }
  if (Object.prototype.hasOwnProperty.call(stop, v)) stop[v].push(f);
  else stop.UNKNOWN.push(f + ' (حكم غير معروف: ' + (v || '<فاضي>') + ')');
}
const bad = stop.FAIL.length + stop.CRASH.length + stop.INVALID.length + stop.SKIP.length + stop.UNKNOWN.length;
console.log('GATE_VERDICT rows=' + rows.length + ' pass=' + pass.length + ' fail=' + stop.FAIL.length +
  ' crash=' + stop.CRASH.length + ' invalid=' + stop.INVALID.length + ' skip=' + stop.SKIP.length + ' unknown=' + stop.UNKNOWN.length);
const show = (label, arr, why) => {
  if (!arr.length) return;
  console.log('  ' + label + ' ' + arr.length + ' — ' + why);
  for (const f of arr.slice(0, 15)) console.log('    ' + f);
  if (arr.length > 15) console.log('    … و' + (arr.length - 15) + ' كمان');
};
show('FAIL', stop.FAIL, 'فشل مؤكد');
show('CRASH', stop.CRASH, 'انهيار/تايم أوت');
show('INVALID', stop.INVALID, 'ملخص مش منظم أو متعارض — مش متقاس، ومش بيتعدّى');
show('SKIP', stop.SKIP, 'تخطي — البوابة ما بتعدّيش على تخطي');
show('UNKNOWN', stop.UNKNOWN, 'حكم مش مفهوم');
if (bad) { console.log('GATE_VERDICT_RESULT BLOCK — ' + bad + ' ملف مش PASS من ' + rows.length); process.exit(1); }
console.log('GATE_VERDICT_RESULT PASS — كل ال' + rows.length + ' ملف حكمهم PASS');
process.exit(0);
