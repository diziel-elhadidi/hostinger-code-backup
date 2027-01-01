'use strict';
// TRIP-ROW-ON-FAILED-GATE (٣٠/١٢/٢٠٢٦): بوابة بيانات مالك العربية كانت بتتنفّذ **بعد** ما الصف يتكتب،
//   فمحاولة فاشلة سابت صفوف وهمية (OP-2026-130066/067: الرد ٤٠٠ والصف موجود).
//   الإصلاح: الفحص بيتنفّذ **قبل** الكتابة، فالفشل ما بيسيبش أثر.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const preIdx = src.indexOf('TRIP-ROW-ON-FAILED-GATE');
  const insertIdx = src.indexOf("const code = D.tx(() => { if (ntl) out.trailer = D.insert('trailers', ntl, u.username);");
  ok(preIdx > 0, '١) الفحص القبلي موجود ومعلَّم بالبند');
  ok(insertIdx > 0 && preIdx < insertIdx, '٢) الفحص بيسبق الكتابة (قبل D.tx/D.insert)');
  const preBlock = src.slice(preIdx, insertIdx);
  ok(/_ogPre/.test(preBlock) && /ownergate'\)\.checkTruck/.test(preBlock), '٣) الفحص بيستخدم ownergate.checkTruck على عربية النقلة');
  ok(/throw bad\('بيانات مالك العربية ناقصة/.test(preBlock), '٤) الفشل بيرمي قبل أي كتابة');
  ok(/if \(e === 'operations' && out\.truck\)/.test(preBlock), '٥) الفحص على النقلة بس وعند وجود عربية');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
