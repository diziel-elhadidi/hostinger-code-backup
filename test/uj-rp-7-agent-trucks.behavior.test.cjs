'use strict';
// needs: empty-db
// ============================================================================
// UJ-RP-7 — كارت الوكيل بيفتح ويعرض مركباته (كان بيرمي 500)
//   العيب: كود كارت الوكيل بينادي managedTrucksOf من الموديول الغلط/من غير تعريف،
//   فالصفحة كلها كانت بترمي 500 لأي وكيل عنده مركبة — الشركة مش شايفة مركبات الوكلاء.
//   القياس سلوكي: رد المسار + محتوى قايمة المركبات.
//   الإصلاح: 0fc8d57f · الأب: 0fc8d57f^
//   node test/uj-rp-7-agent-trucks.behavior.test.cjs
// ============================================================================
const H = require('./_evharness').boot('rp7agent');
(async () => {
  H.ins('agents', { code: 'AG-RP1', name: 'وكيل RP7', status: 'نشط', trip_pct: 2, reg_fee: 500 });
  const admUid = H.user('qa-adm-rp7', 'admin');
  const ck = H.sess(admUid);
  H.ins('trucks', { code: 'TR-RP1', head_plate: 'س ص ع ٤٥٦', type: 'ستارة', status: 'نشط', approval: 'معتمد' });
  H.ins('truck_agents', { truck: 'TR-RP1', agent: 'AG-RP1', status: 'active', created_at: '2026-12-20', decided_at: '2026-12-20' });

  const r = await H.call('GET', '/api/agents/AG-RP1', { cookie: ck });
  H.ok('كارت الوكيل بيرد 200 (مش 500)', r.status === 200, r.status + ' ' + String(r.body || '').slice(0, 200));
  const j = r.json || {};
  const trucks = (j.trucks || (j.agent && j.agent.trucks) || []);
  const codes = JSON.stringify(trucks);
  H.ok('ومركبة الوكيل ظاهرة في الكارت', codes.indexOf('TR-RP1') !== -1, codes.slice(0, 240));
  const r2 = await H.call('GET', '/api/agents/AG-RP1?q=' + encodeURIComponent('TR-RP1'), { cookie: ck });
  H.ok('وبحث الوكيل بيرد 200 (مش 500)', r2.status === 200, r2.status + ' ' + String(r2.body || '').slice(0, 200));
  process.exit(H.done ? H.done() : (H.fails ? 1 : 0));
})();
