'use strict';
// test/price-formula-zero-hours-1231.test.js — PRICE-FORMULA-ZERO-MULTIPLIER (٣١ ديسمبر ٢٠٢٦)
//   ساعات النقلة = ٠ كانت تخلّي calc_price = ٠ ويتعرض كأنه سعر على نقلة شغالة. صفر مش سعر.
//   node test/price-formula-zero-hours-1231.test.js
const path = require('node:path');
const H = require('./_evharness').boot('pricezero');
const D = H.D, ins = H.ins, now = D.now();
const K = require(path.join(__dirname, '..', 'compute'));

ins('parties', { code: 'CL-PZ', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل', status: 'نشط', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-PZ0', status: 'جاري التنفيذ', start_date: '2026-12-02', client: 'CL-PZ', tons: 20, distance_km: 195.7, trip_hours: 0, c_rate: 10000, created_at: now, approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'OP-PZ1', status: 'جاري التنفيذ', start_date: '2026-12-02', client: 'CL-PZ', tons: 20, distance_km: 195.7, trip_hours: 5, c_rate: 10000, created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }

const c = K.computeAll();
const zero = c.maps.ops.get('OP-PZ0'), ok1 = c.maps.ops.get('OP-PZ1');
H.ok(zero && zero.calc_price === null, 'ساعات صفر ⇒ calc_price = null (مش ٠)', zero && zero.calc_price);
H.ok(zero && /ساعات النقلة صفر/.test(String(zero.calc_price_state)), 'الحالة بتقول السبب', zero && zero.calc_price_state);
H.ok(zero && /× 0 ساعة/.test(String(zero.calc_price_formula)), 'المعادلة لسه بتعرض صفر الساعات للشفافية', zero && zero.calc_price_formula);
H.ok(ok1 && typeof ok1.calc_price === 'number' && ok1.calc_price > 0, 'ساعات > ٠ ⇒ السعر بيتحسب عادي', ok1 && ok1.calc_price);
H.ok(ok1 && !/ساعات النقلة صفر/.test(String(ok1.calc_price_state)), 'مفيش تحذير ساعات لما الحساب سليم', ok1 && ok1.calc_price_state);
H.done();
