'use strict';
// عزل بيانات الوكيل — فحص يومي (قرار محمد 2026-12-15 عبر Main)
// القاعدة: كل عربية الوكيل بيرجّعها لازم تكون مربوطة بيه فعلًا: طرفه في العربية (supplier/owner1/owner2)
// أو ربط مفعّل في truck_agent_links، أو تعيين مفعّل في truck_agents. أي عربية تانية = انحراف = تنبيه للإدارة.
const D = require('./db');
function check() {
  const LK = require('./links');
  const agents = D.db.prepare("SELECT code,own_party,name FROM agents WHERE status='نشط'").all();
  const deviations = [];
  const errors = [];
  let scanned = 0;
  for (const a of agents) {
    const pc = String(a.own_party || a.code || '');
    if (!pc) continue;
    let fleet = [];
    try { fleet = LK.fleetOf(a.code); } catch (e) { errors.push({ agent: a.code, error: String(e && e.message || e) }); }
    for (const t of fleet) {
      scanned++;
      const row = D.db.prepare('SELECT code,supplier,owner1,owner2,agent FROM trucks WHERE code=?').get(String(t)) || {};
      const owns = [row.supplier, row.owner1, row.owner2].map(String).includes(pc);
      const linked = !!D.db.prepare("SELECT 1 FROM truck_agent_links WHERE truck=? AND agent_party=? AND status IN ('نشط','active')").get(String(t), pc);
      const assigned = !!D.db.prepare("SELECT 1 FROM truck_agents WHERE truck=? AND agent=? AND status='active'").get(String(t), a.code);
      if (!owns && !linked && !assigned) deviations.push({ agent: a.code, party: pc, truck: String(t) });
    }
  }
  if (deviations.length) {
    try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'agent-isolation.log'), new Date().toISOString() + ' DEVIATIONS ' + deviations.length + ' ' + JSON.stringify(deviations.slice(0, 50)) + '\n', { mode: 0o600 }); } catch (e) { }
    try { D.audit('النظام', 'agent_isolation_deviation', 'trucks', String(deviations.length), { sample: deviations.slice(0, 10) }); } catch (e) { }
  } else {
    try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'agent-isolation.log'), new Date().toISOString() + ' OK agents=' + agents.length + ' trucks=' + scanned + '\n', { mode: 0o600 }); } catch (e) { }
  }
  // فحص بيسكت لما الحساب يفشل = فحص كذّاب: أي خطأ في الحساب معناه الفحص مش سليم
  const ok = deviations.length === 0 && errors.length === 0;
  if (errors.length) { try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'agent-isolation.log'), new Date().toISOString() + ' ERRORS ' + errors.length + ' ' + JSON.stringify(errors.slice(0, 20)) + '\n', { mode: 0o600 }); } catch (e) { } }
  // بند ٢٥٩ (قرار Main): الفحص بيسجل في سجل الفحوصات، مش في إشعارات المستخدم — التنبيهات للمشاكل التشغيلية بس
  try { require('./checks').log('agent_isolation', ok, 'انحرافات: ' + deviations.length + ' · أخطاء حساب: ' + errors.length, { deviations: deviations.slice(0, 20), errors: errors.slice(0, 20) }); } catch (e) { }
  return { ok, agents: agents.length, trucks: scanned, deviations, errors };
}
module.exports = { check };
