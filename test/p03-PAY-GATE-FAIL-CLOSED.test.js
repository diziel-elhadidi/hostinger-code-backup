'use strict';
// PAY-GATE-FAIL-CLOSED — لو حساب النقلة وقع، البوابة تقفل مش تفتح.
const DIR = require('./_drill').mk('p03failclosed-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03failclosed');
const D = H.D;
const PG = require('../paygate');
const K = require('../compute');

D.setSetting('load_pay_gate_mode', 'block', { username: 'test' });
const orig = K.computeAll;
let e1 = null;
try { K.computeAll = () => { throw new Error('forced compute failure'); }; PG.guard('OP-P03', { username: 'ops1', role: 'operations' }, {}); }
catch (e) { e1 = e; }
finally { K.computeAll = orig; }
H.ok(!!e1 && e1.code === 'PAY_GATE', 'PAY-GATE-FAIL-CLOSED: وقع الحساب = البوابة مقفولة (PAY_GATE) مش مفتوحة', e1 && e1.code);
H.ok(/حساب النقلة وقع/.test(String(e1 && e1.message)), 'PAY-GATE-FAIL-CLOSED: الرسالة بتقول السبب للموظف', e1 && e1.message);

D.setSetting('load_pay_gate_mode', 'off', { username: 'test' });
const off = PG.guard('OP-P03', { username: 'ops1', role: 'operations' }, {});
H.ok(!!off && off.ok === true && off.why === 'OFF', 'PAY-GATE-FAIL-CLOSED: الإطفاء الصريح (off) هو الطريق الوحيد للفتح', JSON.stringify(off));

H.done();
