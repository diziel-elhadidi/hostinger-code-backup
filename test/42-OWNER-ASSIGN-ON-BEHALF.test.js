'use strict';
// OWNER-ASSIGN-ON-BEHALF (٣٠/١٢/٢٠٢٦، قرار محمد 313575789): المكتب والمالك الاتنين يسندوا.
//   قبل: بوابة owner_assign_only كانت بترمي 403 «هذه العربية عليها مالك» على أي إسناد من المكتب،
//   وكانت بتمنع كمان إنشاء النقلة من المكتب على أي عربية بمالك (طريق مسدود).
//   بعد: المكتب مسموح، وكل إسناد من المكتب على عربية عليها مالك بيتسجل assign_on_behalf في التدقيق.
const fs = require('node:fs'), path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };
try {
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(!/throw forbid\('هذه العربية عليها مالك — الإسناد للمالك أو وكيله فقط/.test(src), '١) الرفض القديم على إسناد المكتب اتشال');
  ok(/assign_on_behalf/.test(src), '٢) إسناد المكتب بيتسجل assign_on_behalf في التدقيق');
  ok(/قرار محمد 313575789/.test(src), '٣) القرار مكتوب في الكود بتاريخه');
  ok(/if \(_own\(_OA\.truckOf\(full\.truck\)\)/.test(src), '٤) فحص «العربية عليها مالك» لسه موجود (بيسجّل مش بيمنع)');
  const gateIdx = src.indexOf('assign_on_behalf');
  ok(gateIdx > 0 && /D\.audit\(u\.username, 'assign_on_behalf'/.test(src), '٥) التسجيل باسم اللي عمل الخطوة (u.username)');
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
console.log('\nالنتيجة: نجح ' + n + ' · فشل ' + bad);
if (bad) process.exitCode = 1;
