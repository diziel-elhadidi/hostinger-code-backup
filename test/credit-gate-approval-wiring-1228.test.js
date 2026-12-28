'use strict';
// ============================================================================
// CREDIT-GATE-APPROVAL-WIRING-1228 — بوابة الآجل بقت على **موافقة التأخير** (creditapproval)،
// مش على حد ائتمان العميل.
//   مصدر القرار: محمد `289691877` (عبر main ٧:١٣م): «ديزل مابتديش آجل خالص… مفيش غطاء ⇒ كاش».
//   main ٧:٢١م: «الترتيب مقبول: (١) credit-gate ← (٤) المسار ← (٣) tripsplit بالأرقام».
//   node test/credit-gate-approval-wiring-1228.test.js
// ============================================================================
const H = require('./_evharness').boot('cgapproval');
const _ok0 = H.ok.bind(H); H.ok = (c, l, x) => _ok0(c, 'CREDIT-GATE-APPROVAL-1228: ' + l, x);
const D = H.D, ins = H.ins;
const CA = require('../creditapproval');
const CG = require('../credit-gate');

ins('parties', { code: 'CL-ZERO', type: 'عميل مباشر', name: 'حد صفر', status: 'نشط', approval: 'معتمد', credit_limit: 0, credit_days: 0 });
ins('parties', { code: 'CL-LIM', type: 'عميل مباشر', name: 'حد ١٠٠ ألف', status: 'نشط', approval: 'معتمد', credit_limit: 100000, credit_days: 0 });
const off = (code, client, terms, date) => ins('offers', { code, date: date || '2026-12-20', client, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', tons: 20, trucks_needed: 1, price: 50000, unit_price: null, currency: 'جنيه', s_currency: 'جنيه', pay_terms: terms, is_test: 0 });
off('OF-CASH', 'CL-ZERO', 'كاش');
off('OF-NOAP', 'CL-LIM', 'آجل 30 يوم');
off('OF-AP', 'CL-ZERO', 'آجل 30 يوم');
off('OF-AP-OVER', 'CL-ZERO', 'آجل 30 يوم');
off('OF-AP-DUE', 'CL-ZERO', 'آجل 30 يوم');
off('OF-NOTERMS', 'CL-ZERO', '');
D.bump();

// موافقات: المورد والوكيل على الطلب ووافقوا (أقصر مدة ٣٠ يوم)
const openRec = (offer, days, amount, opened) => CA.open(D.db, {
  role: 'admin', offer, client: 'CL-ZERO', client_days: days, credit_amount: amount, at: opened || '2026-12-01T00:00:00Z', by: 'test',
  parts: [{ role: 'مورد', code: 'SUP-1', on_request: true, days: days }, { role: 'وكيل', code: 'AG-1', on_request: true, days: days + 15 }],
}, { managers: ['admin'] });
openRec('OF-AP', 30, 60000);
openRec('OF-AP-OVER', 30, 30000);
openRec('OF-AP-DUE', 5, 60000);

// ١) الكاش مااتغيّرش
let r = CG.check('OF-CASH');
H.ok(r.blocked === false && r.code === 'OK', 'عرض كاش ⇒ بيعدّي زي ما هو', { code: r.code, blocked: r.blocked });

// ٢) آجل من غير سجل موافقة ⇒ منع (كان بيعدّي على حد العميل ١٠٠٬٠٠٠)
r = CG.check('OF-NOAP');
H.ok(r.blocked === true && r.code === 'CREDIT_NO_APPROVAL', 'آجل بلا موافقة ⇒ منع بكود CREDIT_NO_APPROVAL (كان بيعدّي بحد ١٠٠٬٠٠٠)', { code: r.code, blocked: r.blocked, limit: r.limit });
H.ok(String(r.msg || '').indexOf('كاش') >= 0, 'الرسالة بتقول يبقى كاش', r.msg);

// ٣) آجل بموافقة مفتوحة ⇒ بيعدّي حتى لو حد العميل صفر (الموافقة بديل الحد)
r = CG.check('OF-AP');
H.ok(r.blocked === false && r.code === 'OK' && r.approval && r.approval.id > 0, 'آجل بموافقة مفتوحة ⇒ بيعدّي وحد العميل صفر مايمنعش', { code: r.code, limit: r.limit, approval: r.approval });

// ٤) مبلغ أكبر من المعتمد ⇒ منع
r = CG.check('OF-AP-OVER');
H.ok(r.blocked === true && r.code === 'CREDIT_APPROVAL_OVER_AMOUNT', 'مبلغ النقلة فوق المعتمد ⇒ منع', { code: r.code, amount: r.amount });

// ٥) بعد الاستحقاق ⇒ منع
r = CG.check('OF-AP-DUE');
H.ok(r.blocked === true && r.code === 'CREDIT_APPROVAL_PAST_DUE', 'نقلة بعد استحقاق الموافقة ⇒ منع', { code: r.code, approval: r.approval });

// ٦) وضع warn: بيسجّل ومابيمنعش
process.env.CREDIT_GATE_MODE = 'warn';
r = CG.check('OF-NOAP');
H.ok(r.blocked === false && r.code === 'CREDIT_NO_APPROVAL_WARN', 'وضع warn ⇒ مابيمنعش وبيعلّم', { code: r.code, blocked: r.blocked });
r = CG.check('OF-AP-DUE');
H.ok(r.blocked === false && r.code === 'CREDIT_APPROVAL_PAST_DUE_WARN', 'وضع warn على الاستحقاق ⇒ مابيمنعش وبيعلّم', { code: r.code });
process.env.CREDIT_GATE_MODE = 'block';

// ٧) البوابة مطفية ⇒ تخطي مسجل
D.setSetting('credit_gate_off', 'on', 'test');
r = CG.check('OF-NOAP');
H.ok(r.code === 'CREDIT_GATE_OFF' && r.blocked === false && r.skipped === true, 'البوابة مطفية ⇒ تخطي مسجل', { code: r.code });
const au = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='credit_gate_skip'").get();
H.ok(au.c >= 1, 'التخطي متسجل في التدقيق', au);
D.setSetting('credit_gate_off', 'off', 'test');

// ٨) شروط غير محددة ⇒ مسار الحد القديم زي ما هو (مااتغيّرش)
r = CG.check('OF-NOTERMS');
H.ok(r.code === 'CREDIT_OVER_LIMIT' && r.blocked === true, 'شروط غير محددة ⇒ مسار الحد القديم (CREDIT_OVER_LIMIT)', { code: r.code });

// ٩) موافقة ناقصة (المورد ماوافقش) ⇒ السجل مايتفتحش ⇒ البوابة تمنع
let threw = null;
try { CA.open(D.db, { role: 'admin', offer: 'OF-X', client_days: 30, parts: [{ role: 'مورد', code: 'SUP-2', on_request: true, days: 0 }] }, { managers: ['admin'] }); } catch (e) { threw = e; }
H.ok(threw && threw.code === 'PARTY_NOT_APPROVED', 'طرف على الطلب ماوافقش ⇒ مفيش سجل (PARTY_NOT_APPROVED)', threw && threw.code);
H.ok(CA.activeFor(D.db, 'OF-X') === null, 'ومفيش سجل مفتوح للطلب ده ⇒ البوابة هتمنع', CA.activeFor(D.db, 'OF-X'));

// ١٠) التمديد بإصدار جديد بيعدّي، والقديم بيتقفل
const ext = CA.extend(D.db, CG.check('OF-AP-DUE').approval.id, { role: 'admin', client_days: 30, credit_amount: 60000, at: '2026-12-10T00:00:00Z', by: 'test', parts: [{ role: 'مورد', code: 'SUP-1', on_request: true, days: 30 }] }, { managers: ['admin'] });
H.ok(ext && ext.version === 2 && ext.extension_of > 0, 'التمديد إصدار جديد مربوط بالأصل', { v: ext && ext.version });
r = CG.check('OF-AP-DUE');
H.ok(r.blocked === false && r.approval.id === ext.id, 'بعد التمديد ⇒ بيعدّي على الإصدار الجديد', { code: r.code, id: r.approval && r.approval.id });

const f = H.T.fail.length;
console.log('\n' + (f ? 'FAILED — ' : 'OK — ') + '✓' + H.T.pass + ' ✗' + f);
process.exit(f ? 1 : 0);
