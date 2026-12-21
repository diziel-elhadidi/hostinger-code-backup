'use strict';
// test/uj-it-3.test.cjs — بند UJ-IT-3: «النسخ الاحتياطي» في قسم الـIT — الزرار والصلاحية.
// الزرار لازم يعمل نسخة فعلية ومحمية بكود، والحالة تبان لمن عنده منحة IT، والملكية تفضل للمالك.
const H = require('./_uj-backup-helper.cjs');
const { cleanup } = H.boot('uj-it-3');
const { ok, done } = H.mk();
const src = H.read('server.js');
const blk = src.split("p[0] === 'backup-x'")[1].split("p[0] === 'accounts-import'")[0] || '';

// الزرار: POST /api/backup-x/now بيعمل نسخة، وبيمر على كود تأكيد + كلمة مرور الحساب
ok(/p\[1\] === 'now' && method === 'POST'/.test(blk), 'زرار «نسخ احتياطي الآن» له مسار POST حقيقي', '');
ok(/backupotp'\)\.verify\(u, 'backup_create', b\.code\)/.test(blk), 'الزرار محمي بكود تأكيد على إيميل المالك (مش ضغطة واحدة)', '');
ok(/require\('\.\/backup-now'\)\.handle/.test(blk), 'الزرار بينادي منفّذ النسخة الفعلي', '');
// الصلاحية: منحة IT «backup» بتفتح القراءة، والملكية بتفضل للمالك في الكتابة
ok(/ITG\('backup'\)/.test(blk), 'مسار النسخ الاحتياطي بيمر على بوابة صلاحيات IT', '');
ok(/method !== 'GET' && !BX\.isOwner\(u\)/.test(blk), 'الكتابة لسه للمالك بس — المنحة مش بتدي حق النسخ', '');
const IP = require('../itperms');
ok(IP.SECTIONS && IP.SECTIONS.backup === 'النسخ الاحتياطي', 'قسم «النسخ الاحتياطي» معرّف في صلاحيات IT', JSON.stringify(IP.SECTIONS && IP.SECTIONS.backup));
// وزراير التنزيل/الحذف/الاسترجاع مش بتتنفذ من غير كود تأكيد
ok(/verifyCode\(u, 'delete'/.test(blk) && /verifyCode\(u, 'restore'/.test(blk) && /verifyCode\(u, 'get'/.test(blk), 'حذف/استرجاع/تنزيل نسخة كلهم بكود تأكيد', '');

console.log('');
process.exit(done() ? 1 : 0);
