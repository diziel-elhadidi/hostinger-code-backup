'use strict';
// ============================================================================
// test/money-read-approval.behavior.test.js — MONEY-READ-APPROVAL
//   العيب: كشف عمولات الوكيل كان بيفلتر النقلات بـ`AP.isApproved` (الموافقة الإدارية)،
//   والموافقة مش حدث محاسبي — فنقلة اتسلّمت وعليها إثبات تسليم وفلوسها اتحركت كانت
//   بتطلع عمولتها **صفر** في الكشف. الإصلاح `20172ebf`: الفلتر بالحالة المحاسبية + POD.
// ============================================================================
const H = require('./_evharness').boot('moneyread');
const D = H.D;
const K = require('../compute');
const AG = require('../agent');

H.ins('agents', { code: 'A1', name: 'وكيل تجريبي', phone: '01005556677', status: 'مفعّل', trip_pct: 5, reg_fee: 0, approval: 'معتمد' });
H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
H.ins('parties', { code: 'S1', type: 'مورد', name: 'مورد', phone: '01004445566', status: 'نشط', approval: 'معتمد' });
H.ins('offers', { code: 'OF-1', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'أثاث', tons: 10, truck_type: 'تريلا ستارة', status: 'تم الاتفاق', state: 'تم الاتفاق', price: 15000, agent_code: 'A1', agent_pct: 5, approval: 'معتمد' });
// النقلة اتسلّمت وعليها إثبات تسليم، لكن **مش معتمدة إداريًا** (الوضع الحقيقي اللي العيب فيه)
H.ins('operations', { code: 'OP-1', offer: 'OF-1', client: 'C1', supplier: 'S1', date: '2026-12-02', delivery_date: '2026-12-03', status: 'تم التسليم', approval: '', c_rate: 15000, s_rate: 10000, tons: 10, price: 15000, calc: 'بالوزن (طن)' });
H.ins('attachments', { entity: 'operations', ref_code: 'OP-1', kind: 'إثبات تسليم (POD)', name: 'pod.jpg', filename: 'pod.jpg', stored: 0 });

const c = K.computeAll();
const a = D.db.prepare("SELECT * FROM agents WHERE code='A1'").get();
const st = AG.stats(c, a);
H.ok(!!st && !!st.sum, 'MONEY-READ-APPROVAL: كشف الوكيل اتحسب', !!st);
const own = (st && (st.own || st.trips)) || [];
H.ok(own.length === 1, 'MONEY-READ-APPROVAL: النقلة المسلّمة (بإثبات تسليم، بلا موافقة إدارية) داخلة الكشف', own.length);
H.ok(!!(st && st.sum && +st.sum.trip_earned + +st.sum.own_earned > 0), 'MONEY-READ-APPROVAL: العمولة مش صفر', st && st.sum && { trip_earned: st.sum.trip_earned, own_earned: st.sum.own_earned });

H.done('MONEY-READ-APPROVAL');
