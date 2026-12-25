'use strict';
// ops/textfix.js — تصحيح نصوص «فحص الحروف» من الشيت: بيطابق النص الحالي بالحرف على السطر المذكور.
// المدخل: JSON على stdin = [{file,line,old,new}]  ·  المخرج: /tmp/textfix-report.json
const fs = require('fs'), path = require('path');
const chunks = [];
process.stdin.on('data', (d) => chunks.push(d)).on('end', () => {
  // ٢٥ ديسمبر: مدخل فاضي (أو require للملف من غير stdin) كان بيرمي SyntaxError عند التحميل.
  // الفحص بيقيس السلوك: مدخل فاضي ⇒ مفيش شغل، تقرير فاضي، وكود خروج ٠ — مش انفجار.
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  let items;
  if (!raw) {
    fs.writeFileSync('/tmp/textfix-report.json', JSON.stringify({ applied: [], mismatch: [], files: {}, note: 'مدخل فاضي — مفيش حاجة تتعمل' }, null, 1));
    console.log('APPLIED=0 MISMATCH=0 (مدخل فاضي)');
    return;
  }
  try { items = JSON.parse(raw); }
  catch (e) {
    fs.writeFileSync('/tmp/textfix-report.json', JSON.stringify({ applied: [], mismatch: [], files: {}, error: 'JSON غير صالح: ' + String((e && e.message) || e).slice(0, 160) }, null, 1));
    console.log('APPLIED=0 MISMATCH=0 (JSON غير صالح — شوف /tmp/textfix-report.json)');
    process.exitCode = 2;
    return;
  }
  if (!Array.isArray(items)) { items = []; }
  const root = path.resolve(__dirname, '..');
  const res = { applied: [], mismatch: [], files: {} };
  for (const it of items) {
    const p = path.join(root, it.file);
    if (!fs.existsSync(p)) { res.mismatch.push({ file: it.file, line: it.line, why: 'الملف غير موجود' }); continue; }
    const src = fs.readFileSync(p, 'utf8');
    const lines = src.split('\n');
    const want = Number(it.line) - 1;
    let target = -1;
    if (want >= 0 && want < lines.length && lines[want].includes(it.old)) target = want;
    else { for (let i = 0; i < lines.length; i++) { if (lines[i].includes(it.old)) { target = i; break; } } }
    if (target < 0) { res.mismatch.push({ file: it.file, line: it.line, why: 'النص غير موجود بالحرف' }); continue; }
    if (lines[target].includes(it.new)) { res.mismatch.push({ file: it.file, line: it.line, why: 'النص الصح موجود بالفعل' }); continue; }
    lines[target] = lines[target].replace(it.old, it.new);
    fs.writeFileSync(p, lines.join('\n'));
    res.applied.push({ file: it.file, sheet_line: it.line, file_line: target + 1 });
    res.files[it.file] = (res.files[it.file] || 0) + 1;
  }
  fs.writeFileSync('/tmp/textfix-report.json', JSON.stringify(res, null, 1));
  console.log('APPLIED=' + res.applied.length + ' MISMATCH=' + res.mismatch.length);
  console.log('FILES=' + JSON.stringify(res.files));
  for (const m of res.mismatch.slice(0, 12)) console.log('MISS ' + m.file + ':' + m.line + ' — ' + m.why);
});
