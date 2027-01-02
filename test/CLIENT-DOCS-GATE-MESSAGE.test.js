'use strict';
// ============================================================================
// test/CLIENT-DOCS-GATE-MESSAGE.test.js — ٢ يناير ٢٠٢٧
//   البند: CLIENT-DOCS-GATE-NEEDS-APPROVAL-MESSAGE.
//   العميل بيرفع الورق كله، والطلب لسه مرفوض — والرسالة كانت تقوله «ارفعها وأعد المحاولة»
//   كأنه مرفعش، ومش بتقول إن التمام مش كفاية ولا مين يعتمد.
//   المطلوب: لما الورق مكتمل والناقص اعتماد ⇒ الرسالة تقول «اعتماد موظف المكتب» + مين يعتمد.
//   التشغيل: node test/CLIENT-DOCS-GATE-MESSAGE.test.js
// ============================================================================
const N = require('./_named')('CLIENT-DOCS-GATE-MESSAGE');
const RQ = N.req('reqquote');

// ١) الورق مكتمل — الناقص اعتماد
const onlyApproval = RQ.msgMissing('C1', { kind: 'شركة', missing: [], unapproved: ['السجل التجاري', 'البطاقة الضريبية'] });
N.ok(/اعتماد موظف/.test(onlyApproval), '١) لما الناقص اعتماد ⇒ الرسالة بتقول «اعتماد موظف»', onlyApproval.slice(0, 200));
N.ok(/المستندات أو التشغيل|موظف المستندات/.test(onlyApproval), '٢) وبتقول مين اللي يعتمد', onlyApproval.slice(0, 220));
N.ok(!/ارفعها من صفحة المستندات/.test(onlyApproval), '٣) ومش بتقول «ارفعها» وهو رافع أصلًا', onlyApproval.slice(0, 220));
N.ok(/السجل التجاري/.test(onlyApproval), '٤) وبتسمّي المستندات المستنية الاعتماد', onlyApproval.slice(0, 220));

// ٢) الضابط السالب: ناقص فعلًا ⇒ نفس النص القديم (ارفع)
const missing = RQ.msgMissing('C1', { kind: 'شركة', missing: ['البطاقة الضريبية'], unapproved: [] });
N.ok(/ارفعها من صفحة المستندات/.test(missing), '٥) ضابط سالب: ناقص فعلًا ⇒ «ارفعها من صفحة المستندات»', missing.slice(0, 200));
N.ok(!/اعتماد موظف/.test(missing), '٦) ومش بيقول اعتماد لما مفيش حاجة مستنية اعتماد', missing.slice(0, 200));

// ٣) الحالتين مع بعض: ناقص + مستني اعتماد ⇒ الاتنين في الرسالة
const both = RQ.msgMissing('C1', { kind: 'شركة', missing: ['البطاقة الضريبية'], unapproved: ['السجل التجاري'] });
N.ok(/مستندات ناقصة/.test(both) && /اعتماد موظف/.test(both), '٧) الحالتين مع بعض بيظهروا في نفس الرسالة', both.slice(0, 240));
N.done();
