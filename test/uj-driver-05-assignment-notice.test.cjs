'use strict';
// test/uj-driver-05-assignment-notice.test.cjs — UJ-DRIVER-05 «استلام الإسناد» (٢٥ ديسمبر ٢٠٢٦).
// البند متسجّل «محتاج بناء»، والكود موجود: السواق بيوصله إشعار «نقلة جديدة عليك» لما النقلة تتسند له
// (notify.js:606 driverAssigned، والنداء من server.js:4434 عند تغيير السواق). التيست ده بيشغّل
// الإشعار الحقيقي على قاعدة تدريب ويتأكد إن الصف اتكتب — مش regex على الكود.
const H = require('./_ujops');
const { D } = H.boot('drv05');
const t = H.harness();
const NT = require('../notify');

const drv = D.insert('drivers', { name: 'سواق إشعار', phone: '01000009005', status: 'نشط' }, 'test');
const drvCode = typeof drv === 'string' ? drv : drv.code;
D.db.prepare("INSERT INTO users(id,username,name,role,party,active) VALUES(?,?,?,?,?,1)").run(9005, 'drv9005', 'سواق إشعار', 'driver', drvCode);

const sent = NT.driverAssigned('OP-TEST-9005', { driver: drvCode, from_place: 'القاهرة', to_place: 'الإسكندرية', start_date: '2026-12-25' }, null);
t.ok(Number(sent) > 0, 'إشعار الإسناد بيتبعت لحساب السواق', 'sent=' + sent);
const row = D.db.prepare("SELECT title, url, tag, ref_code FROM notifications WHERE tag=?").get('drv-assign-OP-TEST-9005');
t.ok(!!row, 'صف الإشعار اتكتب في جدول notifications', 'مفيش صف');
t.ok(!!row && row.title === 'نقلة جديدة عليك', 'عنوان الإشعار «نقلة جديدة عليك»', row && row.title);
t.ok(!!row && row.url === '/driver/', 'الإشعار بيفتح تطبيق السواق', row && row.url);
t.ok(!!row && row.ref_code === 'OP-TEST-9005', 'الإشعار مربوط بكود النقلة', row && row.ref_code);

// اللي عمل الإسناد نفسه مايوصلهوش إشعار
const self = NT.driverAssigned('OP-TEST-9006', { driver: drvCode }, { id: 9005 });
t.ok(Number(self) === 0, 'اللي عمل الإسناد مايوصلهوش إشعار عن نفسه', 'sent=' + self);

// ومفيش سواق = مفيش إشعار (مش بيرمي)
t.ok(Number(NT.driverAssigned('OP-TEST-9007', { driver: '' }, null)) === 0, 'نقلة من غير سواق مابتولدش إشعار', '');

// الشرط متوصل على مسار الإسناد نفسه
const src = H.read('server.js');
t.ok(/NT\.driverAssigned\(p\[1\], Object\.assign\(\{\}, ex, out\), u\)/.test(src), 'server.js بينادي driverAssigned عند تغيير السواق', '');
t.done();
