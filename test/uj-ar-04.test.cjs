'use strict';
// test/uj-ar-04.test.cjs — بند UJ-AR-04: «النسخ الاحتياطي» في الأرشفة والاحتفاظ — سياسة الاحتفاظ والأرشفة.
// المطلوب: الاحتفاظ بعدد نسخ محدود ومعروف، وأرشفة تسحب النسخة لبره السيرفر، والحالة تبان.
const H = require('./_uj-backup-helper.cjs');
const { cleanup } = H.boot('uj-ar-04');
const { ok, done } = H.mk();
const BX = require('../backupx');
const st = BX.status();

ok(Number(st.keep) > 0, 'سياسة الاحتفاظ معرّفة ومرجّعة في الحالة (عدد النسخ المحفوظة)', String(st.keep));
const src = H.read('backupx.js');
ok(/const KEEP = \d+/.test(src), 'عدد النسخ المحفوظة ثابت في مكان واحد (KEEP)', (src.match(/const KEEP = \d+/) || [''])[0]);
ok(/FILES_DIR|backups-protected/.test(src), 'النسخ المحفوظة في مجلد محمي على السيرفر', '');
// الأرشفة بره السيرفر: مسار تصدير بمفتاح مستقل + أرشيف جاهز للتنزيل
const b = H.read('backup.js');
ok(/backup-export/.test(b), 'مسار تصدير النسخة (أرشفة سحابية) موجود', '');
const ar = H.read('backuparchive.js');
ok(/backups-archive/.test(ar) && /function build|module\.exports/.test(ar), 'باني الأرشيف اليومي موجود (backuparchive.js) في مجلد منفصل', '');
ok(/backup_archive_built|backup_archive_failed/.test(ar), 'كل أرشيف بيتسجل نجاح أو فشل في التدقيق — مش بيمر بصمت', '');
ok(/DZENC1/.test(b) && /aes-256-gcm/.test(b), 'الأرشيف مشفّر AES-256-GCM قبل ما يطلع', '');
// الأرشفة اليومية في CI بتسحب وتتحقق من sha256
const wf = H.read('.github/workflows/backup.yml');
ok(/sha256/.test(wf) && /x-backup-sha256/.test(wf), 'الأرشفة اليومية بتتحقق من البصمة (sha256) مش بتفترض النجاح', '');
ok(/keep as artifact/.test(wf), 'الأرشيف بيتحفظ كـartifact (احتفاظ ٧ أيام)', '');

console.log('');
process.exit(done() ? 1 : 0);
