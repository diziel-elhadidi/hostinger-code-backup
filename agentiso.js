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
    try { const NT = require('./notify'); const ids = NT.staff(['admin', 'executive']); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'عزل بيانات: شاحنات غير مرتبطة بوكيلها', body: 'فحص العزل لقى ' + deviations.length + ' عربية في قايمة وكيل ومش مربوطة بيه. راجع التفاصيل في اللوج.', title_en: 'Isolation check: trucks not linked to their agent', body_en: 'The isolation check found ' + deviations.length + ' trucks listed for an agent but not linked to it.', url: '/staff/#/agents', tag: 'agentiso-' + Date.now() , type: 'agents'})); } catch (e) { }
    try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'agent-isolation.log'), new Date().toISOString() + ' DEVIATIONS ' + deviations.length + ' ' + JSON.stringify(deviations.slice(0, 50)) + '\n', { mode: 0o600 }); } catch (e) { }
    try { D.audit('النظام', 'agent_isolation_deviation', 'trucks', String(deviations.length), { sample: deviations.slice(0, 10) }); } catch (e) { }
  } else {
    try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'agent-isolation.log'), new Date().toISOString() + ' OK agents=' + agents.length + ' trucks=' + scanned + '\n', { mode: 0o600 }); } catch (e) { }
  }
  // فحص يسكت عندما يفشل الحساب = فحص كاذب: أي خطأ في الحساب يعني أن الفحص غير سليم
  const ok = deviations.length === 0 && errors.length === 0;
  if (errors.length) { try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'agent-isolation.log'), new Date().toISOString() + ' ERRORS ' + errors.length + ' ' + JSON.stringify(errors.slice(0, 20)) + '\n', { mode: 0o600 }); } catch (e) { } }
  if (!ok) { try { const NT = require('./notify'); const ids = NT.staff(['admin', 'executive']); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'فحص عزل الوكلاء', body: 'انحرافات: ' + deviations.length + ' · أخطاء حساب: ' + errors.length + '. راجع ops-data/agent-isolation.log', title_en: 'Agent isolation check', body_en: 'Deviations: ' + deviations.length + ' · calculation errors: ' + errors.length, url: '/staff/#/agents', tag: 'agentiso2-' + Date.now() , type: 'agents'})); } catch (e) { } }
  return { ok, agents: agents.length, trucks: scanned, deviations, errors };
}
module.exports = { check };
