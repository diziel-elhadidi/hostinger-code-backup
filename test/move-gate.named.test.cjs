'use strict';
// ============================================================================
// MOVE-GATE — شروط «تحرك للحمولة» بتقارن معنى موافقة العميل مش تهجئتها
//   العيب: شرط موافقة العميل كان `client_ok === 'موافق'` بالحرف، فقيمة زي «موافقة»
//   أو «معتمد» كانت بتقفل التحرك رغم إن العميل وافق ⇒ شاحنة واقفة على تهجئة.
//   التيست: نفس النقلة بثلاث صيغ للموافقة ⇒ الشرط متحقق في التلاتة، والرفض يفضل مرفوض.
//   الأب: 73bf51e0^ · الإصلاح: 73bf51e0
// ============================================================================
const H = require('./_evharness').boot('move-gate');
const CODE = 'MOVE-GATE';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const MG = require('../movegate');
const clientCond = (v) => {
  const r = MG.readiness({ has_truck: true, has_driver: true, client_ok: v, accept_state: 'accepted', deposit: { mode: 'off' }, permits: [] });
  const cond = (r.conditions || r.cond || []).find((c) => c.key === 'client');
  return cond || null;
};

(async () => {
  for (const v of ['موافق', 'موافقة', 'معتمد']) {
    const c = clientCond(v);
    ok(!!c && c.ok === true, '«' + v + '» ⇒ موافقة العميل متحققة', c && JSON.stringify(c));
  }
  const no = clientCond('مرفوض');
  ok(!!no && no.ok === false, '«مرفوض» ⇒ الشرط مش متحقق (فحص تحكّم)', no && JSON.stringify(no));
  const empty = clientCond('');
  ok(!!empty && empty.ok === false, 'من غير رد ⇒ الشرط مش متحقق', empty && JSON.stringify(empty));

  H.done(null, { pass, fail });
})();
