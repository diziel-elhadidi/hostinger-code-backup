'use strict';
// ============================================================================
// DWELL-SINGLE-SOURCE — العطلة من مصدر واحد، وممنوع الاتنين يتحسبوا.
//   مصدر القرار: محمد ٢٨ ديسمبر ٧:٤٧م («شاشة العطلة هي المعتمد، والقديم c_det يتشال، ممنوع
//   يتحسبوا الاتنين») + تصحيح main ٧:٥١م (c_det يتصفّر **بس** لما فيه سطر معتمد فعلاً على الشاشة،
//   وإلا يفضل ويتعلم للمراجعة dwell_no_approved_screen).
//   الأربع حالات: معتمد+c_det (الشاشة تكسب) · معتمد بس · c_det بس (يفضل) · لا ده ولا ده.
//   node test/dwell-single-source-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('dwell-single');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'DWELL-SINGLE-SOURCE: ' + l, x);
const D = H.D, ins = H.ins;
const C = require('../compute');

ins('parties', { code: 'CL-DW', type: 'عميل مباشر', name: 'عميل العطلة', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
const mk = (n, extra) => {
  const off = 'OF-DW' + n, op = 'OP-DW' + n;
  ins('offers', { code: off, date: '2026-12-20', client: 'CL-DW', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20, trucks_needed: 1, price: 10000, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', is_test: 0 });
  ins('operations', Object.assign({ code: op, offer: off, status: 'منفذة', start_date: '2026-12-21', tons: 20, c_rate: 500, c_cur: 'جنيه', s_rate: 400, s_cur: 'جنيه', c_det: 0 }, extra || {}));
  return { off: off, op: op };
};
// أ) معتمد على الشاشة + c_det قديم ⇒ الشاشة تكسب
const A = mk(1, { dwell_system: 'dwell_fee', det_load_days: 3, det_unload_days: 0, c_det_rate: 500, dwell_fee_review: 'معتمد', dwell_fee_approved_egp: 900 });
// ب) معتمد بس (مفيش c_det)
const B = mk(2, { dwell_system: 'dwell_fee', c_det: 0, dwell_fee_review: 'معتمد', dwell_fee_approved_egp: 900 });
// ج) c_det بس (مفيش اعتماد على الشاشة) ⇒ يفضل زي ما هو
const Cc = mk(3, { dwell_system: 'dwell_fee', det_load_days: 3, det_unload_days: 0, c_det_rate: 500, dwell_fee_review: 'بانتظار الاعتماد', dwell_fee_approved_egp: 0 });
// د) لا ده ولا ده
const Dd = mk(4, { dwell_system: 'dwell_fee', c_det: 0 });
D.bump();

const R = C.computeAll();
const op = (code) => (R.R.operations || []).find((x) => x.code === code) || {};
const a = op(A.op), b = op(B.op), c = op(Cc.op), d = op(Dd.op);

// أ) الشاشة تكسب
H.ok(Number(a.c_det) === 0 && Number(a.c_det_legacy) === 1500, 'معتمد+c_det: القديم اتصفّر واتحفظ في c_det_legacy', { det: a.c_det, legacy: a.c_det_legacy });
H.ok(a.dwell_single_source === 'dwell_fee', 'معتمد+c_det: المصدر اتسجل dwell_fee', a.dwell_single_source);
H.ok(!a.dwell_no_approved_screen, 'معتمد+c_det: مفيش علامة مراجعة', a.dwell_no_approved_screen);

// ب) معتمد بس — نفس السعر بدون عطلة قديمة
H.ok(Number(b.c_det) === 0, 'معتمد بس: مفيش عطلة قديمة', b.c_det);
H.ok(Number(a.client_price) === Number(b.client_price), 'معتمد+c_det و معتمد بس بيدّوا نفس سعر العميل (مفيش تحميل مزدوج)', { a: a.client_price, b: b.client_price });

// ج) c_det بس ⇒ يفضل وبيتعلم
H.ok(Number(c.c_det) === 1500, 'c_det بس: المبلغ فضل زي ما هو (مااتلغيش)', c.c_det);
H.ok(c.dwell_no_approved_screen === true, 'c_det بس: متعلّم للمراجعة dwell_no_approved_screen', c.dwell_no_approved_screen);
H.ok(Number(c.client_price) === Number(a.client_price) + 1500, 'c_det بس: سعر العميل أعلى بـ1500 من حالة الشاشة المعتمدة', { c: c.client_price, a: a.client_price });

// د) لا ده ولا ده
H.ok(!(Number(d.c_det) > 0) && !d.dwell_no_approved_screen, 'مفيش عطلة خالص: صفر ومن غير علامة', { det: d.c_det, flag: d.dwell_no_approved_screen });

console.log('\nأرقام القياس (سعر العميل): أ معتمد+c_det=' + a.client_price + ' · ب معتمد بس=' + b.client_price + ' · ج c_det بس=' + c.client_price + ' · د لا شيء=' + d.client_price);
const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
