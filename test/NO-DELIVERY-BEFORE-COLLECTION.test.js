'use strict';
// NO-DELIVERY-BEFORE-COLLECTION — #23 «مفيش تحميل قبل التحصيل» (١ يناير ٢٠٢٧، أمر main)
//   قاعدة محمد: مفيش تسليم/تحميل قبل التحصيل (أو ضمان معتمد). الحارس بيقيس البوابة الحقيقية
//   (paygate.checkMove / guardMove) على نقلة حقيقية في القاعدة، مش على نص الكود:
//     نقلة من غير تحصيل معتمد ⇒ مقفولة برقم ناقص، والحارس بيرمي ٤٠٠ في وضع block.
//     وبعد قيد تحصيل معتمد بالعربون ⇒ البوابة بتفتح.
//   الفحص بيفشل بالإدخال: لو البوابة بقت fail-open (ok:true من غير تحصيل) التأكيد الأول بيقع.
// node test/NO-DELIVERY-BEFORE-COLLECTION.test.js
const H = require('./_evharness').boot('ndbc');
const D = H.D;
const PG = require('../paygate');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } };

(async () => {
try {
  H.ins('parties', { code: 'NDBC-CO', name: 'عميل فردي', type: 'عميل', client_class: 'فردي', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-NDBC', client: 'NDBC-CO', date: '2027-01-01', client_price: 10000, currency: 'EGP', c_cur: 'EGP', status: 'مقبول', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 3, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'بضائع عامة', ins_type: 'uninsured', cargo_value: 50000 });
  H.ins('operations', { code: 'OP-NDBC', offer: 'OF-NDBC', client: 'NDBC-CO', status: 'جاري التنفيذ', start_date: '2027-01-02', c_cur: 'EGP', client_price: 10000, c_rate: 10000, qty_plan: 1, from_place: 'القاهرة', to_place: 'الإسكندرية' });
  D.bump();

  // ---------- ١) من غير تحصيل: مقفولة ----------
  const comp1 = require('../compute').computeAll();
  const r1 = PG.checkMove('OP-NDBC', comp1);
  ok(r1 && r1.ok === false, '١) نقلة من غير تحصيل معتمد ⇒ البوابة مقفولة', JSON.stringify(r1).slice(0, 200));
  ok(Number(r1 && r1.missing) > 0, '٢) الناقص محسوب وأكبر من صفر', JSON.stringify({ required: r1 && r1.required, collected: r1 && r1.collected, missing: r1 && r1.missing }));
  ok(Number(r1 && r1.required) > 0, '٣) المطلوب قبل التحرك محسوب (عربون من مستحق العميل)', JSON.stringify(r1 && r1.required));

  // ---------- ٢) الحارس بيرمي في وضع block ----------
  let threw = null;
  try { PG.guardMove('OP-NDBC', { username: 'qa', name: 'qa', perms: {} }, {}, comp1); } catch (e) { threw = e; }
  ok(!!threw, '٤) guardMove بيرمي (مش بيسكت) والنقلة مش بتتحرك', threw ? String(threw.message).slice(0, 120) : 'مفيش رمي');
  ok(!!threw && (Number(threw.status) === 400 || Number(threw.status) === 409 || /تحصيل|عربون|دفع/.test(String(threw.message))), '٥) الرمي برسالة دفع مفهومة للمستخدم', threw && (threw.status + ' · ' + String(threw.message).slice(0, 120)));

  // ---------- ٣) بعد قيد تحصيل معتمد بالمطلوب: البوابة تفتح ----------
  H.ins('ledger', { date: '2027-01-02', type: 'تحصيل من عميل', party: 'NDBC-CO', operation: 'OP-NDBC', net: Number(r1.required), currency: 'EGP', review: 'معتمد', pay_proof: 'مرجع', notes: 'عربون قبل التحرك', is_test: 0 });
  D.bump();
  const comp2 = require('../compute').computeAll();
  const r2 = PG.checkMove('OP-NDBC', comp2);
  ok(r2 && r2.ok === true, '٦) بعد تحصيل معتمد بالمطلوب ⇒ البوابة اتفتحت', JSON.stringify(r2).slice(0, 200));
  ok(Number(r2 && r2.missing) <= 0.009, '٧) مفيش ناقص بعد التحصيل', JSON.stringify(r2 && r2.missing));

  // ---------- ٤) قيد غير معتمد مايفتحش البوابة ----------
  H.ins('operations', { code: 'OP-NDBC-2', offer: 'OF-NDBC', client: 'NDBC-CO', status: 'جاري التنفيذ', start_date: '2027-01-03', c_cur: 'EGP', client_price: 10000, c_rate: 10000, qty_plan: 1 });
  H.ins('ledger', { date: '2027-01-03', type: 'تحصيل من عميل', party: 'NDBC-CO', operation: 'OP-NDBC-2', net: 5000, currency: 'EGP', review: 'بانتظار المراجعة', pay_proof: 'مرجع', is_test: 0 });
  D.bump();
  const comp3 = require('../compute').computeAll();
  const r3 = PG.checkMove('OP-NDBC-2', comp3);
  ok(r3 && r3.ok === false, '٨) قيد تحصيل مش معتمد مايفتحش البوابة', JSON.stringify({ ok: r3 && r3.ok, collected: r3 && r3.collected, missing: r3 && r3.missing }));
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
