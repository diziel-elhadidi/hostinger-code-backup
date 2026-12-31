'use strict';
// ============================================================================
// test/barrier-TRIP-FINANCING-PARTY.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: كل نقلة تتسجل بمين بيستحمل الصبر (العميل دفع · الوكيل مستحمل · العربية مستحملة)،
//   ولكل حالة سعر وعمولة، وممنوع نقلة من غير حالة (لما البوابة تتفتح).
//   node test/barrier-TRIP-FINANCING-PARTY.test.js
// ============================================================================
const B = require('./_barrier').boot('trip-financing');
const T = require('./_barrier').harness('TRIP-FINANCING-PARTY');
const F = require('../financing');

T.ok(F.KEYS.length === 3, 'تلات حالات معرّفة', F.KEYS);
T.ok(F.stateOf({ financing_state: 'client_paid' }) === 'client_paid', 'قراءة حالة العميل دفع');
T.ok(F.stateOf({ financing_state: 'الوكيل مستحمل' }) === 'agent_financed', 'قراءة الحالة بالعربي (الوكيل مستحمل)');
T.ok(F.stateOf({ financing_state: 'العربية مستحملة' }) === 'truck_financed', 'قراءة الحالة بالعربي (العربية مستحملة)');
T.ok(F.stateOf({}) === null, 'نقلة من غير حالة = null');

let threw = null;
try { F.assertFinanced({ code: 'OP-X' }); } catch (e) { threw = e; }
T.ok(!!threw && threw.code === 'TRIP_FINANCING_REQUIRED' && threw.status === 400, 'البوابة بترفض نقلة من غير حالة (٤٠٠)', threw && threw.code);
T.ok(F.assertFinanced({ financing_state: 'client_paid' }) === 'client_paid', 'وبتعدّي اللي ليه حالة');

// سعر وعمولة كل حالة
B.D.setSetting('financing_truck_markup_pct', '0.05');
B.D.setSetting('financing_brokerage_pct', '0.02');
const cash = F.apply(20000, 1400, { financing_state: 'client_paid' });
T.ok(cash.price === 20000 && cash.commission === 1400 && cash.markup === 0, 'العميل دفع: السعر والعمولة العاديين', cash);
const agent = F.apply(20000, 1400, { financing_state: 'agent_financed', agent: 'AG-7' });
T.ok(agent.price === 20000 && agent.financing_party === 'AG-7', 'الوكيل مستحمل: نفس السعر والوكيل بيتسجل طرف ممول', agent);
const truck = F.apply(20000, 1400, { financing_state: 'truck_financed' });
T.ok(Math.abs(truck.price - 21000) < 0.01, 'العربية مستحملة: السعر أعلى ٥٪ (٢١٠٠٠)', truck.price);
T.ok(Math.abs(truck.commission - 420) < 0.01, 'وعمولة ديزل وساطة ٢٪ من السعر (٤٢٠)', truck.commission);

// صفر تغيير لو الحالة مش متسجلة (النقلات القديمة ما تتأثرش)
const none = F.apply(20000, 1400, {});
T.ok(none.price === 20000 && none.commission === 1400, 'من غير حالة: مفيش أي تغيير في السعر', none);

// الحساب الحقيقي بيمشي على نفس القاعدة
F.ensureColumns(B.D.db);
B.ins('parties', { code: 'CD-F1', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
B.ins('parties', { code: 'SP-F1', name: 'مورد', type: 'مورد', status: 'نشط' });
B.ins('trucks', { code: 'TR-F1', head_plate: 'ف ف ١', type: 'تريلا', status: 'متاحة', supplier: 'SP-F1' });
B.ins('offers', { code: 'OF-F1', client: 'CD-F1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-30', tons: 20, qty_plan: 20, cargo: 'أسمنت' });
B.ins('operations', { code: 'OP-F1', offer: 'OF-F1', truck: 'TR-F1', status: 'جاري التنفيذ', start_date: '2026-12-30', c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', commission_pct: 0.07, has_custody: 'لا', financing_state: 'truck_financed' });
const K = require('../compute');
const c = K.computeAll();
const o = c.maps.ops.get('OP-F1');
T.ok(!!o && o.financing_state === 'truck_financed', 'الحساب الحقيقي بيسجل الحالة على النقلة', o && o.financing_state);
T.done();
