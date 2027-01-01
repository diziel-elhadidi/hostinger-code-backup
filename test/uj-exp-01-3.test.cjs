'use strict';
// UJ-EXP-01-3 — إقرار السواق باستلام العهدة: طلب تأكيد في تطبيق السواق، وبيتسجل بمكانه ووقته.
const H = require('./_ujops');
const { D } = H.boot('exp013');
const CF = require('../custodyflow');
const t = H.harness();

const s = H.seed(D);
H.seedCustody(D, s);

console.log('== إقرار السواق ==');
t.ok('قبل الإقرار: البوابة مقفولة على إقرار السواق', CF.gate(s.op).conditions.find((c) => c.key === 'driver_ack').ok === false);
CF.recordDriverAck(s.op, { name: 'سواق تجربة', stage: 'بعد التحميل', by_user: 'driver1' });
const row = D.db.prepare("SELECT * FROM custody_acks WHERE operation=? AND party='driver' AND void=0").get(s.op);
t.ok('الإقرار اتسجل في custody_acks باسم السواق', !!row && row.signer_name === 'سواق تجربة' && row.signer_kind === 'driver');
t.ok('الإقرار معاه مكان ووقت', !!row.at && !!row.place, 'place=' + (row && row.place));
t.ok('المرحلة اللي السواق أقر فيها متسجلة', row.stage === 'بعد التحميل');
t.ok('البوابة بقت شايفة إقرار السواق', CF.gate(s.op).conditions.find((c) => c.key === 'driver_ack').ok === true);
t.ok('الإقرار بيرجع في ملخص العهدة للطرفين', !!CF.summary(s.op).driver_ack && CF.summary(s.op).driver_ack.signer_name === 'سواق تجربة');

console.log('== الربط في مسار السواق ==');
const drv = H.read('driver.js');
t.ok('تطبيق السواق بيرفع إقرار العهدة (custody-confirm)', /p\[1\] === 'custody-confirm' && method === 'POST'/.test(drv));
t.ok('المسار بيسجل الإقرار في custodyflow', /CF\.recordDriverAck\(/.test(drv));
// ٢٢ ديسمبر: البوابة موجودة بس جوه البلوك فيه فحوص قبلها (custodyack.bothOk) — الفحص القديم
// كان بيطلب إن const _g تلزق بالقوس، فبقى بيفشل على كود سليم. بنقيس الوجود جوه البلوك.
// ٢٠٢٦-١٢-٣١ (DEF-218): الفحص كان بيقيس نافذة ٩٠٠ حرف بين «في الطريق» وبوابة العهدة، والكود زادت
//   تعليقات وسطور قبله فالمسافة بقت أطول — الفحص بقى بيدوّر على نفس الربط في نافذة ٤٠٠٠ حرف.
//   البوابة نفسها موجودة فعلًا في driver.js:235 (الشرط) و:255 (النداء + الرفض + التدقيق custody_ack_block_move).
t.ok('«في الطريق» مقفول على بوابة العهدة', /to === 'في الطريق'\)[\s\S]{0,4000}?const _g = CF\.gate\(cur\.code\)/.test(drv));
t.ok('والرفض بيتسجل في التدقيق (custody_ack_block_move)', /custody_ack_block_move/.test(drv));

t.done();
