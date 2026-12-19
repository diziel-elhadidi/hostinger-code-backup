'use strict';
// 2026-12-19 (طلب محمد): تستات سلسلة الاعتماد — القايمة، الرفض، الاعتماد، والدليل والصلاحية.
const PF = require('../planflow');
let n = 0, f = 0;
const t = (name, fn) => { n++; try { fn(); console.log('  ✓ ' + name); } catch (e) { f++; console.log('  ✗ ' + name + ' — ' + e.message); } };
const A = (c, m) => { if (!c) throw new Error(m || 'فشل'); };
const throws = (fn, code) => { try { fn(); } catch (e) { A(e.pf === code, 'متوقع ' + code + ' وجاء ' + e.pf + ': ' + e.message); return; } throw new Error('متوقع رمي ' + code); };
const R = (k, s) => ({ code: 'TRN-651', title: 'بند', dept: 'العمليات', proof_kind: k, status: s || 'قيد التنفيذ' });

t('بند بيدخل القايمة لما حالته بانتظار المراجعة', () => {
  A(PF.inReviewQueue(R('pending_review')), 'لازم يدخل');
  A(!PF.inReviewQueue(R('none')), 'بلا دليل مش في القايمة');
  A(!PF.inReviewQueue(R('proof')), 'المعتمد مش في القايمة');
  A(!PF.inReviewQueue(R('pending_approval')), 'اللي بانتظار المالك مش في قايمة كلود');
});

t('قرار مرفوض يرجّع البند قيد التنفيذ بسببه', () => {
  const r = PF.apply(R('pending_review'), { action: 'reject', note: 'الدليل مش بيوري الشاشة', role: 'admin', who: 'claude', at: 'x' });
  A(r.set.status === 'قيد التنفيذ', 'الحالة: ' + r.set.status);
  A(r.set.proof_kind === 'none', 'الدليل اتشال');
  A(r.set.reject_reason === 'الدليل مش بيوري الشاشة', 'السبب مسجل');
});

t('قرار معتمد يقدّم البند لاعتماد المالك وبعدها مكتملة', () => {
  const r1 = PF.apply(R('pending_review'), { action: 'review', note: 'الدليل سليم', role: 'executive', who: 'claude', at: 'x' });
  A(r1.set.proof_kind === 'pending_approval', 'بعد المراجعة: ' + r1.set.proof_kind);
  const r2 = PF.apply({ ...R('pending_approval'), status: 'قيد التنفيذ' }, { action: 'approve', note: 'تمام', role: 'admin', who: 'm', at: 'x' });
  A(r2.set.proof_kind === 'proof' && r2.set.status === 'مكتملة', 'بعد الاعتماد: ' + r2.set.proof_kind + '/' + r2.set.status);
});

t('مفيش تحويل من غير دليل', () => {
  throws(() => PF.apply(R('none'), { action: 'submit', note: '', evidence: '', role: 'operations', who: 'x', at: 'x' }), 'bad');
  throws(() => PF.apply(R('pending_review'), { action: 'review', note: '', role: 'admin', who: 'x', at: 'x' }), 'bad');
  throws(() => PF.apply(R('pending_review'), { action: 'reject', note: '', role: 'admin', who: 'x', at: 'x' }), 'bad');
});

t('مفيش تحويل من غير صلاحية', () => {
  throws(() => PF.apply(R('pending_review'), { action: 'review', note: 'ok', role: 'operations', who: 'x', at: 'x' }), 'forbidden');
  throws(() => PF.apply(R('pending_approval'), { action: 'approve', role: '', who: 'x', at: 'x' }), 'forbidden');
  throws(() => PF.apply(R('pending_review'), { action: 'reject', note: 'x', role: 'sales', who: 'x', at: 'x' }), 'forbidden');
  A(PF.allowedActions(R('pending_review'), 'operations').join(',') === 'submit', 'غير المراجع مسموح له بالإرسال بس');
  A(PF.allowedActions(R('pending_review'), 'admin').includes('review'), 'الأدمن يراجع');
});

t('ترتيب الحالات: مفيش قفز من بلا دليل للاعتماد', () => {
  throws(() => PF.apply(R('none'), { action: 'approve', role: 'admin', who: 'x', at: 'x' }), 'bad');
  throws(() => PF.apply(R('pending_approval'), { action: 'review', note: 'x', role: 'admin', who: 'x', at: 'x' }), 'bad');
});

console.log((f ? '✗' : '✓') + ' ' + (n - f) + '/' + n);
process.exit(f ? 1 : 0);
