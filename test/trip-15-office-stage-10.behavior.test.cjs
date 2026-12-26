'use strict';
// ============================================================================
// TRIP-15 / TRIP-10 — المكتب يقدر يسجّل «تحرك للتسليم» (١٠) والنقلة تتحرك لـ«في الطريق»
//   العيب: مسار المكتب كان بيقفل على «لازم «تم التحميل» تتسجل الأول» ويرجع ٤٠٠،
//   والسواق بيسجّل ٧ و٨ عادي — يعني المكتب كان عاجز عن تسجيل مرحلة السواق المتفق عليها.
//   القياس سلوكي: نفس تسلسل المسارات الحقيقية (سواق ٧ → سواق ٨ → مكتب ١٠) وبعدها
//   المرحلة مسجلة والحالة اتغيرت، والتكرار مرفوض.
//   الإصلاح: eba2104b · الأب: eba2104b^
//   node test/trip-15-office-stage-10.behavior.test.cjs
// ============================================================================
(async () => {
const { boot, harness, seed, code } = require('./_ujops');
const { D } = boot('trip15-office10');
const SG = require('../stages');
const H = harness();
const s = seed(D);
const send = (res, status, body) => { res.status = status; res.body = body; return true; };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
async function stageRoute(p, method, u, body) {
  const res = {};
  try {
    await SG.route({ req: { body: body || {}, headers: {}, method }, res, p, method, u, send, readBody: async (r) => r.body, bad, forbid, nf });
    return { ok: true, status: res.status, body: res.body };
  } catch (e) { return { ok: false, status: e.status || 500, error: e.message }; }
}
const nowISO = () => new Date().toISOString();
const drv = { id: 10, username: 'drv1', role: 'driver', party: s.driver };
const ops = { id: 11, username: 'ops1', role: 'operations' };
const setStatus = (op, st) => D.update('operations', op, { status: st }, 'test');
D.setSetting('load_pay_gate_mode', 'off');
D.setSetting('move_pay_gate_mode', 'off');
D.setSetting('bol_driver_joint_sig_gate', 'off');
function stubMod(rel, exp) { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }
stubMod('../ownerlock', { lock: () => {} });
stubMod('../commissionhold', { open: () => {} });
setStatus(s.op, 'جاري التنفيذ');
const r7 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 7, event_at: nowISO() });
H.ok('السواق سجّل وصول التحميل (٧)', r7.ok && SG.has(s.op, 7), JSON.stringify(r7).slice(0, 160));
const r8 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 8, event_at: nowISO() });
H.ok('السواق سجّل تم التحميل (٨)', r8.ok && SG.has(s.op, 8), JSON.stringify(r8).slice(0, 160));
setStatus(s.op, 'تم التحميل');
const o10 = await stageRoute(['op-stages'], 'POST', ops, { code: s.op, stage: 10, reason: 'السواق اتصل وقال إنه اتحرك والنت كان قاطع' });
H.ok('TRIP-15: المكتب سجّل «تحرك للتسليم» (١٠)', o10.ok, JSON.stringify(o10).slice(0, 200));
H.ok('والمرحلة ١٠ اتسجلت على النقلة', SG.has(s.op, 10));
const row = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op);
H.ok('وحالة النقلة بقت «في الطريق»', String(row && row.status) === 'في الطريق', JSON.stringify(row));
const ev = D.db.prepare('SELECT by_user, by_role, reason FROM op_stage_events WHERE op=? AND stage=10 AND COALESCE(void,0)=0').get(s.op);
H.ok('والصف باسم المكتب وبسببه', ev && ev.by_user === 'ops1' && ev.by_role === 'operations' && /السواق اتصل/.test(String(ev.reason)), JSON.stringify(ev));
const again = await stageRoute(['op-stages'], 'POST', ops, { code: s.op, stage: 10, reason: 'محاولة تكرار' });
H.ok('وتسجيل ١٠ تاني مرفوض', !again.ok, JSON.stringify(again).slice(0, 160));
process.exit(H.done ? H.done() : (H.fails ? 1 : 0));
})();
