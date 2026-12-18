// بند 124: نسخة مشفرة من داخل النظام — كلمة سر لحظية، مفيش سر مخزّن، والنسخة بتتفتح بكلمة السر بس.
'use strict';
const path = require('path'), fs = require('fs');
const drill = path.join(process.env.HOME, 'domains/test.diziel.app/restore-drill-t124');
fs.rmSync(drill, { recursive: true, force: true });
fs.mkdirSync(drill, { recursive: true });
fs.writeFileSync(path.join(drill, '.drill'), '');
fs.copyFileSync(path.join(process.env.HOME, 'domains/test.diziel.app/ops-data/app.db'), path.join(drill, 'app.db'));
process.env.DATA_DIR = drill;
process.env.DIZIEL_DRILL = '1';
process.env.NODE_ENV = 'test';
const D = require('../db');
const OB = require('../ownerbackup');
let bad = 0;
const ck = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' -> ' + x : '')); };
const PW = 'Owner-Pass-' + Date.now();
// 1) من غير كلمة سر = مرفوض
const r0 = OB.create(D, { passphrase: '', user: 'drill' });
ck('no_password_refused', r0.ok === false, JSON.stringify(r0.error));
// 2) كلمة سر قصيرة = مرفوض
const r1 = OB.create(D, { passphrase: 'short', user: 'drill' });
ck('short_password_refused', r1.ok === false, JSON.stringify(r1.error));
// 3) إنشاء ناجح
const r2 = OB.create(D, { passphrase: PW, user: 'drill' });
ck('created', r2.ok === true, JSON.stringify(r2.error || r2.name));
// 4) الملف 600 ومفيش سر مخزّن في أي ملف
const mode = r2.ok ? (fs.statSync(r2.path).mode & 0o777) : 0;
ck('file_mode_600', mode === 0o600, 'mode=' + mode.toString(8));
ck('no_plain_password_on_disk', !fs.readFileSync(r2.path).includes(Buffer.from(PW)));
// 5) الفتح بكلمة السر الصح
const v1 = OB.verify(D, r2.name, PW);
ck('opens_with_right_password', v1.ok === true && v1.sqlite === true, JSON.stringify(v1));
// 6) كلمة سر غلط = مرفوض
const v2 = OB.verify(D, r2.name, PW + 'x');
ck('wrong_password_refused', v2.ok === false, JSON.stringify(v2.error));
// 7) تنزيل بيتسجل
OB.markDownloaded(D, r2.name, 'drill');
const au = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='owner_backup_created'").get().c;
const ad = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='owner_backup_downloaded'").get().c;
ck('audited_create_and_download', au > 0 && ad > 0, 'created=' + au + ' downloaded=' + ad);
// 8) التذكير: مفيش قبل 30 يوم، والقناة in-app بس
const RM = OB.reminder(D);
ck('reminder_threshold_30', RM.threshold_days === 30 && RM.channel === 'inapp', JSON.stringify(RM));
console.log(bad ? 'RESULT FAIL ' + bad : 'RESULT PASS 9/9');
try { fs.rmSync(drill, { recursive: true, force: true }); console.log('DRILL_CLEANED'); } catch (e) {}
process.exit(bad ? 1 : 0);
