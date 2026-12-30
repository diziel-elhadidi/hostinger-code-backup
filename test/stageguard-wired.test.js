'use strict';
// test/stageguard-wired.test.js — 045(1): بوابة ترتيب المراحل متوصلة فعلاً في مسار السواق والمكتب.
//   البند: «الموديول موجود» ≠ «الحارس شغال». التيست ده بيثبت السلوك عبر الراوت نفسه،
//   مش وجود الملف: نقلة ناقصة مرحلة قديمة (٧) وعندها السابقة المباشرة (١٠) — لازم تترفض،
//   لأن بوابة الترتيب بتفحص السلسلة كلها مش السابقة بس. من غير النداء، الرفض مش بيحصل.
(async () => {
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('stageguard-wired');
const SG = require('../stages');
const G = require('../stageguard');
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
const drv = { id: 10, username: 'drv1', role: 'driver', party: s.driver };
const ops = { id: 11, username: 'ops1', role: 'operations' };
const t = new Date().toISOString();
const ins = D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,reason,approx) VALUES(?,?,?,?,?,?,?,?)');

// ١) الموديول لسه مصدّر — تأكيد وجود (مش إثبات سلوك)
H.ok(typeof G.check === 'function', 'stageguard.check مصدّرة', typeof G.check);

// ٢) نقلة فيها ٨ و١٠ و١٢ مسموح لها؟ لأ — ٧ ناقصة من السلسلة.
//    السابقة المباشرة لـ١٢ هي ١٠، وموجودة. فمن غير بوابة السلسلة، الطلب بيعدّي.
D.update('operations', s.op, { status: 'في الطريق' }, 'test');
ins.run(s.op, 8, t, t, 'test', 'operations', null, 1);
ins.run(s.op, 10, t, t, 'test', 'operations', null, 1);
const chain12 = G.chainOf(12);
H.ok(chain12.indexOf(7) >= 0 && SG.PREV[12] === 10, 'سلسلة ١٢ فيها ٧ والسابقة المباشرة ١٠', JSON.stringify(chain12));

const r1 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 12 });
H.ok(!r1.ok, 'سواق على نقلة ناقصة ٧ مرفوض لما يسجّل ١٢ (بوابة السلسلة شغالة)', JSON.stringify(r1));
H.ok(!SG.has(s.op, 12), 'المرحلة ١٢ مااتسجلتش بعد الرفض', JSON.stringify(SG.has(s.op, 12)));

// ٣) بعد تسجيل ٧ — نفس الطلب بيعدّي
ins.run(s.op, 7, t, t, 'test', 'operations', null, 1);
const r2 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 12 });
H.ok(r2.ok, 'نفس الطلب بيعدّي بعد ما ٧ اتسجلت (الحارس مش بيقفل الطريق الصح)', JSON.stringify(r2));

// ٤) مسار المكتب: نفس النقلة لو حاولت تنط لـ١٣ من غير ١٢ — مرفوض
const o2 = { id: 12, username: 'ops1', role: 'operations' };
const r3 = await stageRoute(['op-stages'], 'POST', o2, { code: s.op, stage: 13, reason: 'محاولة نط' });
H.ok(!r3.ok, 'المكتب مرفوض لما يسجّل ١٣ من غير ١٢', JSON.stringify(r3));

H.done();
})();
