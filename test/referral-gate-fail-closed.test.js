'use strict';
// ============================================================================
// REFERRAL-GATE-FAIL-CLOSED — بوابة الدفع على مكافأة الإحالة (٢٢ ديسمبر ٢٠٢٦)
//   node test/referral-gate-fail-closed.test.js
// الفشل (مفيش snapshot / البوابة وقعت) = المكافأة blocked للمراجعة، مش مدفوعة.
// TEST-EDIT-CITES-DECISION: التصميم في 7a8301eb (نمط fail-closed) + قرار main ٢٢ ديسمبر على referral.js:205.
// ============================================================================
const H = require('./_evharness').boot('refgate');
const RF = require('../referral');
const boom = new Proxy({}, { get() { throw new Error('boom'); } });

H.ok('١) مفيش snapshot → المكافأة blocked للمراجعة (مش مدفوعة)', (() => {
  const r = RF.payGateCheck('OP-1', null);
  return r.checked === false && r.ok === false;
})(), JSON.stringify(RF.payGateCheck('OP-1', null)));

H.ok('٢) البوابة وقعت → blocked للمراجعة كمان', (() => {
  const r = RF.payGateCheck('OP-1', boom);
  return r.checked === false && r.ok === false && r.why === 'GATE_ERROR';
})(), JSON.stringify(RF.payGateCheck('OP-1', boom)));

H.ok('٣) نقلة مش موجودة (NO_OP) → البوابة مسموحة زي الأول', (() => {
  const comp = { maps: { ops: new Map() } };
  const r = RF.payGateCheck('OP-X', comp);
  return r.checked === true && r.ok === true;
})(), JSON.stringify(RF.payGateCheck('OP-X', { maps: { ops: new Map() } })));

H.done();
