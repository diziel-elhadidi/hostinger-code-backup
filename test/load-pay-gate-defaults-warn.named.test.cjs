'use strict';
// LOAD-PAY-GATE-DEFAULTS-WARN: من غير أي إعداد، بوابتا التحميل والتحرك «منع» مش «تحذير».
const N = require('./_named')('LOAD-PAY-GATE-DEFAULTS-WARN');
delete process.env.LOAD_PAY_GATE_MODE; delete process.env.MOVE_PAY_GATE_MODE;
const D = N.boot();
D.db.prepare("DELETE FROM settings WHERE k IN ('load_pay_gate_mode','move_pay_gate_mode')").run(); D.bump && D.bump();
const P = N.req('paygate');
N.ok(P.mode() === 'block', 'وضع بوابة التحميل الافتراضي block', P.mode());
N.ok(typeof P.moveMode === 'function' && P.moveMode() === 'block', 'وضع بوابة التحرك الافتراضي block', P.moveMode && P.moveMode());
N.done();
