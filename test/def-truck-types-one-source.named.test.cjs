'use strict';
// TRUCK-TYPES-ONE-SOURCE (٣١ ديسمبر ٢٠٢٦): قايمة أنواع الشاحنة كانت مصدرين متعارضين — meta بيعرض
// «جامبو · مبردة · ستائر · جوانب · مسطح · كونتر صب · لوبيد» ورسالة الرفض بتطلب أسماء قديمة
// («ترلة ستارة · جوانب…»). الفحص بيقارن الاتنين بالقايمة المعتمدة من محمد.
const N = require('./_named')('TRUCK-TYPES-ONE-SOURCE');
const M = require('../meta');
const CTT = require('../clienttrucktypes');
const APPROVED = ['جامبو', 'مبردة', 'ستائر', 'جوانب', 'مسطح', 'كونتر صب', 'لوبيد'];
N.ok(JSON.stringify(M.DEFAULT_LISTS.truck_types) === JSON.stringify(APPROVED), 'قايمة meta هي القايمة المعتمدة بالحرف', JSON.stringify(M.DEFAULT_LISTS.truck_types));
N.ok(JSON.stringify(CTT.APPROVED_TRUCK_TYPES) === JSON.stringify(APPROVED), 'الحارس بياخد نفس القايمة من meta', JSON.stringify(CTT.APPROVED_TRUCK_TYPES));
const missing = APPROVED.filter((t) => CTT.ALLOWED_HINT.indexOf(t) === -1);
N.ok(missing.length === 0, 'رسالة الرفض بتسرد القايمة المعتمدة كلها', JSON.stringify({ missing, hint: CTT.ALLOWED_HINT }));
N.ok(!/ترلة ستارة|تريلا جوانب/.test(CTT.ALLOWED_HINT), 'مفيش أسماء قديمة في رسالة الرفض', CTT.ALLOWED_HINT);
const shown = CTT.clientTruckTypes(M.DEFAULT_LISTS.truck_types);
N.ok(JSON.stringify(shown) === JSON.stringify(APPROVED), 'اللي بيتعرض للعميل = نفس السبعة (مفيش نوع معتمد بيتشال)', JSON.stringify(shown));
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
let threw = null; try { CTT.assertClientTruckType('صهريج', bad); } catch (e) { threw = e; }
N.ok(!!threw && /جامبو/.test(threw.message), 'النوع الممنوع لسه بيترفض برسالة فيها القايمة المعتمدة', threw && threw.message);
N.done();
