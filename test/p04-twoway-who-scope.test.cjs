'use strict';
// TWOWAY-WHO-SCOPE — إشعار «تقييم سالب» لمسؤولي التشغيل كان بيقع بصمت.
//   العيب: `const who = nameOf(...)` كان جوه بلوك `if (stars <= NEG_MAX) { … }`، والاستخدام
//   في إشعار مسؤولي التشغيل بعد ما البلوك يقفل ⇒ ReferenceError جوه NT.safe ⇒ الإشعار بيتبلع.
//   الفحص: النطاق (what's declared where) + صفر أسماء حرة في الملف.
const fs = require('node:fs'), path = require('node:path');
const A = require('../astscan.js');
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'twoway.js'), 'utf8');
const parsed = A.parse(src);
ok('٠) twoway.js بيتحلّل', parsed.ok === true, parsed.ok ? '' : String(parsed.error).slice(0, 60));

const free = parsed.ok ? A.freeNames(parsed.ast).map((x) => x.name) : ['<parse-fail>'];
ok('١) صفر أسماء حرة في twoway.js', free.length === 0, free.join(',') || 'نضيف');

const iDecl = src.indexOf('const who = nameOf(');
const iBlock = src.indexOf('if (stars <= NEG_MAX)');
ok('٢) who معرّف قبل بلوك التقييم السالب', iDecl > 0 && iBlock > iDecl, 'decl@' + iDecl + ' block@' + iBlock);

const iUse = src.indexOf("' خد ' + stars + '/5");
ok('٣) الإشعار لسه بيستخدم who', iUse > 0 && iUse > iDecl, 'use@' + iUse);

// (٤) الاستخدام في إشعار مسؤولي التشغيل جوه بلوك مش تابع لبلوك التعريف
const iOps = src.indexOf('NT.notify(opsIds');
ok('٤) إشعار مسؤولي التشغيل موجود بعد بلوك التعريف', iOps > iDecl, 'ops@' + iOps);

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exitCode = fail ? 1 : 0;
