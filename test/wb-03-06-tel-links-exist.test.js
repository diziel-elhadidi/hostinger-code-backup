'use strict';
// test/wb-03-06-tel-links-exist.test.js — WB-03-06 · «مفيش مكالمة خالص»
//
// البند: public/app.js كان فيه ٣ مواضع بتبني رابط tel: لأرقام سواقين وعملاء،
// فالقاعدة «مفيش مكالمة تليفون خالص» مكتوبة بس مش مطبقة في الكود.
// الإصلاح: كل رقم بيتعرض نص عادي (span)، والشريط السفلي مابقاش فيه زر «اتصال»،
// ودالة telHref اللي كانت بتبني 'tel:' + الرقم اتشالت.
//
// بيفشل على الكود القديم (كان فيه href: 'tel:' + x.phone و telHref)
// وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = path.join(ROOT, 'public', 'app.js');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const src = fs.readFileSync(APP, 'utf8');

// ١) مفيش بناء رابط tel: في أي مكان
const telLiterals = src.split('\n').filter((l) => /href:\s*'tel:'|'tel:'\s*\+|`tel:/.test(l));
ok(telLiterals.length === 0, '١) مفيش أي بناء لرابط tel: في public/app.js', telLiterals.slice(0, 2).join(' | '));

// ٢) دالة telHref (اللي كانت بترجّع 'tel:' + الرقم) مش موجودة
ok(!/const telHref\s*=/.test(src), '٢) دالة telHref اتشالت — مفيش أي مسار يبني مكالمة');

// ٣) زر «اتصال» في الشريط السفلي مش موجود
ok(!/aria-label: 'اتصل بينا'/.test(src), '٣) زر «اتصال» اتشال من الشريط السفلي');

// ٤) رقم حجز الويب بيتعرض نص مش رابط
ok(/h\('span', \{ dir: 'ltr' \}, x\.phone\)/.test(src), '٤) رقم حجز الويب بيتعرض كنص (span) مش رابط tel:');

// ٥) الملف لسه صالح للتنفيذ
try { new Function(src); ok(true, '٥) public/app.js بيتحلل بدون أخطاء'); }
catch (e) { ok(false, '٥) public/app.js فيه خطأ تحليل', e.message); }

console.log(fail ? '\nFAILED: ' + fail : '\nPASSED');
process.exit(fail ? 1 : 0);
