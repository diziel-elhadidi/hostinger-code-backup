// DEF-087 · CREATEGUARD — «تenders.convert كان بينادي createguard من غير شرط دفع ⇒ البوابة تعتبره كاش
// وتعدّي أي مبلغ». الإصلاح: شرط الدفع بيتقرا من عقد العميل (نفس transportplans.js:410-418).
// قبل الإصلاح: الدالة مش موجودة أصلًا والحارس بياخد الافتراضي ⇒ عميل آجل بحد صفر بيعدّي.
const H = require('./_evharness').boot('DEF-087-createguard');
const T = require('../tenders');
const assert = require('assert');

assert.strictEqual(typeof T.payTermsFor, 'function', 'شرط الدفع بقى دالة مقروءة من العقد — قبل الإصلاح مكانش فيه مصدر');

// ١) عقد العميل بيقول آجل ⇒ «آجل» (مش الافتراضي كاش)
H.ins('parties', { code: 'CL-087', name: 'عميل آجل', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_days: 30, is_test: 0 });
H.ins('client_contracts', { party_code: 'CL-087', kind: 'نقل', pay_terms: 'آجل', status: 'ساري', created_at: '2026-12-20', is_test: 0 });
assert.strictEqual(T.payTermsFor('CL-087'), 'آجل', 'العقد بيقول آجل ⇒ الحارس بيشوف آجل');

// ٢) عميل كاش (مفيش عقد · credit_days صفر) ⇒ «كاش»
H.ins('parties', { code: 'CL-087B', name: 'عميل كاش', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_days: 0, is_test: 0 });
assert.strictEqual(T.payTermsFor('CL-087B'), 'كاش', 'مفيش عقد وcredit_days صفر ⇒ كاش');

// ٣) عقد ملغي مايتحسبش — بيرجع لبيانات الطرف
H.ins('parties', { code: 'CL-087C', name: 'عميل بعقد ملغي', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', credit_days: 0, is_test: 0 });
H.ins('client_contracts', { party_code: 'CL-087C', kind: 'نقل', pay_terms: 'آجل', status: 'ملغى', created_at: '2026-12-20', is_test: 0 });
assert.strictEqual(T.payTermsFor('CL-087C'), 'كاش', 'العقد الملغي مايتحسبش — الرجوع لبيانات الطرف');

console.log('DEF-087 PASS ' + JSON.stringify({ contract: T.payTermsFor('CL-087'), cash: T.payTermsFor('CL-087B'), voided: T.payTermsFor('CL-087C') }));
