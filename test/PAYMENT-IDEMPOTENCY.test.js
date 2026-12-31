'use strict';
// ============================================================================
// test/PAYMENT-IDEMPOTENCY.test.js — بند 3150
// القاعدة: نفس مفتاح الـidempotency على نفس الحساب ونفس المسار = نفس الرد (مش دفعة تانية).
//   ومفتاح **جديد** = عملية جديدة مسموحة. أي رفض لمفتاح جديد = عميل بيدفع ومش قادر.
// الفحص سلوكي: بننادي `idem.keyOf/prior/save/replay` نفسهم وبنقيس الردود.
//   node test/PAYMENT-IDEMPOTENCY.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('idem');
const ok = H.ok;
const IDM = require('../idem');
const D = H.D;

const uid = H.user('qa-idem', 'finance');
const req = (k) => ({ headers: { 'idempotency-key': k } });

// (١) قراءة المفتاح من الترويسة
ok(IDM.keyOf(req('K-1')) === 'K-1', 'المفتاح بيتقرا من ترويسة idempotency-key', IDM.keyOf(req('K-1')));
ok(IDM.keyOf(req('X-9')) === 'X-9', 'والترويسة البديلة x-idempotency-key شغالة', IDM.keyOf(req('X-9')));
ok(IDM.keyOf({ headers: {} }) === '', 'طلب بلا مفتاح = مفتاح فاضي (مش بيرمي)', JSON.stringify(IDM.keyOf({ headers: {} })));

// (٢) نفس المفتاح = نفس الرد (replay)، مش تنفيذ تاني
ok(IDM.prior(uid, 'driver/points', 'K-1') === null, 'أول مرة: مفيش رد سابق', 'null');
IDM.save(uid, 'driver/points', 'K-1', { ok: true, amount: 500 });
const p1 = IDM.prior(uid, 'driver/points', 'K-1');
ok(!!p1 && p1.amount === 500, 'نفس المفتاح ⇒ بيرجّع نفس الرد المحفوظ', JSON.stringify(p1));
const rep = IDM.replay(p1);
ok(rep.idempotent_replay === true && rep.amount === 500, 'الرد المتكرر معلَّم idempotent_replay (العميل يعرف إنه مش تنفيذ جديد)', JSON.stringify(rep));

// (٣) مفتاح جديد = عملية جديدة (مفيش رد سابق)
const p2 = IDM.prior(uid, 'driver/points', 'K-2');
ok(p2 === null, 'مفتاح جديد ⇒ مفيش رد سابق (العملية مسموحة، مش 409)', JSON.stringify(p2));

// (٤) نفس المفتاح على مسار تاني = عملية مستقلة
const p3 = IDM.prior(uid, 'driver/sos', 'K-1');
ok(p3 === null, 'نفس المفتاح على مسار مختلف مايتلخبطش (المسار جزء من المفتاح)', JSON.stringify(p3));

// (٥) حساب تاني بنفس المفتاح = عملية مستقلة
const uid2 = H.user('qa-idem-2', 'finance');
const p4 = IDM.prior(uid2, 'driver/points', 'K-1');
ok(p4 === null, 'حساب تاني بنفس المفتاح مايتلخبطش (الحساب جزء من المفتاح)', JSON.stringify(p4));

// (٦) بلا مفتاح = مفيش تتبّع (مايوقفش الدفع)
ok(IDM.prior(uid, 'driver/points', '') === null, 'بلا مفتاح: مفيش رد سابق (مش بيمنع)', 'null');
IDM.save(uid, 'driver/points', '', { ok: true });
ok(IDM.prior(uid, 'driver/points', '') === null, 'الحفظ بلا مفتاح مايعملش صف يتلخبط بيه', 'null');

H.done();
