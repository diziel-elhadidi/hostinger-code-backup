'use strict';
// QUOTE-PRICE-APPROVAL-INHERIT — اعتماد سعر عرض المورد وتوريثه للعرض (قرار محمد ٢٥ ديسمبر ٦:٤٥ م — الاختيار أ).
//   ١) عرض بلا اعتماد: الانتقال لـ«تم الاتفاق» ⇒ مرفوض (البوابة في db.js).
//   ٢) اعتماد مدير الحساب على **عرض المورد** (approveQuote) ⇒ التوريث بيكتب اعتماد على العرض ⇒ الانتقال مقبول.
//   ٣) الاعتماد الموروث بيتسجل: ملاحظة «موروث من عرض المورد X» + تدقيق offer_price_inherited.
//   ٤) اعتماد عرض مورد بلا سعر عميل ⇒ مرفوض (زي approve على عرض بلا سعر — الرسالة ما اتلمستش).
//
// على الأب: `approveQuote` مش موجودة ⇒ الملف بيقع ⇒ خروج ١.
//   node test/quote-price-approval-inherit.named.test.cjs
const N = require('./_named')('QUOTE-PRICE-APPROVAL-INHERIT');
const H = require('./_evharness').boot('qprice');
const PA = require('../priceapprove');
const throwCode = (fn) => { try { fn(); return null; } catch (e) { return e; } };
(async () => {
  const acc = { username: 'qa_qacc', role: 'acc_mgr' };
  H.ins('parties', { code: 'QP-C1', name: 'عميل عروض', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 0, is_test: 0 });
  H.ins('parties', { code: 'QP-S1', name: 'مورد عروض', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('offers', { code: 'QP-O1', client: 'QP-C1', status: 'تفاوض', approval: 'معتمد', market: 'نعم', trucks_needed: 1, date: '2026-12-22',
    from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', currency: 'EGP', is_test: 0 });
  H.ins('supplier_quotes', { code: 'QP-Q1', offer: 'QP-O1', supplier: 'QP-S1', price: 900, client_price: 5000, commission_pct: 0, trucks: 1, status: 'تم الرد', accepted_via: 'العميل', cur: 'EGP', is_test: 0 });
  H.ins('supplier_quotes', { code: 'QP-Q2', offer: 'QP-O1', supplier: 'QP-S1', price: null, client_price: null, commission_pct: 0, trucks: 1, status: 'تم الرد', cur: 'EGP', is_test: 0 });
  H.D.bump();

  // ١) من غير اعتماد
  const e1 = throwCode(() => H.D.update('offers', 'QP-O1', { status: 'تم الاتفاق', price: 5000 }, 'qa_sales'));
  N.ok(!!e1 && e1.status === 400 && /موافق/.test(e1.message), 'من غير اعتماد ⇒ الانتقال لـ«تم الاتفاق» مرفوض', e1 && (e1.status + ' ' + e1.message));
  const st1 = H.db.prepare('SELECT status FROM offers WHERE code=?').get('QP-O1');
  N.ok(st1 && st1.status !== 'تم الاتفاق', 'الحالة ما اتغيّرتش', JSON.stringify(st1));

  // ٤) اعتماد عرض مورد بلا سعر عميل
  const e4 = throwCode(() => PA.approveQuote('QP-Q2', acc, 'محاولة'));
  N.ok(!!e4 && e4.status === 400 && /سعر/.test(e4.message), 'اعتماد عرض مورد بلا سعر عميل ⇒ مرفوض', e4 && (e4.status + ' ' + e4.message));

  // ٢) اعتماد عرض المورد ثم التوريث
  const st = PA.approveQuote('QP-Q1', acc, 'اعتماد اختبار');
  N.ok(!!st && st.approved === true && st.price > 0 && st.by === 'qa_qacc', 'اعتماد عرض المورد بيتسجل بمين وامتى وأنهي سعر (السعر اللي العميل هيدفع بيه)', JSON.stringify(st));
  const inh = PA.ensureInherited('QP-O1');
  const row = H.db.prepare("SELECT price, by, note FROM offer_price_approvals WHERE offer='QP-O1' ORDER BY id DESC LIMIT 1").get();
  N.ok(inh === true && row && Number(row.price) === st.price && /موروث من عرض المورد QP-Q1/.test(String(row.note || '')), 'التوريث بيكتب اعتماد على العرض بملاحظة «موروث» بنفس السعر', JSON.stringify({ row, st }));
  const aud = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='offer_price_inherited' AND code='QP-O1'").get();
  N.ok(aud.c > 0, 'التوريث متسجل في التدقيق (offer_price_inherited)', aud.c);
  // السعر على العرض بيتثبت قبل الانتقال (تغيير مبلغ بعد الاعتماد محتاج سبب — بوابة تانية مش موضوعنا هنا)
  H.db.prepare("UPDATE offers SET price=? WHERE code='QP-O1'").run(st.price);
  const e2 = throwCode(() => H.D.update('offers', 'QP-O1', { status: 'تم الاتفاق' }, 'qa_sales'));
  N.ok(e2 === null, 'بعد الاعتماد (الموروث) ⇒ الانتقال مقبول', e2 && (e2.status + ' ' + e2.message));

  N.done();
})();
