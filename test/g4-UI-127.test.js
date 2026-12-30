'use strict';
// test/g4-UI-127.test.js — UI-127: فورم طلب العميل ما فيهوش حقول تشغيل/حسابات:
//   عهدة · «التصفية عند التفريغ» · رقم/صلاحية التصريح · أسطر مصروف.
// الفورم = requestForm في public/app.js (بيفتح من #/request)، وفورم التشغيل = quoteHere في نفس الملف.
// القرار (٢٨ ديسمبر ٢٠٢٦): الخمسة يتنقلوا لفورم التشغيل بنفس المفاتيح · حقول التسعير والدفع تفضل في فورم العميل.
const { src, fnBody, ok, done } = require('./_g4');
const A = src('public/app.js');
const M = src('meta.js');
const P = src('portal.js');

const form = fnBody(A, 'const requestForm = async (startStep) => {');
ok(!!form, 'requestForm (فورم طلب العميل) موجود');
const f = form || '';

// ١) الخمسة مش في فورم العميل
const probes = [
  ['عهدة', /custody_amount/],
  ['التصفية عند التفريغ', /التصفية عند التفريغ/],
  // ⚠ تحديث ٢٩ ديسمبر ٢٠٢٦: «رقم/صلاحية التصريح» رجعوا لفورم العميل جوه خطوة «التصريح» —
  //   قرار محمد 282219607 («الطلب ٦ خطوات»: التلم في خطوات مش الحذف) + قاعدة إن العميل هو اللي بيصدر التصريح.
  //   القديم كان بيقيس علاج الحذف اللي سبق قرار الخطوات.
  ['أسطر مصروف', /EXP_KINDS|addExpRow/],
  ['مدة الرحلة', /trip_days/],   // ٢٨ ديسمبر ٢٠٢٦ (قرار الأب): العميل مش اللي يعرف النقلة بتاخد كام يوم
];
for (const [lbl, re] of probes) ok(!re.test(f), 'UI-127 · الفورم مفيهوش ' + lbl);
// رقم/صلاحية التصريح: في خطوة التصريح جوه الفورم، ومطويين تحت «تفاصيل إضافية» — مش وسط حقول الحجز
ok(/\bpermit_no\b/.test(f) && /\bpermit_exp\b/.test(f), 'UI-127 · رقم/صلاحية التصريح في خطوة التصريح (قرار الخطوات)');
ok(/fold\(\['مدة الرحلة', 'نوع التصريح', 'رقم التصريح', 'صلاحية التصريح'/.test(A), 'UI-127 · حقول التصريح مطوية تحت «تفاصيل إضافية»');

// ٢) الـ٨ حقول اللي محمد طلبها للشاحن لسه في الفورم وبتتبعت في الطلب
const SHIPPER = ['from_place', 'to_place', 'pickup_date', 'pickup_time', 'deliver_by', 'truck_type', 'tons', 'cargo', 'receiver_name', 'receiver_phone', 'notes', 'client_ref'];
for (const k of SHIPPER) ok(f.indexOf(k) >= 0, 'UI-127 · فورم العميل لسه فيه ' + k);
ok(/b\.from_place/.test(f) && /b\.to_place/.test(f) && /b\.deliver_by/.test(f), 'UI-127 · الطلب الخارج من الفورم فيه من/إلى/آخر ميعاد تسليم');
ok(/b\.receiver_name/.test(f) && /b\.receiver_phone/.test(f), 'UI-127 · الطلب الخارج من الفورم فيه اسم وتليفون المستلم');

// ٢-ب) الأربعة اللي قرار الأب إنها تفضل في فورم العميل (قاعدة محمد: العميل بيصدر التصريح وبيطلب أوراق التفريغ وبيختار السداد)
for (const k of ['permit_req', 'unload_papers', 'pay_method', 'pay_notes']) ok(f.indexOf(k) >= 0, 'UI-127 · ' + k + ' لسه في فورم العميل زي ما أمر الأب');

// ٣) حقول التسعير والدفع ما اتلمستش (قرار الأب: نقلها بيغيّر سلوك السيرفر)
for (const k of ['unit_price', 'pay_terms', 'calc', 'unit']) ok(f.indexOf(k) >= 0, 'UI-127 · حقل التسعير/الدفع ' + k + ' لسه في فورم العميل زي ما هو');

// ٤) المفاتيح المنتقلة معرّفة في مكان واحد
const keysBlock = (A.match(/const REQ_OPS_KEYS = \[[^\]]*\];/) || [''])[0];
ok(!!keysBlock, 'UI-127 · قايمة REQ_OPS_KEYS موجودة');
for (const k of ['custody_amount', 'settle_amount', 'pay_notes', 'unload_papers', 'permit_req', 'permit_type', 'permit_no', 'permit_exp', 'trip_days', 'pay_method']) {
  ok(keysBlock.indexOf("'" + k + "'") >= 0, 'UI-127 · المفتاح ' + k + ' في REQ_OPS_KEYS');
}
ok(/function reqOpsPayload\(/.test(A) && /function reqOpsMissing\(/.test(A), 'UI-127 · reqOpsPayload/reqOpsMissing موجودين');
ok(/reqOpsPayload\(b, w, expRows\)/.test(f), 'UI-127 · فورم العميل بيستخدم reqOpsPayload (مفيش فقدان حقول)');

// ٥) فورم التشغيل (quoteHere) فيه نفس المفاتيح
const ops = fnBody(A, 'async function quoteHere({ client, lead, name, back }) {');
ok(!!ops, 'UI-127 · فورم التشغيل quoteHere موجود');
const o = ops || '';
for (const k of ['pay_method', 'custody_amount', 'settle_amount', 'pay_notes', 'unload_papers', 'permit_req', 'permit_type', 'permit_no', 'permit_exp', 'trip_days']) {
  ok(o.indexOf("'" + k + "'") >= 0, 'UI-127 · فورم التشغيل بيحفظ ' + k);
}

// ٦) الكيان والسيرفر بيقبلوا الحقول دي (يعني الحفظ مش هيرفضها)
for (const k of ['custody_amount', 'settle_amount', 'pay_notes', 'unload_papers', 'permit_no', 'permit_exp', 'trip_days', 'pay_method', 'permit_req', 'permit_type']) {
  ok(M.indexOf("'" + k + "'") >= 0, 'UI-127 · الكيان offers معرّف فيه ' + k);
}
ok(/'custody_amount'/.test(P) && /'unload_papers'/.test(P), 'UI-127 · قايمة سماح السيرفر فيها حقول التشغيل');

done('UI-127');
