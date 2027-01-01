'use strict';
// CREDIT-GATE-REMOVED-UNLOGGED — تعطيل بوابة الائتمان بقى إعداد صريح + كل تخطي بيتسجل في التدقيق.
const DIR = require('./_drill').mk('p03cgate-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03cgate');
const D = H.D;
const CG = require('../credit-gate');

const audits = (act) => { try { return D.db.prepare('SELECT COUNT(*) c FROM audit WHERE action=?').get(act).c; } catch (e) { return -1; } };

H.ok(CG.gateOff() === false, 'CREDIT-GATE-REMOVED-UNLOGGED: البوابة شغالة افتراضيًا (credit_gate_off=off)', String(CG.gateOff()));

const on = CG.setGateOff(true, 'admin');
H.ok(on && on.credit_gate_off === 'on', 'CREDIT-GATE-REMOVED-UNLOGGED: التعطيل بقى إعداد صريح في النظام', JSON.stringify(on));
H.ok(String(D.getSettings().credit_gate_off) === 'on', 'CREDIT-GATE-REMOVED-UNLOGGED: الإعداد محفوظ ومقروء من getSettings');
H.ok(audits('credit_gate_disabled') >= 1, 'CREDIT-GATE-REMOVED-UNLOGGED: تعطيل البوابة اتسجل في التدقيق (credit_gate_disabled)', String(audits('credit_gate_disabled')));

const before = audits('credit_gate_skip');
const r = CG.check('OFFER-P03-NONE');
H.ok(r && r.code === 'CREDIT_GATE_OFF' && r.skipped === true, 'CREDIT-GATE-REMOVED-UNLOGGED: الفحص بيرجّع CREDIT_GATE_OFF صريح مش عدّي بالسكوت', JSON.stringify(r));
H.ok(audits('credit_gate_skip') === before + 1, 'CREDIT-GATE-REMOVED-UNLOGGED: كل تخطي بيتسجل (credit_gate_skip +1)', before + ' → ' + audits('credit_gate_skip'));

CG.setGateOff(false, 'admin');
H.ok(CG.gateOff() === false, 'CREDIT-GATE-REMOVED-UNLOGGED: إعادة التفعيل شغالة', String(CG.gateOff()));
H.ok(audits('credit_gate_enabled') >= 1, 'CREDIT-GATE-REMOVED-UNLOGGED: إعادة التفعيل اتسجلت في التدقيق');
const r2 = CG.check('OFFER-P03-NONE');
H.ok(r2 && r2.code === 'OFFER_NOT_FOUND', 'CREDIT-GATE-REMOVED-UNLOGGED: بعد التفعيل الفحص بيرجع لحساب حقيقي (العرض مش موجود)', JSON.stringify(r2));

H.done();
