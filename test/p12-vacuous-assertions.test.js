'use strict';
// p12-vacuous-assertions.test.js — بند الشيت VACUOUS-ASSERTIONS (P12)
// البند: «تأكيدات في التيستات ماينفعش تفشل — دليل مزيف».
// التيست ده بيدوّر على النوع الوحيد اللي مفيش فيه لبس: تأكيد ثابت بالقيمة true/1
// (ok(true, '…') · t.ok(true, '…') · assert(true)) — ده مش بيقيس أي حاجة، بيمر دايمًا.
// بيفشل طول ما فيه واحد منهم في الشجرة، وبيطبع الملف والسطر — الفشل هنا هو المقياس نفسه،
// مش عيب منتج. لما الشجرة تتنضّف الرقم بيبقى صفر والتيست بيبقى أخضر لوحده.
const fs = require('node:fs'), path = require('node:path');
const DIR = __dirname;
const SELF = path.basename(__filename);
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const files = fs.readdirSync(DIR).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f) && f !== SELF);
const HARD = /(?:^|[^A-Za-z0-9_.])(?:ok|t\.ok|assert|expect)\(\s*(?:true|1)\s*(?:,|\))/;
const hits = [];
const SKIPW = /تخطي|اتخطّى|مش موجود|مش متاح|مفيش|اتخطى/;
for (const f of files) {
  const lines = fs.readFileSync(path.join(DIR, f), 'utf8').split('\n');
  lines.forEach((ln, i) => { if (HARD.test(ln)) hits.push(f + ':' + (i + 1) + '  ' + ln.trim().slice(0, 90)); });
}

// ١) الكاشف نفسه شغال — على أمثلة مزروعة في الذاكرة (مش على الشجرة)
const planted = ["ok(true, 'دليل مزيف')", "  t.ok(true, 'x')", "assert(true)", "ok( 1 , 'y')"];
const clean = ["ok(x === 5, 'حقيقي')", "ok(true === false, 'حقيقي')", "t.ok(list.length === 3, 'حقيقي')"];
ok(planted.every((l) => HARD.test(l)), '١) الكاشف بيمسك التأكيد الثابت في الأربع صور');
ok(clean.every((l) => !HARD.test(l)), '٢) الكاشف مابيغلطش على تأكيد حقيقي (x===5 · true===false · length===3)');

// ٢) العدد الحقيقي في الشجرة
const skips = hits.filter((h) => SKIPW.test(h));
console.log('عدد التأكيدات الثابتة في ' + files.length + ' ملف تيست: ' + hits.length + ' — منها ' + skips.length + ' «تخطي محسوب ✓» و' + (hits.length - skips.length) + ' تأكيد فاضي صريح');
for (const h of hits.slice(0, 25)) console.log('   · ' + h);
ok(hits.length === 0, '٣) صفر تأكيد ثابت (ok(true) / assert(true)) في الشجرة', hits.length + ' حالة');

console.log('\np12-vacuous-assertions: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
