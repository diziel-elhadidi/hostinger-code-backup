'use strict';
// ============================================================================
// GATES-196 — بوابة إقفال التسوية بـ«موافق» و«تم التسليم»
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): دالة `canCloseSettlement` تاخد التسوية والرحلة. مسموح لما
// الاعتماد مفتاحه `approved`، ومفتاح الرحلة `delivered`، ومفيش نزاع مفتوح، والباقي صفر
// أو فيه جدول أقساط معتمد. وأي تعديل بعد الاعتماد يرجّع الاعتماد `pending` قبل أي إقفال.
// الحالة غير المعروفة = ممنوع.
//
// **حالة الربط:** كتابة الإقفال نفسها في `server.js` (سطر `settled: 'نعم'`) — والملف ده
// متجمّد ومش ملكي، فالدالة والتست جاهزين والربط مستني فك التجميد على السطر ده.
//
// التشغيل: node test/settlement-close-196.test.js
// ============================================================================
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

let G = null; try { G = require('../gates'); } catch (e) { G = null; }
const close = (s, o) => (G && typeof G.canCloseSettlement === 'function' ? G.canCloseSettlement(s, o) : { ok: null, code: 'MISSING', message_ar: '', message_en: '' });
const op = (status, extra) => Object.assign({ code: 'OP-196', status: status }, extra || {});

console.log('== GATES-196: القرار ==');
ok('GATES-196 canCloseSettlement موجودة ومصدَّرة', !!G && typeof G.canCloseSettlement === 'function');
let r = close({ approved: 'معتمد', remainder: 0 }, op('تم التسليم'));
ok('GATES-196 معتمدة ومسلّمة والباقي صفر ⇒ تتقفل', r.ok === true && r.code === 'OK_CLOSE', r);
r = close({ approved: 'معتمد', remainder: 500 }, op('تم التسليم'));
ok('GATES-196 معتمدة وفيه باقي بلا جدول ⇒ ممنوع ومستنية قرار محمد', r.ok === false && r.code === 'PENDING_REMAINDER', r);
r = close({ approved: 'معتمد', remainder: 500, installment_plan_approved: true }, op('تم التسليم'));
ok('GATES-196 باقي مع جدول أقساط معتمد ⇒ تتقفل', r.ok === true && r.code === 'OK_CLOSE', r);
r = close({ approved: 'معتمد', remainder: 0 }, op('جاري التنفيذ'));
ok('GATES-196 معتمدة وغير مسلّمة ⇒ مفيش إقفال', r.ok === false && r.code === 'NOT_DELIVERED', r);
r = close({ approved: 'مسودة', remainder: 0 }, op('تم التسليم'));
ok('GATES-196 مش معتمدة ⇒ مفيش إقفال', r.ok === false && r.code === 'NOT_APPROVED', r);
r = close({ approved: 'معتمد', remainder: 0, dispute_open: true }, op('تم التسليم'));
ok('GATES-196 نزاع مفتوح ⇒ مفيش إقفال', r.ok === false && r.code === 'DISPUTE_OPEN', r);
r = close({ approved: 'معتمد', remainder: 0 }, op('ملغاة'));
ok('GATES-196 ملغية ⇒ مفيش إقفال', r.ok === false && r.code === 'CANCELLED', r);
r = close({ approved: 'معتمد', remainder: 0 }, op('حالة مخترعة'));
ok('GATES-196 حالة غير معروفة ⇒ ممنوع وتسجيل', r.ok === false && r.code === 'UNKNOWN_STATUS', r);
r = close({ approved: true, remainder: 0 }, op('delivered'));
ok('GATES-196 الاعتماد بولياني والمفتاح اللاتيني مقبولين', r.ok === true, r);
r = close({ approved: 'تم الاعتماد', remainder: 0 }, op('تم التسليم'));
ok('GATES-196 نص قديم معناه الاعتماد بيتحوّل لمفتاح approved', r.ok === true && r.approved_key === 'approved', r);
ok('GATES-196 رسالة الباقي مفيهاش أي تفصيل داخلي', !/سعر|تأمين|هامش|عمولة/.test(close({ approved: 'معتمد', remainder: 10 }, op('تم التسليم')).message_ar));

console.log('== GATES-196: الربط في راوت إقفال التسوية ==');
const SRV = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
ok('GATES-196 راوت الإقفال بيتأكد من canCloseSettlement قبل الكتابة', /canCloseSettlement\(\{ approved: 'معتمد'[\s\S]{0,400}settled: 'نعم'/.test(SRV));
ok('GATES-196 الشرط بيرمي برسالة العميل وكود السبب', /_CL\.code/.test(SRV) && /bad\(_CL\.message_ar\)/.test(SRV));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
