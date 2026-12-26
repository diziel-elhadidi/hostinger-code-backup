'use strict';
// ============================================================================
// LOAD-PAY-GATE-SWITCH — البوابة المالية الافتراضي «مقفولة» مش مفتوحة
//   العيب: لو مفتاح الوضع مش موجود في الإعدادات (أو اتشال)، الوضع كان بيرجع warn
//   ⇒ أي حركة مالية بتعدي بتحذير. الصح في بوابة فلوس: block.
//   التيست: من غير مفتاح في الإعدادات ولا env — mode() و moveMode() لازم يقولوا block.
//   الأب: cc7c26ea^ · الإصلاح: cc7c26ea
// ============================================================================
const H = require('./_evharness').boot('load-pay-gate');
const CODE = 'LOAD-PAY-GATE-SWITCH';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  // نضمن إن مفاتيح البوابة مش موجودة (زي حالة إعداد اتشال)
  for (const k of ['pay_gate_mode', 'move_pay_gate_mode', 'MOVE_PAY_GATE_MODE']) { try { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); } catch (e) {} }
  delete process.env.MOVE_PAY_GATE_MODE;
  delete process.env.PAY_GATE_MODE;
  const PG = require('../paygate');

  const m = PG.mode();
  ok(m === 'block', 'من غير إعداد: وضع بوابة الدفع = block', m);
  const mm = PG.moveMode ? PG.moveMode() : null;
  ok(mm === 'block', 'من غير إعداد: وضع بوابة التحرك = block', mm);

  H.done(null, { pass, fail });
})();
