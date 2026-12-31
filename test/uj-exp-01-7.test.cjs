'use strict';
// UJ-EXP-01-7 — بوابة التحرك من التحميل: رسالة المنع على زر التحرك، وخمسة شروط من مصدر واحد.
const H = require('./_ujops');
const { D } = H.boot('exp017');
const CF = require('../custodyflow');
const t = H.harness();

const s = H.seed(D);
H.seedCustody(D, s);

console.log('== الشروط الخمسة ==');
const g0 = CF.gate(s.op);
t.ok('البوابة بترجع خمس شروط', g0.conditions.length === 5, 'count=' + g0.conditions.length);
t.ok('الترتيب: سجل العهدة · المكان والوقت · إقرار السواق · التفويض · إقرار العميل',
  g0.conditions.map((c) => c.key).join(',') === 'custody_record,place_time,driver_ack,delegation,client_ack');
t.ok('المنع بيرجع قايمة أسباب مكتوبة', Array.isArray(g0.blocked) && g0.blocked.length >= 2, JSON.stringify(g0.blocked));
t.ok('قبل أي إقرار: البوابة مقفولة', g0.ok === false);

console.log('== لما الشروط تتحقق ==');
CF.recordDriverAck(s.op, { name: 'سواق تجربة', stage: 'بعد التحميل', by_user: 'driver1' });
CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' });
const g1 = CF.gate(s.op);
t.ok('بعد الإقرارين: البوابة مفتوحة', g1.ok === true, JSON.stringify(g1.blocked));
t.ok('مفيش أسباب منع', g1.blocked.length === 0);

console.log('== الشرط متعلق على مرحلة التحرك (١٠) ==');
const stg = H.read('stages.js');
const drv = H.read('driver.js');
t.ok('stages.js بيحرس «تحرك للتسليم» بالبوابة', /NUM\.MOVE_UNLOAD\)\s*\{\s*const _g = require\('\.\/custodyflow'\)\.gate/.test(stg));
t.ok('الخطأ بيطلع بالشروط الناقصة مش برسالة عامة', /مش هيتحرك من التحميل قبل شروط بوابة العهدة: ' \+ _g\.blocked\.join/.test(stg));
// التوقع القديم: الحارس مكتوب جوّه driver.js بالشكل «to === 'في الطريق') { const _g = CF.gate(...)».
// السلوك الصح النهاردة: الحارس اتوحّد في نداء واحد مشترك paygate.guardMove (نفس اللي مسار الإدارة بينادي عليه)،
// فالشكل اتغيّر والنداء فضل موجود على نفس المرحلة. السبب: bfe54c6d + b07fe179 (حراسة واحدة لكل مسار).
t.ok('مسار السواق بيحرس «في الطريق» بنفس البوابة', /to === 'في الطريق'\)[^\n]*require\('\.\/paygate'\)\.guardMove\(/.test(drv), drv.split('\n').filter(l => l.indexOf("'في الطريق'") >= 0).join(' | ').slice(0, 160));
t.ok('رسالة السواق بترشده لأول شرط ناقص', /need_custody_confirm/.test(drv));
t.ok('الشاشة بتعرض حالة البوابة وشروطها', /tripCustodyAckPanel|custodyAckCard/.test(H.read('public/app.js')));

console.log('== البوابة تتقفل تاني لو إقرار العميل اتلغى ==');
D.db.prepare("UPDATE custody_acks SET void=1 WHERE operation=? AND party='client'").run(s.op);
t.ok('إلغاء إقرار العميل بيرجع البوابة مقفولة', CF.gate(s.op).ok === false);

t.done();
