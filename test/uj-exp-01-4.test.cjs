'use strict';
// UJ-EXP-01-4 — مكان العهدة ووقتها: بيتعبّوا من مرحلة «الوصول للتحميل» على سجل العهدة.
const H = require('./_ujops');
const { D } = H.boot('exp014');
const CF = require('../custodyflow');
const t = H.harness();

const s = H.seed(D);
const cu = H.seedCustody(D, s);

console.log('== التعبئة من مرحلة الوصول ==');
const arr = CF.arrival(s.op);
t.ok('وقت الوصول للتحميل مقروء من حدث السواق', arr.at === '2026-12-20T06:15:00.000Z', String(arr.at));
t.ok('مكان التحميل مقروء من الطلب (القاهرة)', arr.place === 'القاهرة', String(arr.place));
CF.sync(s.op);
const row = D.db.prepare('SELECT * FROM custody WHERE code=?').get(cu);
t.ok('المكان اتكتب على سجل العهدة', row.custody_place === 'القاهرة', String(row.custody_place));
t.ok('الوقت اتكتب على سجل العهدة', row.custody_at === '2026-12-20T06:15:00.000Z', String(row.custody_at));
t.ok('المصدر متسجل (مرحلة الوصول من تطبيق السواق)', /الوصول للتحميل/.test(row.custody_place_source || ''), String(row.custody_place_source));
t.ok('إعادة التعبئة ما بتكتبش فوق قيمة متسجلة', CF.sync(s.op).updated === 0);
t.ok('شرط «مكان العهدة ووقتها» في البوابة بقى متحقق', CF.gate(s.op).conditions.find((c) => c.key === 'place_time').ok === true);

console.log('== الكتابة بالإيد بتغلب التلقائي ==');
D.db.prepare("UPDATE custody SET custody_place='مخزن العبور — بوابة ٢', custody_at='2026-12-20T07:00:00.000Z' WHERE code=?").run(cu);
CF.sync(s.op);
const row2 = D.db.prepare('SELECT * FROM custody WHERE code=?').get(cu);
t.ok('القيمة اللي اتكتبت بإيد ما بتتغيرش من التعبئة', row2.custody_place === 'مخزن العبور — بوابة ٢' && row2.custody_at === '2026-12-20T07:00:00.000Z');

console.log('== الشاشة ==');
const M = require('../meta');
t.ok('حقل «مكان العهدة» موجود على السجل', !!M.entities.custody.fields.find((f) => f.k === 'custody_place'));
t.ok('حقل «وقت العهدة» موجود على السجل', !!M.entities.custody.fields.find((f) => f.k === 'custody_at'));

t.done();
