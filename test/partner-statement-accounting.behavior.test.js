'use strict';
// ============================================================================
// test/partner-statement-accounting.behavior.test.js — PARTNER-STATEMENT-ACCOUNTING
//   العيب: هامش الشريك كان بيتحسب `cinv - sinv`، والاتنين بيتصفّروا لحد الاعتماد الإداري
//   ⇒ كشف الشريك بيقول هامش صفر على نقلات اتعملت وفلوسها اتحركت.
//   الإصلاح `ada91515`: الهامش من `o.margin` (سعر العميل − سعر المورد) والملغاة مستبعدة.
// ============================================================================
const H = require('./_evharness').boot('pnstmt');
const D = H.D;
const PN = require('../partners');

H.ins('parties', { code: 'P1', type: 'مورد', name: 'شريك', phone: '01004445566', status: 'نشط', approval: 'معتمد' });
H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('partners', { code: 'PN-1', name: 'شريك تجريبي', kind: 'شريك', party: 'C1', share_pct: 25, status: 'نشط' });
H.ins('offers', { code: 'OF-1', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'أثاث', tons: 10, truck_type: 'تريلا ستارة', status: 'تم الاتفاق', state: 'تم الاتفاق', price: 15000, approval: 'معتمد' });
// نقلة اتعملت: عميل ١٥٫٠٠٠ · مورد ١٠٫٠٠٠ ⇒ هامش ٥٫٠٠٠ — ولسه بانتظار الاعتماد الإداري (cinv/sinv = ٠)
H.ins('operations', { code: 'OP-1', offer: 'OF-1', client: 'C1', supplier: 'P1', date: '2026-12-02', start_date: '2026-12-02', delivery_date: '2026-12-03', status: 'تم التسليم', approval: '', c_rate: 15000, s_rate: 10000, tons: 10, price: 15000, calc: 'بالوزن (طن)' });

const p = PN.performance('PN-1', '2026-12', 'EGP');
H.ok(!!p, 'PARTNER-STATEMENT: كشف الشريك رجع', !!p);
H.ok(!!(p && p.all_time && p.all_time.trips === 1), 'PARTNER-STATEMENT: النقلة داخلة الكشف', p && p.all_time && p.all_time.trips);
H.ok(!!(p && p.all_time && Number(p.all_time.margin) > 0), 'PARTNER-STATEMENT: هامش الشريك محسوب (مش صفر)', p && p.all_time && p.all_time.margin);
H.ok(!!(p && Number(p.margin) > 0), 'PARTNER-STATEMENT: هامش الشهر محسوب (مش صفر)', p && p.margin);

H.done('PARTNER-STATEMENT-ACCOUNTING');
