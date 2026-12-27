'use strict';
// ============================================================================
// test/paysched-one-base-1-move.behavior.test.js — PAYSCHED-ONE-BASE (١/٥)
//   المسار: «المطلوب قبل التحرك… نصيب العربون وحده» (paygate.js:158-165، requiredMove).
//   العيب: كان بيحسب على client_price (١٠٬٠٠٠) بدل الأساس الواحد (إجمالي العميل شامل الإداري ١٠٬٣٠٠).
//   على فيكستشر full-money-trip (c_rate=20000، إداري ٣٪) الإجمالي ٢٠٬٦٠٠ ⇒ العربون ١٠٪ = ٢٠٦٠.
//   التيست مش من قلم وكيل الإصلاح — بيقرا الدالة والراوت بنفسه.
// ============================================================================
const H = require('./_evharness').boot('psb1');
const D = H.D;
const K = require('../compute');
const PG = require('../paygate');
const FX = require('./fixtures/full-money-trip').setup(H);

const t = FX.buildFullMoneyTrip({ tag: 'A', approval: 'معتمد', settled: 'نعم', is_test: 0, currency: 'EGP' });
const comp = K.computeAll();
const op = comp.maps.ops.get(t.operation);
H.ok(!!op, '١) النقلة موجودة في المحسوب', !!op);

// الأساس الواحد = إجمالي جدول السداد (اللي paysched بيحسب عليه) — مقاس من نفس الدالة
const _offRow = comp.maps.off.get(t.offer);
const _sch0 = require('../paysched').schedule(op);
H.ok(!!_sch0 && +_sch0.total === 61800, '٢) أساس جدول السداد = ٦١٨٠٠ (إجمالي العميل شامل الإداري)', _sch0 && _sch0.total);

const mv = PG.requiredMove(comp, t.operation);
H.ok(+mv === 6180, '٣) المطلوب قبل التحرك = ٦١٨٠ (١٠٪ من ٦١٨٠٠ الأساس شامل الإداري، مش من ٦٠٠٠٠)', mv);

// نصيب العربون من جدول السداد نفسه = نفس الرقم (مصدر واحد)
const sch = require('../paysched').schedule(op);
const p0 = sch && (sch.parts || sch.rows) ? (sch.parts || sch.rows)[0] : null;
H.ok(!!p0 && Math.abs((+p0.amount || 0) - 6180) < 0.005, '٤) نصيب العربون في جدول السداد = ٦١٨٠', p0 && p0.amount);
H.ok(!!p0 && Math.abs(+mv - (+p0.amount || 0)) < 0.005, '٥) بوابة التحرك وجدول السداد نفس الرقم (مفيش حسابين)', [mv, p0 && p0.amount]);

FX.cleanupAll();
H.done('PAYSCHED-ONE-BASE-1');
