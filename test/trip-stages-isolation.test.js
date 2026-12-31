// ITEM: TRIP-11
'use strict';
(async () => {
// test/trip-stages-isolation.test.js — إثبات العزل بين المراحل والأدوار (TRIP-01 … TRIP-15)
// البند: «توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل في النظام كله»
// الفحص على مسار حقيقي: نسجّل مراحل ونعمل إجراءات غير مرتبطة، ونتأكد إن:
//  ١) توقيت أي مرحلة مسجّلة ما بيتغيّرش لما مرحلة تانية تتسجل أو يتعمل مصروف/تعديل.
//  ٢) تسجيل مرحلة ما بيسجّلش ولا بيفتح مرحلة تانية.
//  ٣) كل دور بيشوف مراحله بس (العميل مراحله المعلنة، السواق ست مراحل، سواق تاني ممنوع).
//  ٤) أرقام المراحل في باقي النظام من نفس المصدر (fleet كان بيقرا وصول التسليم من «في الطريق»).
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('trip-stages-isolation');
const SG = require('../stages');
const ST = require('../stagetiming');
const H = harness();
const s = seed(D);
const T = (x) => Date.parse(x);
const now = '2026-12-20T06:00:00.000Z';

const reqOf = (body) => ({ body: body || {}, headers: {}, method: 'GET' });
const send = (res, status, body) => { res.status = status; res.body = body; return true; };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
async function timingRoute(code, u) {
  const res = {};
  try {
    await SG.route({ req: reqOf(), res, p: ['op-stages', code, 'timing'], method: 'GET', u, send, readBody: async () => ({}), bad, forbid, nf });
    return { ok: true, status: res.status, body: res.body };
  } catch (e) { return { ok: false, status: e.status || 500, error: e.message }; }
}

// ---- الأساس: مرحلتين مسجلتين ----
SG.rec(s.op, 5, { user: 'ops1', role: 'operations', event_at: '2026-12-20T05:00:00.000Z' });
SG.rec(s.op, 7, { user: 'drv', role: 'driver', event_at: '2026-12-20T05:20:00.000Z' });
const snap = () => {
  const out = {};
  for (const x of ST.timingsOf(s.op, now).stages) out[x.stage] = { start: x.started_at, due: x.due_at, dl: x.deadline_at, sla: x.sla_min, g: x.grace_min, state: x.state };
  return out;
};
const before = snap();

// ---- إجراءات غير مرتبطة تمامًا ----
SG.rec(s.op, 10, { user: 'drv', role: 'driver', event_at: '2026-12-20T05:40:00.000Z' });     // مرحلة تانية
D.insert('expenses', { date: '2026-12-20', category: 'بوابات', amount: 50, operation: s.op, status: 'بانتظار الاعتماد' }, 'acct');   // مصروف
D.update('operations', s.op, { notes: 'ملاحظة تشغيل' }, 'ops1');                              // تعديل على النقلة
D.insert('custody', { date: '2026-12-20', operation: s.op, side: 'العميل', amount: 100}, 'acct');   // سجل عهدة
const after = snap();

for (const st of [1, 5, 7]) {
  H.ok('TRIP-' + String(st).padStart(2, '0') + ': توقيتها ما اتغيّرش بعد تسجيل ١٠ ومصروف وعهدة وتعديل',
    JSON.stringify(before[st]) === JSON.stringify(after[st]), JSON.stringify(before[st]) + ' ≠ ' + JSON.stringify(after[st]));
}
H.ok('TRIP-10: تسجيل ١٠ ما سجّلش ٨ ولا ٩', !SG.has(s.op, 8) && !SG.has(s.op, 9), JSON.stringify([SG.has(s.op, 8), SG.has(s.op, 9)]));
H.ok('TRIP-08: مالهاش ساعة لحد ما تتسجل (مش بتستلف ساعة ١٠)', after[8].start === null, String(after[8].start));

// ---- السلسلة: ١٢ بتحتاج ١٠ مش ١١ ----
const G = require('../stageguard');
H.ok('TRIP-12: سلسلة المتطلبات فيها ١٠ ومفيهاش ١١', G.chainOf(12).indexOf(10) >= 0 && G.chainOf(12).indexOf(11) < 0, JSON.stringify(G.chainOf(12)));
H.ok('TRIP-12: المتطلبات الناقصة بعد ١٠ = ٨ و٧ بس', JSON.stringify(G.missing(s.op, 12)) === JSON.stringify([8]), JSON.stringify(G.missing(s.op, 12)));
H.ok('TRIP-11: تسجيل ١١ لوحده مش بيفتح ١٢', (() => { SG.rec(s.op, 11, { user: 'ops1', role: 'operations', event_at: '2026-12-20T05:50:00.000Z' }); return G.missing(s.op, 12).indexOf(8) >= 0; })(), JSON.stringify(G.missing(s.op, 12)));

// ---- أرقام المراحل في الأسطول من نفس المصدر ----
const F = require('../fleet');
SG.rec(s.op, 12, { user: 'drv', role: 'driver', event_at: '2026-12-20T08:00:00.000Z' });
let ft = F.stageTimes(s.op);
H.ok('TRIP-12: «وصول التسليم» في الأسطول = وقت المرحلة ١٢ (مش ١١)', ft.unload_arrived === '2026-12-20T08:00:00.000Z', JSON.stringify(ft));
H.ok('TRIP-13: «تم التسليم» لسه فاضي قبل تسجيل ١٣', ft.delivered === null, JSON.stringify(ft.delivered));
SG.rec(s.op, 13, { user: 'drv', role: 'driver', event_at: '2026-12-20T09:00:00.000Z' });
ft = F.stageTimes(s.op);
H.ok('TRIP-13: «تم التسليم» في الأسطول = وقت المرحلة ١٣', ft.delivered === '2026-12-20T09:00:00.000Z', JSON.stringify(ft));

// ---- العزل بين الأدوار ----
const staff = await timingRoute(s.op, { id: 1, username: 'ops1', role: 'operations' });
const client = await timingRoute(s.op, { id: 2, username: 'client1', role: 'portal', party: s.client });
const driver = await timingRoute(s.op, { id: 3, username: 'drv1', role: 'driver', party: s.driver });
const other = await timingRoute(s.op, { id: 4, username: 'drv2', role: 'driver', party: 'DRV-OTHER' });
H.ok('TRIP-01…TRIP-15: المكتب بيشوف ١٥ مرحلة', staff.ok && staff.body.view === 'full' && staff.body.stages.length === 15, JSON.stringify(staff.status) + ' ' + (staff.body && staff.body.view));
H.ok('TRIP-01…TRIP-15: العميل بيشوف مراحله المعلنة بس (' + SG.CLIENT_STAGES.length + ')', client.ok && client.body.view === 'client' && client.body.stages.length === SG.CLIENT_STAGES.length, JSON.stringify(client.body && client.body.stages.map((x) => x.stage)));
H.ok('TRIP-01…TRIP-15: السواق بيشوف مراحله الست بس', driver.ok && driver.body.view === 'driver' && driver.body.stages.length === SG.DRIVER_STAGES.length, JSON.stringify(driver.body && driver.body.stages.map((x) => x.stage)));
H.ok('TRIP-01…TRIP-15: سواق تاني على نفس النقلة ممنوع', !other.ok && other.status === 403, JSON.stringify(other));

H.done();
})();
