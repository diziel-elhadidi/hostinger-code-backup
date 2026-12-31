'use strict';
// SETTINGS-DRIVERPCT-ISOWNER — بلوك «أجرة السواق» في PUT /api/settings كان بينادي `isOwner` عارية.
//   `isOwner` مش معرّف في نطاق server.js (٢٠+ موضع تاني بينادوا `require('./itperms').isOwner(u)`)
//   ⇒ لو وصل التنفيذ للبلوك (مستخدم مالك) بيرمي ReferenceError ⇒ ٥٠٠ على حفظ النسبة.
//   ملاحظة قياس (مسجّلة بصراحة): الوصول للبلوك عبر HTTP محجوب بحارس OWNER_ONLY قبله،
//   فالدليل هنا بنيوي (AST + مصدر) مش نداء HTTP ناجح — والـ٣٠٠/٥٠٠ على المسار مقيس.
const fs = require('node:fs'), path = require('node:path');
const A = require('../astscan.js');
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const parsed = A.parse(src);
ok('٠) server.js بيتحلّل', parsed.ok === true, parsed.ok ? '' : String(parsed.error).slice(0, 60));

// (١) `isOwner` مش اسم حر في server.js
const free = parsed.ok ? A.freeNames(parsed.ast).map((x) => x.name) : ['<parse-fail>'];
ok('١) isOwner مش اسم حر في server.js', !free.includes('isOwner'), free.join(',') || 'نضيف');

// (٢) بلوك driver_pct بينادي itperms.isOwner
const iBlk = src.indexOf("if ('driver_pct' in b)");
ok('٢) البلوك موجود', iBlk > 0, 'at ' + iBlk);
const seg = src.slice(iBlk, iBlk + 600);
ok('٣) بينادي require(\'./itperms\').isOwner(u)', /require\('\.\/itperms'\)\.isOwner\(u\)/.test(seg), seg.slice(0, 120).replace(/\s+/g, ' '));
ok('٤) مفيش isOwner(u) عارية في البلوك', !/(^|[^.\w])isOwner\(u\)/.test(seg.replace(/require\('\.\/itperms'\)\.isOwner\(u\)/g, '')), 'clean');

// (٥) باقي الملف بيستخدم نفس النمط (اتساق)
const bareCount = (src.match(/(^|[^.\w])isOwner\(/g) || []).length;
ok('٥) صفر نداء عارٍ لـ isOwner في الملف كله', bareCount === 0, 'bare=' + bareCount);

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exitCode = fail ? 1 : 0;
