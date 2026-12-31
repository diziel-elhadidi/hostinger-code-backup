'use strict';
// ============================================================================
// ORDER-FLOW-PARTY-QUEUES — طابور لكل نوع مستخدم (٢٩ ديسمبر ٢٠٢٦)
//   عميل · مالك · وكيل · سواق · مزود خدمة · موظف عميل: كل واحد يشوف شغله هو بس،
//   ومحدش يشوف طابور نوع تاني.
//   node test/orderflow-party-queues.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('ofparty');
const D = H.D, ins = H.ins, ok = H.ok;
const OF = require(path.join(__dirname, '..', 'orderflow'));

const now = D.now();

(async () => {
  // الأطراف
  ins('parties', { code: 'CL-1', type: 'عميل مباشر', name: 'عميل واحد', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });
  ins('parties', { code: 'CL-2', type: 'عميل مباشر', name: 'عميل تاني', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });
  ins('parties', { code: 'OW-1', type: 'مالك', owner_class: 'فرد', name: 'مالك عربية', status: 'نشط', approval: 'معتمد', created_at: now });
  ins('parties', { code: 'AG-1', type: 'بروكر', name: 'وكيل', status: 'نشط', approval: 'معتمد', created_at: now });
  ins('parties', { code: 'SP-1', type: 'مورد', supplier_class: 'خدمة', name: 'مزود خدمة', status: 'نشط', approval: 'معتمد', created_at: now });
  ins('parties', { code: 'CL-3', type: 'عميل مباشر', name: 'عميل الوكيل', status: 'نشط', approval: 'معتمد', client_class: 'فرد', agent: 'AG-1', created_at: now });
  // شغل كل نوع
  ins('offers', { code: 'ORD-CL1', date: '2026-12-29', client: 'CL-1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'معتمد', created_at: now, is_test: 0 });
  ins('offers', { code: 'ORD-CL2', date: '2026-12-29', client: 'CL-2', from_place: 'قنا', to_place: 'سوهاج', status: 'جديد', approval: 'معتمد', created_at: now, is_test: 0 });
  ins('offers', { code: 'ORD-AG1', date: '2026-12-29', client: 'CL-3', agent_code: 'AG-1', from_place: 'طنطا', to_place: 'دمياط', status: 'جديد', approval: 'معتمد', created_at: now, is_test: 0 });
  ins('trucks', { code: 'TR-OW1', head_plate: 'م ل ك 111', type: 'تريلا', owner1: 'OW-1', approval: 'معتمد', head_exp: '2027-01-01', insurance_exp: '2027-01-01', created_at: now });
  ins('trucks', { code: 'TR-OW2', head_plate: 'م ل ك 222', type: 'نقل', owner1: 'OW-1', approval: 'معتمد', head_exp: '2027-01-01', insurance_exp: '2027-01-01', created_at: now });
  ins('trucks', { code: 'TR-OTHER', head_plate: 'غ ي ر 333', type: 'نقل', owner1: 'OW-9', approval: 'معتمد', head_exp: '2027-01-01', insurance_exp: '2027-01-01', created_at: now });
  ins('supplier_quotes', { code: 'SPQ-1', offer: 'ORD-CL1', supplier: 'SP-1', status: 'بانتظار الرد', requested_at: now, updated_at: now });
  ins('supplier_quotes', { code: 'SPQ-2', offer: 'ORD-CL2', supplier: 'SP-9', status: 'بانتظار الرد', requested_at: now, updated_at: now });
  const DRV_UID = H.user('drv1', 'driver', {});
  ins('drivers', { code: 'DR-1', name: 'سواق واحد', phone: '01000000001', user_id: DRV_UID, status: 'نشط', approval: 'معتمد', created_at: now });
  ins('operations', { code: 'OP-DR1', offer: 'ORD-CL1', driver: 'DR-1', truck: 'TR-OW1', status: 'جاري التنفيذ', start_date: '2026-12-29', created_at: now });

  const qClient = OF.partyQueue({ role: 'portal', party: 'CL-1' });
  ok(qClient.kind === 'client', 'حساب العميل طابوره نوعه «عميل»', qClient.kind);
  ok(qClient.rows.length === 1 && qClient.rows[0].code === 'ORD-CL1', 'العميل يشوف طلباته هو بس', JSON.stringify(qClient.rows.map((x) => x.code)));
  ok(!qClient.rows.some((x) => x.code === 'ORD-CL2'), 'العميل مش شايف طلبات عميل تاني');

  const qClient2 = OF.partyQueue({ role: 'portal', party: 'CL-2' });
  ok(qClient2.rows.length === 1 && qClient2.rows[0].code === 'ORD-CL2', 'العميل التاني يشوف طلبه هو بس', JSON.stringify(qClient2.rows.map((x) => x.code)));

  const qOwner = OF.partyQueue({ role: 'portal', party: 'OW-1' });
  ok(qOwner.kind === 'owner', 'حساب المالك طابوره نوعه «مالك»', qOwner.kind);
  ok(qOwner.rows.map((x) => x.code).sort().join(',') === 'TR-OW1,TR-OW2', 'المالك يشوف عربياته هو بس', qOwner.rows.map((x) => x.code).join(','));

  const qAgent = OF.partyQueue({ role: 'agent', party: 'AG-1' });
  ok(qAgent.kind === 'agent', 'حساب الوكيل طابوره نوعه «وكيل»', qAgent.kind);
  ok(qAgent.rows.some((x) => x.code === 'ORD-AG1'), 'الوكيل يشوف طلبات عملائه', JSON.stringify(qAgent.rows.map((x) => x.code)));
  ok(!qAgent.rows.some((x) => x.code === 'ORD-CL1' || x.code === 'ORD-CL2'), 'الوكيل مش شايف طلبات عملاء مش بتوعه');

  const qProvider = OF.partyQueue({ role: 'portal', party: 'SP-1' });
  ok(qProvider.kind === 'provider', 'حساب مزود الخدمة طابوره نوعه «مزود خدمة»', qProvider.kind);
  ok(qProvider.rows.length === 1 && qProvider.rows[0].code === 'SPQ-1', 'مزود الخدمة يشوف طلبات عروضه هو بس', JSON.stringify(qProvider.rows.map((x) => x.code)));

  const qDriver = OF.partyQueue({ role: 'driver', id: DRV_UID });
  ok(qDriver.kind === 'driver', 'حساب السواق طابوره نوعه «سواق»', qDriver.kind);
  ok(qDriver.rows.length === 1 && qDriver.rows[0].code === 'OP-DR1', 'السواق يشوف نقلاته هو بس', JSON.stringify(qDriver.rows.map((x) => x.code)));

  // موظف عميل: نفس طابور شركته (الحساب مربوط بالطرف)
  const qEmp = OF.partyQueue({ role: 'portal', party: 'CL-1' });
  ok(qEmp.rows.every((x) => x.code === 'ORD-CL1'), 'موظف العميل يشوف طلبات شركته بس', JSON.stringify(qEmp.rows.map((x) => x.code)));

  H.done();
})();
