'use strict';
// node tools/s14-rollback.js <app.db>
// بينفذ tools/s14-rollback.sql على القاعدة المحددة. شغّله على **نسخة** من قاعدة التيست (مش على الأصل) وقول لي النتيجة.
// بيتحقق بنفسه: عدّاد trucks قبل/بعد، اختفاء التريجرز والجدول، وPRAGMA integrity_check. بيرجع كود خروج 1 لو أي فحص فشل.
const fs = require('fs'), path = require('path'); const { DatabaseSync } = require('node:sqlite');
const f = process.argv[2]; if (!f) { console.error('usage: node tools/s14-rollback.js <app.db>'); process.exit(1); }
const db = new DatabaseSync(f);
const cnt = () => db.prepare('SELECT COUNT(*) c FROM trucks').get().c;
const objs = () => db.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'trg_s14%' OR name='truck_plate_ops' OR name LIKE 'truck_plate_ops_%'").all().map(r => r.name);
const before = cnt(), objsBefore = objs();
console.log('before: trucks =', before, '| S14 objects =', JSON.stringify(objsBefore));
db.exec(fs.readFileSync(path.join(__dirname, 's14-rollback.sql'), 'utf8'));
const after = cnt(), objsAfter = objs(), integ = db.prepare('PRAGMA integrity_check').get().integrity_check;
console.log('after:  trucks =', after, '| S14 objects =', JSON.stringify(objsAfter), '| integrity_check =', integ);
const okAll = before === after && objsAfter.length === 0 && integ === 'ok';
console.log(okAll ? 'ROLLBACK OK' : 'ROLLBACK FAILED');
process.exit(okAll ? 0 : 1);
