'use strict';
// ============================================================================
// test/barrier-BOL-OFFER-MISSING-ROW-SILENT.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «سطر العرض الناقص بيسكت» — نقلة مربوطة بعرض الصف بتاعه مش موجود في جدول العروض
//   كانت تطبع بوليصة من غير شاحن ولا مسار ولا صنف في السكوت (مفيش سبب في snap.missing
//   ولا في بوابة الطباعة). الصح: سبب صريح بالكود + البوابة تتقفل.
//   الفحص بينادي buildSnapshot و gateReasons الحقيقيين على قاعدة حقيقية.
//   node test/barrier-BOL-OFFER-MISSING-ROW-SILENT.test.js
// ============================================================================
const H = require('./_ujops');
const T = require('./_barrier').harness('BOL-OFFER-MISSING-ROW-SILENT');
const { D } = H.boot('boloffermiss');
const BOL = require('../bol');

// (١) النقلة بتشاور على عرض مش موجود في جدول العروض (كود غلط / صف اتشال)
const s1 = H.seed(D);
const GHOST = 'OF-GHOST-404';
D.db.prepare('UPDATE operations SET offer=? WHERE code=?').run(GHOST, s1.op);
const trip1 = D.db.prepare('SELECT * FROM operations WHERE code=?').get(s1.op);
T.ok(trip1 && trip1.offer === GHOST, 'النقلة لسه مربوطة بعرض مش موجود', trip1 && trip1.offer);

const snap1 = BOL.buildSnapshot(trip1, {});
const miss1 = (snap1.missing || []).join(' | ');
T.ok((snap1.missing || []).length > 0, 'اللقطة فيها أسباب ناقصة (مش ساكتة)', (snap1.missing || []).length);
T.ok(/الصف مش موجود/.test(miss1), 'سبب صريح: صف العرض مش موجود', miss1.slice(0, 220));
T.ok(miss1.includes(GHOST), 'السبب مكتوب فيه كود العرض', miss1.slice(0, 220));

const reasons1 = BOL.gateReasons(snap1, {});
T.ok(reasons1.some((r) => /الصف مش موجود/.test(String(r))), 'بوابة الطباعة بتقفل مستند بعرض ناقص', reasons1.slice(0, 4));

// (٢) الضابط: نقلة عرضها موجود — مفيش السبب
const s2 = H.seed(D);
const snap2 = BOL.buildSnapshot(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s2.op), {});
const miss2 = (snap2.missing || []).join(' | ');
T.ok(!/الصف مش موجود/.test(miss2), 'نقلة بعرض موجود: مفيش سبب «الصف مش موجود»', miss2.slice(0, 220));
T.ok(!BOL.gateReasons(snap2, {}).some((r) => /الصف مش موجود/.test(String(r))), 'بوابة الطباعة مفتوحة للنقلة السليمة');

// (٣) مش بيتسرب بين اللقطات: بعد ما نرجّع الربط للعرض الحقيقي السبب يمشي
D.db.prepare('UPDATE operations SET offer=? WHERE code=?').run(s2.offer, s1.op);
const snap3 = BOL.buildSnapshot(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s1.op), {});
T.ok(!/الصف مش موجود/.test((snap3.missing || []).join(' | ')), 'بعد ربط عرض موجود: السبب مشي (مفيش حالة مشتركة)', (snap3.missing || []).join(' | ').slice(0, 200));

T.done();
