'use strict';
// LOAD-PAY-GATE-SWITCH — بوابة «مفيش تحميل قبل الدفع»: وضعها من الإعدادات مش من ثابت في الكود.
const DIR = require('./_drill').mk('p03loadgate-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03loadgate');
const D = H.D;
const PG = require('../paygate');

H.ok(PG.mode() === 'block', 'LOAD-PAY-GATE-SWITCH: الوضع الافتراضي «منع» لما المفتاح مش مضبوط', PG.mode());
D.setSetting('load_pay_gate_mode', 'off', { username: 'test' });
H.ok(PG.mode() === 'off', 'LOAD-PAY-GATE-SWITCH: مفتاح الإعدادات = off بيطفي البوابة', PG.mode());
D.setSetting('load_pay_gate_mode', 'warn', { username: 'test' });
H.ok(PG.mode() === 'warn', 'LOAD-PAY-GATE-SWITCH: مفتاح الإعدادات = warn بيسجل بس', PG.mode());
D.setSetting('load_pay_gate_mode', 'block', { username: 'test' });
H.ok(PG.mode() === 'block', 'LOAD-PAY-GATE-SWITCH: مفتاح الإعدادات = block بيمنع', PG.mode());
D.setSetting('load_pay_gate_mode', 'كلام فاضي', { username: 'test' });
H.ok(PG.mode() === 'block', 'LOAD-PAY-GATE-SWITCH: قيمة غلط بترجع للمنع مش للفتح', PG.mode());

H.done();
