'use strict';
// UJ-DEP-15 — تأكيد الوكيل للتنفيذ: تعيين العربية بيفضل «بانتظار تأكيد الوكيل» لحد ما الوكيل يأكّد
const { named } = require('./ujv-harness.cjs');
const N = named('UJ-DEP-15');
const D = N.bootDb();
const L = N.req('links');
N.ins(D, 'agents', { code: 'AG-15', name: 'وكيل', status: 'نشط', phone: '01000000015' });
N.ins(D, 'parties', { code: 'OW-15', name: 'مالك', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000000016' });
N.ins(D, 'trucks', { code: 'TR-15', head_plate: 'س س س ٥', type: 'تريلا ستارة', supplier: 'OW-15', status: 'نشط' });
N.ins(D, 'agent_owner_links', { agent: 'AG-15', party: 'OW-15', initiated_by: 'agent', status: 'active', created_at: '2026-12-01' });
const asg = L.assignAgent({ partyCode: 'OW-15', truck: 'TR-15', agentCode: 'AG-15', bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) });
const id = asg.id;
N.ok(!!id && id > 0, 'المالك عيّن وكيل للعربية', asg);
const before = D.db.prepare('SELECT status FROM truck_agents WHERE id=?').get(id);
N.ok(before.status === 'pending', 'التعيين بانتظار تأكيد الوكيل', before);
let t = null; try { L.decideAssign({ agentCode: 'AG-OTHER', id, action: 'accept', bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) }); } catch (e) { t = e; }
N.ok(!!t, 'وكيل تاني مش طرف في العلاقة ميقدرش يأكّد', t && t.message);
L.decideAssign({ agentCode: 'AG-15', id, action: 'accept', bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m), { status: 404 }) });
const after = D.db.prepare('SELECT status, decided_at FROM truck_agents WHERE id=?').get(id);
N.ok(after.status === 'active' && !!after.decided_at, 'الوكيل أكّد → التعيين مفعّل', after);
N.ok(L.agentTruckSet('AG-15').has ? L.agentTruckSet('AG-15').has('TR-15') : (L.agentTruckSet('AG-15') || []).includes('TR-15'), 'العربية بقت في شلة الوكيل بعد التأكيد', Array.from(L.agentTruckSet('AG-15') || []));
N.done();
