'use strict';
// ============================================================================
// GUARDS-FAIL-CLOSED — الحراس اللي بتقع لازم تقفل، مش تفتح (٢٢ ديسمبر ٢٠٢٦)
//   node test/guards-fail-closed.test.js
// لكل حارس: نرمي خطأ جوه الفحص ونتأكد إن النتيجة «مرفوض»، مش «مسموح».
// ============================================================================
const H = require('./_evharness').boot('guardfc');
const SQ = require('../salesquotes');
const C = require('../collect');
const SC = require('../scope');

const boom = new Proxy({}, { get() { throw new Error('boom'); }, has() { throw new Error('boom'); }, ownKeys() { throw new Error('boom'); } });

H.ok('١) حارس القاع: لما البوابة تقع السعر مرفوض (مش مسموح)', (() => {
  const g = SQ.manualPriceGuard(boom, 8000, { username: 'sales1', role: 'sales' }, 'سبب تجريبي طويل');
  return g.ok === false && g.code === 'GATE_ERROR';
})(), (() => { try { return JSON.stringify(SQ.manualPriceGuard(boom, 8000, { username: 'sales1', role: 'sales' }, 'x')); } catch (e) { return 'threw'; } })());

H.ok('٢) حارس صرف المورد: لما الفحص يقع الدفعة موقوفة', (() => {
  const r = C.supplierPayBlock(boom);
  return r.blocked === true;
})(), JSON.stringify(C.supplierPayBlock(boom)));

H.ok('٢) حارس صرف المورد: السلوك العادي ما اتغيّرش', (() => {
  const okPod = C.supplierPayBlock({ code: 'OP-1', _pod: 1 });
  const noPod = C.supplierPayBlock({ code: 'OP-1', _pod: 0 });
  return okPod.blocked === false && noPod.blocked === true;
})(), JSON.stringify([C.supplierPayBlock({ code: 'OP-1', _pod: 1 }), C.supplierPayBlock({ code: 'OP-1', _pod: 0 })]));

H.ok('٢ب) قرار صرف المورد: لو قراءة النقلة نفسها رمت → موقوف', (() => {
  const r = C.supplierPayDecision(() => { throw new Error('boom'); });
  return r.blocked === true;
})(), JSON.stringify(C.supplierPayDecision(() => { throw new Error('boom'); })));

H.ok('٢ج) قرار صرف المورد: السلوك العادي زي ما هو', (() => {
  return C.supplierPayDecision(() => ({ code: 'OP-1', _pod: 1 })).blocked === false
      && C.supplierPayDecision(() => ({ code: 'OP-1', _pod: 0 })).blocked === true;
})(), 'normal');

H.ok('٣) فحص الرؤية: لما الفحص يقع مفيش رؤية', (() => SC.safeSee('parties', { code: 'CL-1' }, boom, null) === false)(), String(SC.safeSee('parties', { code: 'CL-1' }, boom, null)));

H.ok('٣) فحص الرؤية: السلوك العادي ما اتغيّرش (أدمن بيشوف)', (() => SC.safeSee('parties', { code: 'CL-1', name: 'عميل' }, { username: 'adm', role: 'admin' }, null) === true)(), String(SC.safeSee('parties', { code: 'CL-1' }, { username: 'adm', role: 'admin' }, null)));

H.ok('٣) فحص الرؤية: صف مش موجود = مفيش رؤية', (() => SC.safeSee('parties', null, { username: 'adm', role: 'admin' }, null) === false)(), 'null row');

H.done();
