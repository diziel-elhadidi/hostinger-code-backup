'use strict';
(async () => {
// test/trip-stages-import-office.test.js — ٢٢ ديسمبر ٢٠٢٦
// البند: «توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل في النظام كله»
// الفحص على مسارات حقيقية:
//   ١) المكتب يسجّل «تحرك للتسليم» (١٠) من بوابة العهدة في الشاشة، والنقلة تتحرك لحالة «في الطريق».
//   ٢) بوابة العهدة بتمنع ١٠ من غير العهدة (٩).
//   ٣) الاستيراد يكتب صف المرحلة من تاريخ الكشف لو موجود، ويفضل فاضي لو مش موجود — مفيش تخمين.
//   ٤) /op-stages/<code>/timing بيعزل العرض حسب الدور: مكتب ١٥ مرحلة، عميل مراحله المعلنة، سواق ستة، سواق تاني ممنوع.
const { boot, harness, seed, code } = require('./_ujops');
const { D } = boot('trip-stages-import-office');
const SG = require('../stages');
const H = harness();
const s = seed(D);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد — tripagree.js): بوابة اتفاق العميل بتمنع بداية النقلة. التيست ده عن مراحل المكتب
// والاستيراد مش عن الاتفاق، فبيأكد الاتفاق بالمسار الحقيقي قبل المرحلة ٧.
const TA = require('../tripagree');
const CA = require('../clientapprove');
// ٢٨ ديسمبر ٢٠٢٦ (clientapprove.js / assignmentgates.js): بوابة «موافقة العميل على العربية» بتمنع المرحلة ٨.
// التيست عن ترتيب المراحل مش عن الموافقة، فبيسجل موافقة العميل بالمسار الحقيقي (staffOnBehalf) ولو مش بانتظار، بيثبتها مباشرة.
const approveTruck = (c) => { try { CA.staffOnBehalf(c, { username: 'admin', role: 'admin' }, 'اختبار ترتيب المراحل'); return true; } catch (e) { try { D.update('operations', c, { client_ok: CA.APPROVED, client_ok_at: nowISO(), client_ok_by: 'client1', client_ok_note: 'اختبار ترتيب المراحل', owner_ok: 'موافق', owner_ok_at: nowISO(), owner_ok_by: 'owner1' }, 'test'); return true; } catch (e2) { console.log('  (approve ' + c + ': ' + e2.message + ')'); return false; } } };
const agreeTrip = (c) => { try { TA.confirm({ code: c, user: { username: 'client1' }, hash: TA.card(c).hash, device: 'test' }); return true; } catch (e) { console.log('  (agree ' + c + ': ' + e.message + ')'); return false; } };
agreeTrip(s.op);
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
const client = { id: 12, username: 'client1', role: 'portal', party: s.client };
const otherDriver = { id: 14, username: 'drv2', role: 'driver', party: 'DRV-OTHER' };
const setStatus = (op, st) => D.update('operations', op, { status: st }, 'test');
// ٢٥ ديسمبر ٢٠٢٦ (UJ-DEP-26-MOVE-WIRING): بوابة الدفع (٨) وبوابة الديبوزيت (٥) بقوا متوصلين على
// مسار السواق كمان (كانوا مدفونين جوه تعليق بعد دمج). التيست ده مش عن المال — فبيقفل بوابتي
// الدفع زي ما بيقفل بوابة التسليم. البوابتين متغطيين سلوكيًا في uj-dep-26-move-wiring-behavior.
D.setSetting('load_pay_gate_mode', 'off');
D.setSetting('move_pay_gate_mode', 'off');
// ٢٦ ديسمبر ٢٠٢٦ (BOL-AND-INSURE-GATES-DENY، كوميت 90259329): بوابة إقرار التضامن/البوليصة على المرحلة ٨
// بقت شغالة افتراضيًا. التيست عن مراحل المكتب والاستيراد مش عن المستندات، فبيقفلها زي بوابة الدفع (نفس اللي في trip-stages-order).
D.setSetting('bol_driver_joint_sig_gate', 'off');
function stubMod(rel, exp) { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }
stubMod('../ownerlock', { lock: () => {} });
stubMod('../commissionhold', { open: () => {} });
const rawStage = (op, st) => SG.rec(op, st, { user: 'drv1', role: 'driver', event_at: nowISO() });

// ---- ١) المكتب يسجّل ١٠ من بوابة العهدة والنقلة تتحرك ----
// الموافقة بتتسجل بعد الإسناد: الإسناد بيرجّع client_ok لـ«بانتظار» فمينفعش تتسجل قبل كده.
approveTruck(s.op);
setStatus(s.op, 'جاري التنفيذ');
H.ok('قبل الفحص: وصول التحميل (٧) اتسجل من مسار السواق', (await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 7, event_at: nowISO() })).ok && SG.has(s.op, 7));
H.ok('قبل الفحص: تم التحميل (٨) اتسجل', (await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 8, event_at: nowISO() })).ok && SG.has(s.op, 8));
setStatus(s.op, 'تم التحميل');
const office10 = await stageRoute(['op-stages'], 'POST', ops, { code: s.op, stage: 10, reason: 'السواق اتصل وقال إنه اتحرك والنت كان قاطع' });
H.ok('TRIP-10: المكتب يقدر يسجّل «تحرك للتسليم» (١٠) — كان بيرجع ٤٠٠ «مرحلة غير صالحة»', office10.ok && SG.has(s.op, 10), JSON.stringify(office10).slice(0, 200));
const opRow = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op);
H.ok('TRIP-10: تسجيل ١٠ من المكتب حرّك حالة النقلة لـ«في الطريق» زي مسار السواق', String(opRow.status) === 'في الطريق', JSON.stringify(opRow));
const ev10 = D.db.prepare('SELECT by_user, by_role, reason FROM op_stage_events WHERE op=? AND stage=10 AND COALESCE(void,0)=0').get(s.op);
H.ok('TRIP-10: الصف اتسجل باسم المكتب وبسببه المكتوب', ev10 && ev10.by_user === 'ops1' && ev10.by_role === 'operations' && /السواق اتصل/.test(String(ev10.reason)), JSON.stringify(ev10));
H.ok('TRIP-10: تسجيل ١٠ تاني مرفوض (المرحلة مسجلة بالفعل)', !(await stageRoute(['op-stages'], 'POST', ops, { code: s.op, stage: 10, reason: 'محاولة تكرار' })).ok);

// ---- ٢) بوابة العهدة: ١٠ من غير ٩ ممنوعة ----
const t2 = code(D.insert('operations', { offer: s.offer, truck: s.truck, driver: s.driver, status: 'تم التحميل', start_date: '2026-12-20', has_custody: 'نعم' }, 'test'));
rawStage(t2, 8);
const gate10 = await stageRoute(['op-stages'], 'POST', ops, { code: t2, stage: 10, reason: 'محاولة تحرك من غير عهدة' });
H.ok('TRIP-10: المكتب ما يقدرش يسجّل ١٠ والعهدة (٩) لسه مسجلة', !gate10.ok && /عهدة/.test(String(gate10.error)) && !SG.has(t2, 10), JSON.stringify(gate10).slice(0, 200));

// ---- ٣) الاستيراد: يكتب من تاريخ الكشف، ويفضل فاضي من غيره ----
const withDate = code(D.insert('operations', { truck: s.truck, driver: s.driver, status: 'تم التسليم', start_date: '2026-12-05', delivery_date: '2026-12-10' }, 'test'));
const n1 = SG.importDates(withDate, { start_date: '2026-12-05', delivery_date: '2026-12-10' }, 'ops1');
const imp = D.db.prepare('SELECT stage, event_at, approx, reason FROM op_stage_events WHERE op=? AND COALESCE(void,0)=0').all(withDate);
H.ok('الاستيراد: صف واحد اتكتب للمرحلة ١٣ من تاريخ التسليم', n1 === 1 && imp.length === 1 && +imp[0].stage === 13, JSON.stringify(imp));
H.ok('الاستيراد: التاريخ هو تاريخ الكشف بالحرف (مفيش ساعة مخترعة)', String(imp[0].event_at) === '2026-12-10', String(imp[0].event_at));
H.ok('الاستيراد: الصف معلّم تقريبي وسببه مكتوب', +imp[0].approx === 1 && /الكشف/.test(String(imp[0].reason)), JSON.stringify({ approx: imp[0].approx, reason: imp[0].reason }));
H.ok('الاستيراد: تشغيل تاني مش بيكرر الصف', SG.importDates(withDate, { delivery_date: '2026-12-10' }, 'ops1') === 0 && D.db.prepare('SELECT COUNT(*) c FROM op_stage_events WHERE op=?').get(withDate).c === 1);
const noDate = code(D.insert('operations', { truck: s.truck, driver: s.driver, status: 'تم التسليم', start_date: '2026-12-05' }, 'test'));
const n2 = SG.importDates(noDate, { start_date: '2026-12-05' }, 'ops1');
H.ok('الاستيراد: من غير تاريخ تسليم في الكشف بيفضل فاضي — مش مخمّن', n2 === 0 && D.db.prepare('SELECT COUNT(*) c FROM op_stage_events WHERE op=?').get(noDate).c === 0, JSON.stringify(D.db.prepare('SELECT stage,event_at FROM op_stage_events WHERE op=?').all(noDate)));

// ---- ٤) مسار التوقيت بيعزل العرض حسب الدور ----
const staffT = await stageRoute(['op-stages', s.op, 'timing'], 'GET', ops);
const clientT = await stageRoute(['op-stages', s.op, 'timing'], 'GET', client);
const drvT = await stageRoute(['op-stages', s.op, 'timing'], 'GET', drv);
const otherT = await stageRoute(['op-stages', s.op, 'timing'], 'GET', otherDriver);
H.ok('TRIP-01…TRIP-15: المكتب بيشوف ١٥ مرحلة من مسار التوقيت', staffT.ok && staffT.body.view === 'full' && staffT.body.stages.length === 15, JSON.stringify(staffT.status) + ' ' + JSON.stringify(staffT.body && staffT.body.view));
H.ok('TRIP-01…TRIP-15: العميل بيشوف مراحله المعلنة بس', clientT.ok && clientT.body.view === 'client' && clientT.body.stages.length === SG.CLIENT_STAGES.length, JSON.stringify(clientT.body && clientT.body.stages && clientT.body.stages.map((x) => x.stage)));
H.ok('TRIP-01…TRIP-15: السواق بيشوف مراحله الست بس', drvT.ok && drvT.body.view === 'driver' && drvT.body.stages.length === SG.DRIVER_STAGES.length, JSON.stringify(drvT.body && drvT.body.stages && drvT.body.stages.map((x) => x.stage)));
H.ok('TRIP-01…TRIP-15: سواق تاني على نفس النقلة ممنوع', !otherT.ok && otherT.status === 403, JSON.stringify(otherT));
H.ok('TRIP-01…TRIP-15: مسار التوقيت بيرجّع الميعاد والمهلة لكل مرحلة', staffT.ok && staffT.body.stages.every((x) => 'sla_min' in x && 'grace_min' in x && 'state' in x));

// ---- ٥) القراءة العادية ما بقتش تبلع المسارات الفرعية ----
const plain = await stageRoute(['op-stages', s.op], 'GET', ops);
H.ok('GET /op-stages/<code> بيرجّع المراحل وعلامة can_write للمكتب', plain.ok && Array.isArray(plain.body.stages) && plain.body.can_write === true, JSON.stringify(plain.body && plain.body.can_write));
const plainAcc = await stageRoute(['op-stages', s.op], 'GET', { id: 15, username: 'acc1', role: 'accountant' });
H.ok('GET /op-stages/<code> للمحاسب: يقرا ومش بياخد can_write (الشاشة ما تعرضش زرار يرجّع ٤٠٣)', plainAcc.ok && plainAcc.body.can_write === false, JSON.stringify(plainAcc.body && plainAcc.body.can_write));

H.done();
})();
