'use strict';
// test/contract366.test.cjs — بند ٣٦٦: مفيش توقيع على عقد قبل المراجعة. (البوابة نفسها، مش الكيان)
const CG = require('../contractgate');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const throws = (fn, code, label) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!code || e.code === code), label, e ? e.code + ': ' + e.message : 'مفيش خطأ'); };
const draft = { code: 'CT-1', review_state: CG.STATES.WAIT, created_by: 'acc1' };

throws(() => CG.check(draft, { signed_at: '2026-12-18' }), 'CONTRACT_NOT_REVIEWED', 'توقيع عقد لسه «بانتظار المراجعة» → مرفوض');
throws(() => CG.check(draft, { signed_by: 'محمد' }), 'CONTRACT_NOT_REVIEWED', 'تسجيل الموقّع قبل المراجعة → مرفوض');
throws(() => CG.check({ review_state: CG.STATES.NO }, { sign: true }), 'CONTRACT_NOT_REVIEWED', 'توقيع عقد مرفوض → مرفوض');
ok(CG.check(draft, { notes: 'تعديل بسيط' }).ok === true, 'تعديل من غير توقيع → يعدي');
ok(CG.check({ review_state: CG.STATES.OK }, { signed_at: '2026-12-18' }).ok === true, 'عقد اتراجع → التوقيع يعدي');
ok(CG.isReviewed({ review_state: CG.STATES.OK }) === true && CG.isReviewed(draft) === false, 'isReviewed بتفرّق بين المراجَع والمنتظر');

// المراجعة نفسها
const u1 = { username: 'rev1' }, u2 = { username: 'acc1' };
throws(() => CG.review(draft, u2, CG.STATES.OK, ''), 'SELF_REVIEW', 'اللي سجّل العقد ما يراجعوش بنفسه');
throws(() => CG.review(draft, u1, CG.STATES.NO, 'لا'), 'REASON', 'رفض بلا سبب مكتوب → مرفوض');
throws(() => CG.review(draft, u1, 'تم', ''), 'BAD_STATE', 'حالة مراجعة غير معروفة → مرفوض');
const r = CG.review(draft, u1, CG.STATES.OK, '');
ok(r.review_state === CG.STATES.OK && r.review_by === 'rev1' && !!r.review_at, 'مراجعة مقبولة بتسجل مين راجع وامتى', JSON.stringify(r));
const rn = CG.review(draft, u1, CG.STATES.NO, 'سعر الشرط الجزائي غلط');
ok(rn.review_state === CG.STATES.NO && /شرط الجزائي/.test(rn.review_note), 'الرفض بيسجل السبب', JSON.stringify(rn));
throws(() => CG.review({ review_state: CG.STATES.OK, signed_at: '2026-12-18' }, u1, CG.STATES.NO, 'سبب كافٍ'), 'ALREADY_SIGNED', 'عقد اتوقّع ما يتراجعش من جديد');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
