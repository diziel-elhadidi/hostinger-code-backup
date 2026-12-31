'use strict';
// ============================================================================
// test/barrier-PRICING-MARKET-PRESSURE-FACTOR.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: معامل ضغط السوق في معادلة التسعير — نسبة تتعدّل من الإعدادات (عام · لكل نوع عربية ·
//   لكل خط) وتظهر في تفصيل السعر كسطر مستقل.
//   node test/barrier-PRICING-MARKET-PRESSURE-FACTOR.test.js
// ============================================================================
const B = require('./_barrier').boot('pricing-pressure');
const T = require('./_barrier').harness('PRICING-MARKET-PRESSURE-FACTOR');
const PL = require('../pricelayer');

T.ok(PL.pressureFor({}) .total === 1, 'من غير إعدادات: المعامل ١ (مفيش أثر)', PL.pressureFor({}));
B.D.setSetting('pricing_pressure', JSON.stringify({ global: 1.1, by_type: { 'تريلا': 1.2 }, by_route: { 'القاهرة>أسيوط': 0.9 } }));
const f = PL.pressureFor({ truck_type: 'تريلا', from_place: 'القاهرة', to_place: 'أسيوط' });
T.ok(Math.abs(f.total - (1.1 * 1.2 * 0.9)) < 0.001, 'عام × نوع × خط = ١٫١٨٨', f);
T.ok(f.type === 1.2 && f.route === 0.9, 'كل مستوى ظاهر لوحده', f);
const g = PL.pressureFor({ truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'أسيوط' });
T.ok(Math.abs(g.total - (1.1 * 1 * 0.9)) < 0.001, 'نوع تاني مش في القايمة = ١ (بيرجع للعام والخط)', g);
B.D.setSetting('pricing_pressure', JSON.stringify({ global: -5, by_type: { 'تريلا': 'x' } }));
T.ok(PL.pressureFor({ truck_type: 'تريلا' }).total === 1, 'قيم غلط (سالب/نص) بترجع ١ مش بتكسر المعادلة', PL.pressureFor({ truck_type: 'تريلا' }));

// المعادلة الحقيقية بتقرا المعامل وتظهره في التفصيل
B.D.setSetting('pricing_pressure', JSON.stringify({ global: 1.1 }));
B.D.setSetting('pricing_factor', '1');
B.ins('parties', { code: 'CD-PP', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
B.ins('trucks', { code: 'TR-PP', head_plate: 'ض ض ١', type: 'تريلا', status: 'متاحة' });
B.ins('offers', { code: 'OF-PP', client: 'CD-PP', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-30', tons: 20, qty_plan: 20, cargo: 'أسمنت' });
B.ins('operations', { code: 'OP-PP', offer: 'OF-PP', truck: 'TR-PP', status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 600, s_rate: 400, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', distance_km: 100, trip_hours: 2, has_custody: 'لا' });
const K = require('../compute');
const o = K.computeAll().maps.ops.get('OP-PP');
T.ok(!!o && o.pricing_pressure && Math.abs(o.pricing_pressure.total - 1.1) < 0.001, 'النقلة المحسوبة بتحمل المعامل', o && o.pricing_pressure);
T.ok(!!o && /ضغط السوق/.test(String(o.calc_price_formula || '')), 'والمعامل ظاهر كسطر في تفصيل السعر', o && o.calc_price_formula);
T.done();
