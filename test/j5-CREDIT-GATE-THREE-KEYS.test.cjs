'use strict';
// CREDIT-GATE-THREE-KEYS (المرحلة ٥): قرار الائتمان من مصدر واحد.
//   قبل: إعداد credit_gate_mode · متغير بيئة CREDIT_GATE_MODE · مفتاح credit_gate_off بيلغي الاتنين.
//   المطلوب: الوضع من الإعداد، والمفتاح القديم مايلغيش وضع مكتوب.
const N = require('./_named')('CREDIT-GATE-THREE-KEYS');
const H = require('./_evharness').boot('j5-3keys');
const CG = require('../credit-gate');
const C = require('../collect');
const D = H.D;
(async () => {
  D.setSetting('credit_gate_mode', 'warn');
  N.ok(CG.mode() === 'warn', 'الإعداد warn ⇒ الوضع warn', CG.mode());
  N.ok(C.creditMode() === 'warn', 'collect.creditMode بيقرا نفس الإعداد (مصدر واحد)', C.creditMode());
  D.setSetting('credit_gate_mode', 'block');
  D.setSetting('credit_gate_off', 'on');
  N.ok(CG.mode() === 'block', 'مفتاح credit_gate_off=on مايلغيش وضع block مكتوب', CG.mode());
  D.setSetting('credit_gate_off', 'off');
  D.setSetting('credit_gate_mode', 'off');
  N.ok(CG.mode() === 'off', 'إعداد off ⇒ الوضع off', CG.mode());
  D.setSetting('credit_gate_mode', 'قيمة غلط');
  N.ok(CG.mode() === 'block', 'قيمة غلط في الإعداد ⇒ منع (block)', CG.mode());
  D.setSetting('credit_gate_off', 'on');
  N.ok(CG.mode() === 'block', 'قيمة غلط + المفتاح القديم on ⇒ لسه منع', CG.mode());
  N.done();
})();
