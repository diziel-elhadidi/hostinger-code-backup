'use strict';
// UJ-DEP-30 — الاسترداد عند الإلغاء: قاعدة الاسترداد (كامل/نسبة/رصيد) مبنية على cancel_fee
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-DEP-30');
const D = N.bootDb();
const OC = N.req('optruck');
N.ins(D, 'parties', { code: 'CL-30', name: 'عميل إلغاء', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
N.ins(D, 'offers', { code: 'OF-30', client: 'CL-30', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: 10000, trucks_needed: 1, currency: 'EGP', is_test: 0 });
N.ins(D, 'operations', { code: 'OP-30', offer: 'OF-30', client: 'CL-30', status: 'جديد', start_date: '2026-12-25', c_rate: 10000, qty: 1, calc: 'مقطوع', is_test: 0 });
const res = OC.cancelOp('OP-30', { username: 'ops1' }, { reason: 'العميل ألغى النقلة قبل التحرك' });
N.ok(res.ok === true && res.status === 'ملغاة', 'النقلة اتلغت', res);
const row = D.db.prepare('SELECT cancel_fee, cancel_fee_state FROM operations WHERE code=?').get('OP-30');
N.ok(row && row.cancel_fee_state === 'لا رسوم' && (row.cancel_fee || 0) === 0, 'إلغاء قبل التحرك = مفيش رسوم', row);
const info = OC.info('OP-30');
N.ok(!!info && info.cancel_fee === 0, 'info بيرجّع رسوم الإلغاء', info && info.cancel_fee);
// قاعدة الاسترداد: لازم دالة بتحدد كامل/نسبة/رصيد من cancel_fee — مفيش موديول استرداد في الريبو
let mod = null;
for (const m of ['depositrefund', 'refund', 'cancelrefund', 'refundrule']) { try { N.req(m); mod = m; break; } catch (e) { } }
N.ok(!!mod, 'قاعدة الاسترداد (كامل/نسبة/رصيد) موجودة كدالة بتقرأ cancel_fee', mod || 'مفيش دالة استرداد في الريبو: optruck.cancelOp بيسجل cancel_fee/cancel_fee_state وخلاص (optruck.js:94)، وcompute.js:429-432 بيحسب cancel_fee_state بس. مفيش تحويل لـ(كامل/نسبة/رصيد)');
N.done();
