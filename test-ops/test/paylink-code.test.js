'use strict';
// ============================================================================
// اختبار كود المنتج ورسم المزود في روابط الدفع — من غير أي اتصال بالسيرفر
//   node test/paylink-code.test.js
// ============================================================================
const crypto = require('node:crypto');
const EK = require('../easykash');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else console.log('ok ' + label); };
const same = (got, want, label) => ok(String(got) === String(want), label, 'متوقع ' + want + ' · طلع ' + got);
const near = (got, want, label) => ok(Math.abs((+got) - (+want)) <= 0.011, label, 'متوقع ' + want + ' · طلع ' + got);

console.log('— كود المنتج من شكل اللينك —');
const CASES = [
  ['https://easykash.net//DirectPayV1/BFE5045', 'BFE5045', 'من غير www وشرطة زيادة (اللي إيزي كاش رجّعته فعلاً)'],
  ['https://www.easykash.net/DirectPayV1/BFE5045', 'BFE5045', 'الشكل القياسي بالـ www'],
  ['https://easykash.net/DirectPayV1/BFE5045', 'BFE5045', 'من غير www'],
  ['http://www.easykash.net/DirectPayV1/BFE5045', 'BFE5045', 'بروتوكول http'],
  ['https://www.easykash.net/DirectPayV1/BFE5045/', 'BFE5045', 'بشرطة في الآخر'],
  ['https://www.easykash.net//DirectPayV1//BFE5045', 'BFE5045', 'شرطتين زيادة'],
  ['  https://www.easykash.net/DirectPayV1/BFE5045?x=1  ', 'BFE5045', 'مسافات وكويري'],
  ['https://easykash.net/directpayv1/bfe5045', 'bfe5045', 'حروف صغيرة'],
];
for (const c of CASES) same(EK.productCodeOf(c[0]), c[1], c[2]);
same(EK.productCodeOf(''), '', 'لينك فاضي');
same(EK.productCodeOf(null), '', 'null');

console.log('— سماحية رسم المزود —');
near(EK.feeTolerance(5), 2, '٥ جنيه: السماحية ٢ (الحد الأدنى)');
near(EK.feeTolerance(2400), 48, '٢٤٠٠ جنيه: ٢٪ = ٤٨');
near(EK.feeTolerance(50), 2, '٥٠ جنيه: ٢٪ = ١ لكن الحد الأدنى ٢');
near(EK.feeTolerance(0), 0, 'صفر: صفر');

console.log('— تطبيق callback —');
const SECRET = 'test-secret';
const mkPayload = (o) => Object.assign({
  ProductCode: 'BFE5045', Amount: '5.00', ProductType: '1', PaymentMethod: 'Mobile Wallet',
  status: 'PAID', easykashRef: 'REF-1', customerReference: 'bol-6-deposit',
}, o);
function signed(payload) {
  const base = EK.callbackBaseString(payload);
  const sig = crypto.createHmac('sha512', SECRET).update(base, 'utf8').digest('hex');
  return Object.assign({}, payload, { signatureHash: sig });
}
function run(payload, expectedAmount, policy) {
  const rows = [];
  const store = { has: (r) => rows.some(x => x.ref === r), insert: (r) => rows.push(r) };
  const out = EK.applyCallback({ payload: signed(payload), secret: SECRET, expectedAmount, store, mismatchPolicy: policy || 'flag' });
  return { out, rows };
}

{
  const r = run(mkPayload({ Amount: '6.00', easykashRef: 'REF-FEE' }), 5);
  ok(r.out.applied && !r.out.flagged, 'زيادة ١ جنيه على ٥: مدفوعة مش معلقة');
  near(r.out.fee, 1, 'الفرق اتسجل رسم مزود = ١');
  near(r.rows[0].amount, 5, 'المبلغ على البوليصة = المستحق ٥');
  near(r.rows[0].fee, 1, 'عمود fee = ١');
  same(r.rows[0].status, 'مدفوعة', 'الحالة مدفوعة');
  ok(/رسم مزود/.test(r.rows[0].note || ''), 'الملاحظة فيها رسم مزود');
}
{
  const r = run(mkPayload({ Amount: '5.00', easykashRef: 'REF-EXACT' }), 5);
  ok(r.out.applied && !r.out.flagged, 'مبلغ مطابق: مدفوعة');
  near(r.out.fee, 0, 'مفيش رسم');
  near(r.rows[0].amount, 5, 'المبلغ ٥');
}
{
  const r = run(mkPayload({ Amount: '9.00', easykashRef: 'REF-BIG' }), 5);
  ok(r.out.flagged, 'فرق ٤ جنيه على ٥: معلقة للمراجعة');
  same(r.rows[0].status, 'معلقة', 'الحالة معلقة');
}
{
  const r = run(mkPayload({ Amount: '4.00', easykashRef: 'REF-SHORT' }), 5);
  ok(r.out.applied && !r.out.flagged, 'نقص ١ جنيه جوه السماحية: مدفوعة');
  near(r.rows[0].amount, 4, 'بنسجل اللي وصل فعلاً ٤');
  near(r.out.shortfall, 1, 'النقص ١');
}
{
  const rows = [];
  const store = { has: (x) => rows.some(y => y.ref === x), insert: (x) => rows.push(x) };
  const p1 = signed(mkPayload({ Amount: '6.00', easykashRef: 'REF-DUP' }));
  EK.applyCallback({ payload: p1, secret: SECRET, expectedAmount: 5, store, mismatchPolicy: 'flag' });
  const second = EK.applyCallback({ payload: p1, secret: SECRET, expectedAmount: 5, store, mismatchPolicy: 'flag' });
  ok(second.duplicate === true, 'نفس easykashRef تاني: duplicate');
  ok(rows.length === 1, 'صف واحد بس اتكتب');
}
{
  const rows = [];
  const store = { has: () => false, insert: (x) => rows.push(x) };
  let code = '';
  try { EK.applyCallback({ payload: Object.assign(mkPayload({}), { signatureHash: 'bad' }), secret: SECRET, expectedAmount: 5, store, mismatchPolicy: 'flag' }); }
  catch (e) { code = e.code; }
  same(code, 'BAD_SIGNATURE', 'توقيع غلط: مرفوض');
  ok(rows.length === 0, 'توقيع غلط: مفيش كتابة');
}

console.log(fails ? '\n' + fails + ' فشل' : '\nكله تمام');
process.exit(fails ? 1 : 0);
