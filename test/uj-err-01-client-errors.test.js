'use strict';
// UJ-ERR-01 — 2026-12-22 · أخطاء واجهة العميل بتتسجل — مش 403
// حساب البوابة كان بياخد 403 «هذه الشاشة غير متاحة لنوع حسابك» على POST /api/client-errors، فأخطاء تطبيق العميل ماكانتش بتتسجل.
// التيست بيقرا المصدر نفسه: بيفشل على الكود القديم وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const srv = read('server.js');

// ١) البوابة مسموح لها تدخل مسار تسجيل الأخطاء
const gateLine = (() => { const i = srv.indexOf("['password', 'portal', 'twoway'"); return i < 0 ? '' : srv.slice(i, i + 600); })();
ok(gateLine.length > 100, 'server: لقيت حارس نوع حساب البوابة');
ok(gateLine.indexOf("'client-errors'") > 0, 'الحارس: client-errors في قايمة المسارات المسموحة للبوابة');

// ٢) الهاندلر نفسه موجود وبياخد أي مستخدم (مش أدوار ستاف)
const post = (() => { const i = srv.indexOf("if (p[0] === 'client-errors' && method === 'POST')"); const j = srv.indexOf("if (p[0] === 'client-errors' && method === 'GET')"); return i < 0 ? '' : srv.slice(i, j > i ? j : i + 1200); })();
ok(post.length > 200, 'server: هاندلر POST /api/client-errors موجود');
ok(!/throw forbid\(/.test(post), 'الهاندلر: مفيش رفض أدوار جوه POST');
ok(post.indexOf('INSERT INTO client_errors') > 0, 'الهاندلر: بيكتب الصف');

// ٣) العرض (GET) لسه للإدارة بس
const get = (() => { const i = srv.indexOf("if (p[0] === 'client-errors' && method === 'GET')"); return i < 0 ? '' : srv.slice(i, i + 400); })();
ok(get.indexOf('isOwner') > 0 && get.indexOf('admin') > 0, 'GET: قراءة السجل لسه للإدارة/المالك');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
