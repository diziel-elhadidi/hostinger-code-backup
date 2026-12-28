'use strict';
// test/gate-portal-gates-keyed-on-free-text.test.js — ٢٨ ديسمبر ٢٠٢٦
// GATES-KEYED-ON-FREE-TEXT على بوابة العميل — ٣ بنود من الجرد:
//   · portal.js:665  — حق الإلغاء بيتحدد بمفاتيح الحالة (مرفوض · ملغي · مقفول) مش بنص حر
//   · portal.js:1812 — التعديل مسموح في ٣ حالات بالحرف: مسودة · مُرسل · تحت المراجعة
//   · portal.js:1813 — الطلب المعتمد ممنوع يتعدل
// القرار: gates.js (`clientCanCancel` · `clientCanEditOrder`) + statuskeys (قرار GATES-194/195/197، أمر main ٢٨ ديسمبر:
// «أي رحلة مفتاحها مش cancelled تقفل التعديل، والمسلّمة كمان»). الفحص سلوكي على البوابة نفسها.
const { boot, harness } = require('./_ujops');
boot('gate-portal-gates');
const H = harness();
const G = require('../gates');
const SK = require('../statuskeys');

H.ok('البوابة بتقرا مفاتيح الحالة مش النص (statuskeys موجود ومستخدم)', typeof SK.resolveStatusKey === 'function', typeof SK.resolveStatusKey);

// ---------- portal.js:665 — حق الإلغاء ----------
// مرفوض/ملغي/مقفول بكل صيغهم العربية ⇒ مفيش إلغاء، والسبب ALREADY_CLOSED
const closedForms = ['مرفوض', 'مرفوضة', 'ملغي', 'ملغى', 'ملغية', 'مقفول', 'مقفلة'];
// كل الصيغ ممنوعة (fail-closed)، والمعروفة منها بترجع ALREADY_CLOSED — وصيغة مش في القايمة بترجع UNKNOWN_STATUS (يعني ممنوعة كمان)
const cancelBlocked = closedForms.every((st) => G.clientCanCancel({ status: st }, []).ok === false);
const knownClosed = ['مرفوض', 'ملغي', 'ملغى', 'ملغية', 'مقفول'].every((st) => G.clientCanCancel({ status: st }, []).code === 'ALREADY_CLOSED');
H.ok('الإلغاء ممنوع على المرفوض/الملغي/المقفول بكل صيغهم', cancelBlocked && knownClosed, JSON.stringify(closedForms.map((st) => [st, G.clientCanCancel({ status: st }, []).code])));

const open = G.clientCanCancel({ status: 'جديد' }, []);
H.ok('طلب جديد من غير رحلات: الإلغاء مسموح', open.ok === true && open.code === 'OK', JSON.stringify(open));
const withTrip = G.clientCanCancel({ status: 'جديد' }, [{ status: 'في الطريق' }]);
H.ok('طلب عليه رحلة بدأت: الإلغاء ممنوع', withTrip.ok === false && withTrip.code === 'TRIP_STARTED', JSON.stringify(withTrip));
const agreed = G.clientCanCancel({ status: 'تم الاتفاق', accepted_quotes: 1 }, []);
H.ok('بعد الاتفاق: مش إلغاء مباشر — طلب مراجعة للتشغيل', agreed.ok === false && agreed.code === 'AGREEMENT_REVIEW' && agreed.cancel_requested === true, JSON.stringify(agreed));
const unknown = G.clientCanCancel({ status: 'حالة مخترعة' }, []);
H.ok('حالة مش معروفة: البوابة بتقفل (fail-closed)', unknown.ok === false && unknown.code === 'UNKNOWN_STATUS', JSON.stringify(unknown));

// ---------- portal.js:1812 — التعديل مسموح في ٣ حالات ----------
const three = ['مسودة', 'جديد', 'تحت المراجعة'];
const threeOk = three.every((st) => { const r = G.clientCanEditOrder({ status: st, approval: 'بانتظار' }, []); return r.ok === true && r.code === 'OK'; });
H.ok('التعديل مسموح في الحالات التلاتة بس (مسودة · مُرسل · تحت المراجعة)', threeOk, JSON.stringify(three.map((st) => [st, G.clientCanEditOrder({ status: st, approval: 'بانتظار' }, []).code])));
const outside = ['تم الاتفاق', 'تم التسليم', 'مرفوض'];
const outsideBlocked = outside.every((st) => G.clientCanEditOrder({ status: st, approval: 'بانتظار' }, []).ok === false);
H.ok('أي حالة بره التلاتة: التعديل مقفول', outsideBlocked, JSON.stringify(outside.map((st) => [st, G.clientCanEditOrder({ status: st, approval: 'بانتظار' }, []).code])));
const started = G.clientCanEditOrder({ status: 'جديد', approval: 'بانتظار' }, [{ status: 'تم التحميل' }]);
H.ok('رحلة بدأت (حتى مش cancelled): التعديل مقفول على الكل', started.ok === false && started.code === 'TRIP_STARTED', JSON.stringify(started));

// ---------- portal.js:1813 — الطلب المعتمد ----------
const approved = G.clientCanEditOrder({ status: 'جديد', approval: 'معتمد' }, []);
H.ok('الطلب المعتمد ممنوع يتعدل', approved.ok === false && approved.code === 'ORDER_APPROVED_LOCKED', JSON.stringify(approved));
const approvedForm = G.clientCanEditOrder({ status: 'جديد', approval: 'تمت الموافقة' }, []);
H.ok('«تمت الموافقة» بتتقري معتمد (مفتاح مش نص)', approvedForm.ok === false && approvedForm.code === 'ORDER_APPROVED_LOCKED', JSON.stringify(approvedForm));
const pricedOrder = G.clientCanEditOrder({ status: 'جديد', approval: 'بانتظار', priced: true }, []);
H.ok('طلب اتسعّر: التعديل مقفول لحد طلب التعديل', pricedOrder.ok === false && pricedOrder.code === 'PENDING_PRICED', JSON.stringify(pricedOrder));

// ---------- ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): «العميل يشوف اللي بعته ويعدّله لحد ما الشركة تسعّره» ----------
// ٣ حالات كانت مش معرّفة في statuskeys ⇒ البوابة كانت بترجّع UNKNOWN_STATUS (fail-closed) فالعميل ماكانش يقدر يلغي طلبه.
const maps = { 'قيد التسعير': 'under_review', 'جاري التسعير': 'under_review', 'مرسل للعميل': 'priced' };
H.ok('الحالات التلاتة بقت معروفة بمفاتيحها', Object.keys(maps).every((st) => SK.resolveStatusKey(st).key === maps[st]), JSON.stringify(Object.keys(maps).map((st) => [st, SK.resolveStatusKey(st).key])));
H.ok('«قيد التسعير» و«جاري التسعير»: العميل يقدر يلغي طلبه', ['قيد التسعير', 'جاري التسعير'].every((st) => G.clientCanCancel({ status: st }, []).ok === true), JSON.stringify(['قيد التسعير', 'جاري التسعير'].map((st) => G.clientCanCancel({ status: st }, []).code)));
H.ok('«قيد التسعير» و«جاري التسعير»: العميل يقدر يعدّل', ['قيد التسعير', 'جاري التسعير'].every((st) => G.clientCanEditOrder({ status: st, approval: 'بانتظار' }, []).ok === true), JSON.stringify(['قيد التسعير', 'جاري التسعير'].map((st) => G.clientCanEditOrder({ status: st, approval: 'بانتظار' }, []).code)));
H.ok('«مرسل للعميل»: يتلغي (مش إلغاء مباشر بعد الاتفاق؟ لأ — لسه يقدر يلغي) ومش بيتعدل', G.clientCanCancel({ status: 'مرسل للعميل' }, []).ok === true && G.clientCanEditOrder({ status: 'مرسل للعميل', approval: 'بانتظار' }, []).code === 'PENDING_PRICED', JSON.stringify({ cancel: G.clientCanCancel({ status: 'مرسل للعميل' }, []).code, edit: G.clientCanEditOrder({ status: 'مرسل للعميل', approval: 'بانتظار' }, []).code }));

H.done();
