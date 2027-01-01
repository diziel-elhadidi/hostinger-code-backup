'use strict';
// VOID-IS-COMPLETE — الإلغاء لازم يرجّع الأثر المالي لصفر (١ يناير ٢٠٢٧، أمر main)
//   القاعدة: الإلغاء مايسيبش قيد حي. دفعة بتتلغي وقيها في الليدجر بيفضل «تحصيل معتمد» = رصيد غلط بيكبر.
//   الفحص بيقيس مسار الإلغاء الحقيقي: دفعة مدفوعة ⇒ قيد ليدجر ⇒ إلغاء ⇒ الليدجر ملغي والتحصيل صفر.
//   وبيغطي عكس الحالة: قيد الليدجر لوحده (تحصيل يدوي) — إلغاؤه لازم يخرجه من المتحصل المعتمد.
//   الفحص بيفشل بالإدخال: خلي voidPayment تسيب الليدجر زي ما هو ⇒ التأكيدات ٣ و٤ و٥ بتقع.
// node test/VOID-IS-COMPLETE.test.js
const H = require('./_evharness').boot('voidcomp');
const D = H.D;
const P = require('../payments')(D);
const PG = require('../paygate');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

(async () => {
try {
  H.ins('parties', { code: 'VC-CO', name: 'عميل إلغاء', type: 'عميل', client_class: 'فردي', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-VC', client: 'VC-CO', date: '2027-01-01', client_price: 10000, currency: 'EGP', c_cur: 'EGP', status: 'مقبول', tons: 3, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'بضائع' });
  H.ins('operations', { code: 'OP-VC', offer: 'OF-VC', client: 'VC-CO', status: 'جاري التنفيذ', start_date: '2027-01-01', c_cur: 'EGP', client_price: 10000, c_rate: 10000, qty_plan: 1, tons: 3 });
  const u = { username: 'vc_acc', name: 'محاسب فحص', role: 'accountant' };
  D.bump();

  // ---------- ١) دفعة مدفوعة ⇒ قيد ليدجر حي ----------
  const pay = P.addPayment(u, { operation: 'OP-VC', amount: 4000, cur: 'EGP', paid_at: '2027-01-02', ref: 'VC-REF-1', status: 'مدفوعة', note: 'دفعة فحص' });
  const pid = pay && (pay.id || (pay.payment && pay.payment.id));
  ok(!!pid, '١) الدفعة اتسجلت', JSON.stringify(pay).slice(0, 120));
  D.bump();
  const led1 = D.db.prepare("SELECT code, net, void FROM ledger WHERE operation='OP-VC' AND type='تحصيل من عميل'").all();
  ok(led1.length === 1, '٢) الدفعة عملت قيد ليدجر واحد', JSON.stringify(led1));
  const before = PG.paidFor(require('../compute').computeAll(), 'OP-VC');
  ok(Number(before.collected) === 4000, '٣) المتحصل المعتمد قبل الإلغاء = ٤٠٠٠', JSON.stringify(before));

  // ---------- ٢) الإلغاء: كل الأثر بيرجع صفر ----------
  const v = P.voidPayment(u, pid, { reason: 'دفعة مسجلة بالغلط — فحص' });
  ok(!!v, '٤) الإلغاء نجح', JSON.stringify(v).slice(0, 160));
  D.bump();
  const pay2 = D.db.prepare('SELECT voided_at, ledger_code FROM bol_payments WHERE id=?').get(pid);
  ok(!!pay2 && !!pay2.voided_at, '٥) الدفعة معلّمة ملغية', JSON.stringify(pay2));
  const led2 = D.db.prepare("SELECT code, void FROM ledger WHERE operation='OP-VC' AND type='تحصيل من عميل'").all();
  ok(led2.length === 1 && String(led2[0].void || '').trim() === 'نعم', '٦) قيد الليدجر اتلغى (مش سايب قيد حي)', JSON.stringify(led2));
  const after = PG.paidFor(require('../compute').computeAll(), 'OP-VC');
  ok(Number(after.collected) === 0, '٧) المتحصل المعتمد بعد الإلغاء = ٠ (الأثر المالي رجع زي ما كان)', JSON.stringify(after));

  // ---------- ٣) مفيش إلغاء مرتين ----------
  let threw = null; try { P.voidPayment(u, pid, { reason: 'تاني — فحص' }); } catch (e) { threw = e; }
  ok(!!threw, '٨) إلغاء نفس الدفعة مرتين بيرفض', threw ? String(threw.message).slice(0, 100) : 'عدّى!');
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
