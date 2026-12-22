'use strict';
// test/gate-modes-settable.test.js — بوابة بتقرا إعداد مش مسموح بكتابته = بوابة مطفية في المنتج.
// move_pay_gate_mode (paygate.js) مكانش في قايمة مفاتيح البوابات، فمحمد ماكانش يقدر يخليها block
// والعربية بتتحرك من غير مقدم وهو فاكرها مقفولة.
const H = require('./_evharness').boot('gatemodes');
const D = H.D;
const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');
const KEYS = ['move_pay_gate_mode', 'load_pay_gate_mode', 'payout_gate_mode', 'payplan_gate_mode'];
for (const k of KEYS) H.ok('مفتاح البوابة مسموح بكتابته: ' + k, new RegExp("'" + k + "'").test(src), 'مش في القايمة');
H.ok('القايمة بتمر على warngate.MODES (off/warn/block)', /_WM\.MODES\.includes\(v\)/.test(src), 'مفيش تحقق من القيمة');
H.ok('twofa_enforce_mode مش في القايمة (مفرداتها now/grace/deadline)', !/for \(const k of \[[^\]]*twofa_enforce_mode/.test(src), 'اتحطت غلط');
try { D.setSetting('move_pay_gate_mode', 'block'); H.ok('الكتابة بتتحفظ', String((D.getSettings() || {}).move_pay_gate_mode) === 'block', String((D.getSettings() || {}).move_pay_gate_mode)); } catch (e) { H.ok('الكتابة بتتحفظ', false, e.message); }
H.done();
