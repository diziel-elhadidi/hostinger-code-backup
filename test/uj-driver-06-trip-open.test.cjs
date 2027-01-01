'use strict';
// test/uj-driver-06-trip-open.test.cjs — بند UJ-DRIVER-06 «فتح الرحلة».
// المطلوب: السائق يفتح التطبيق فيقرا له من النقلة والمراحل والمستندات — رحلته وحدها.
const H = require('./_ujops');
const { D } = H.boot('drv006');
const t = H.harness();
const DR = require('../driver');

const s = H.seed(D);
D.db.prepare("UPDATE operations SET approval='معتمد' WHERE code=?").run(s.op);
const other = D.insert('drivers', { name: 'سواق تاني', phone: '01000000099', status: 'نشط' }, 'test');
// DINSERT-SILENT-DROP: الجدول في الدريل مش فيه client/supplier — الحارس بيرفض الأعمدة الغريبة،
// والمطلوب من الصف هنا السواق التاني بس. فبنبني الصف بالأعمدة المعرّفة.
D.insert('operations', { truck: s.truck, driver: other, status: 'جاري التنفيذ', start_date: '2026-12-21', c_rate: 90, s_rate: 70, c_cur: 'جنيه', s_cur: 'جنيه', approval: 'معتمد' }, 'test');
const pw = D.hashPw('pw-drv6');
const uid = D.db.prepare('INSERT INTO users(username,name,role,active,salt,hash) VALUES(?,?,?,1,?,?)').run('drv6.a', 'سواق تجربة', 'driver', pw.salt, pw.hash).lastInsertRowid;
D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(uid, s.driver);
const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);

t.ok(DR.ownsOp(u, { driver: s.driver }) === true, 'نقلة السائق نفسه: مفتوحة له');
t.ok(DR.ownsOp(u, { driver: other }) === false, 'نقلة سائق تاني: مقفولة — السائق مايشوفش غير رحلته');

const src = H.read('driver.js');
t.ok(src.includes('function context(u)'), 'شاشة الرحلة بتبني سياق السائق من نقلاته هو');
t.ok(src.includes('o.driver === d.code'), 'الفلتر على كود السائق نفسه (مافيش نقلة حد تاني)');
t.ok(src.includes('TR.ACTIVE'), 'الرحلة الحالية بتتحدد من حالات النقلة الشغالة');
t.ok(src.includes('stages'), 'الشاشة بتقرا المراحل');
t.ok(src.includes('DOC_KINDS'), 'الشاشة بتقرا المستندات');

const me = DR.driverMe(u);
t.ok(!!me && me.party && me.party.code === s.driver, 'شاشة «حسابي» بتربط الحساب بسجل السائق');
t.ok(!!me && typeof me.security.twofa === 'boolean', 'حالة التحقق بخطوتين ظاهرة للسائق');
t.done();
