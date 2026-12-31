'use strict';
// PAPER-BOL-FEE-SETTING — رسم البوليصة الورقي: رقم واحد من الإعدادات (bolfee.js) مش ثابت في الكود.
const DIR = require('./_drill').mk('p03bolfee-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03bolfee');
const D = H.D;
const B = require('../bolfee');
const M = require('../meta');

H.ok(Number(M.DEFAULT_SETTINGS.paper_bol_fee) === 250, 'PAPER-BOL-FEE-SETTING: الافتراضي ٢٥٠ من meta.DEFAULT_SETTINGS', M.DEFAULT_SETTINGS.paper_bol_fee);
H.ok(Number(B.defaultFee()) === 250, 'PAPER-BOL-FEE-SETTING: bolfee.defaultFee بترجع ٢٥٠', B.defaultFee());
const f1 = B.feeFor('OP-P03-BOL');
H.ok(Number(f1.fee) === 250, 'PAPER-BOL-FEE-SETTING: feeFor بترجع نفس الرقم للطلب', JSON.stringify(f1));
D.setSetting('paper_bol_fee', 300, { username: 'test' });
const f2 = B.feeFor('OP-P03-BOL');
H.ok(Number(f2.fee) === 300, 'PAPER-BOL-FEE-SETTING: تغيير الإعداد بيغيّر الرسم فورًا (مصدر واحد)', JSON.stringify(f2));

H.done();
