// ITEM: TRIP-12 · TRIP-13 · TRIP-15
'use strict';
(async () => {
// test/trip-stages-order.test.js — الترتيب والإثبات على السيرفر (TRIP-08 · TRIP-10 · TRIP-12 · TRIP-13)
// البند: «توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل في النظام كله»
// الفحص: عميل أو تطبيق ما ينطش مرحلة، والمرحلة ما تتقفلش من غير إثباتها،
// وقاعدة الوصول للتسليم: ١٠ (تحرك للتسليم) مش ١١ (في الطريق) — عيب المرحلة ١٢.
const { boot, harness, seed, code } = require('./_ujops');
const { D } = boot('trip-stages-order');
const SG = require('../stages');
const G = require('../stageguard');
const H = harness();
const s = seed(D);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد — tripagree.js: «النقلة مابتبدأش قبل ما العميل يأكد اتفاق الأرقام في التطبيق»):
// التيست ده بيقيس ترتيب المراحل وإثباتها مش الاتفاق، فبيأكد الاتفاق بالمسار الحقيقي (card → confirm) قبل المرحلة ٧.
const TA = require('../tripagree');
const CA = require('../clientapprove');
// ٢٨ ديسمبر ٢٠٢٦ (clientapprove.js / assignmentgates.js): بوابة «موافقة العميل على العربية» بتمنع المرحلة ٨.
// التيست عن ترتيب المراحل مش عن الموافقة، فبيسجل موافقة العميل بالمسار الحقيقي (staffOnBehalf) ولو مش بانتظار، بيثبتها مباشرة.
const approveTruck = (c) => { try { CA.staffOnBehalf(c, { username: 'admin', role: 'admin' }, 'اختبار ترتيب المراحل'); return true; } catch (e) { try { D.update('operations', c, { client_ok: CA.APPROVED, client_ok_at: nowISO(), client_ok_by: 'client1', client_ok_note: 'اختبار ترتيب المراحل', owner_ok: 'موافق', owner_ok_at: nowISO(), owner_ok_by: 'owner1' }, 'test'); return true; } catch (e2) { console.log('  (approve ' + c + ': ' + e2.message + ')'); return false; } } };
const agreeTrip = (c) => { try { TA.confirm({ code: c, user: { username: 'client1' }, hash: TA.card(c).hash, device: 'test' }); return true; } catch (e) { console.log('  (agree ' + c + ': ' + e.message + ')'); return false; } };
agreeTrip(s.op);

function stubMod(rel, exp) { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; }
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
const setStatus = (op, st) => D.update('operations', op, { status: st }, 'test');
// ٢٥ ديسمبر ٢٠٢٦ (UJ-DEP-26-MOVE-WIRING): بوابة الدفع (٨) وبوابة الديبوزيت (٥) بقوا متوصلين على
// مسار السواق كمان — كانوا مدفونين جوه تعليق بعد دمج، فالمسار كان بيعدّي من غيرهم. التيست ده
// بيقيس ترتيب المراحل وإثباتها مش المال، فبيقفل بوابتي الدفع زي ما بيقفل بوابة التسليم تحت.
// البوابتين نفسهم متغطيين سلوكيًا في uj-dep-26-move-wiring-behavior.
D.setSetting('load_pay_gate_mode', 'off');
D.setSetting('move_pay_gate_mode', 'off');
// ٢٦ ديسمبر ٢٠٢٦: بوابة إقرار التضامن/البوليصة على المرحلة ٨ بقت شغالة افتراضيًا — الكوميت 90259329
// (BOL-AND-INSURE-GATES-DENY: المفتاح مكانش موجود على برود فالبوابة كانت مطفية). التيست ده بيقيس ترتيب
// المراحل وإثباتها مش المستندات، فبيقفلها زي بوابات الدفع فوق. البوابة نفسها متغطية في تيستات البوليصة.
D.setSetting('bol_driver_joint_sig_gate', 'off');

// ---- ١) قاعدة الوصول للتسليم: ١٠ مش ١١ ----
H.ok('TRIP-12: السابقة المباشرة لوصول التسليم = تحرك للتسليم (١٠) مش في الطريق (١١)', SG.PREV[12] === SG.NUM.MOVE_UNLOAD && SG.NUM.MOVE_UNLOAD === 10, JSON.stringify({ prev12: SG.PREV[12] }));
H.ok('TRIP-12: سلسلة ١٢ فيها ١٠ و٧ و٨ ومفيهاش ١١', [10, 8, 7].every((n) => G.chainOf(12).indexOf(n) >= 0) && G.chainOf(12).indexOf(11) < 0, JSON.stringify(G.chainOf(12)));

// ---- ٢) نط من مرحلة ممنوع ----
setStatus(s.op, 'في الطريق');
const skip12 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 12 });
H.ok('TRIP-12: السواق ما يقدرش يسجّل وصول التسليم قبل تحرك للتسليم', !skip12.ok && /تحرك للتسليم/.test(skip12.error) && !SG.has(s.op, 12), JSON.stringify(skip12));
const skip13 = await stageRoute(['op-stages'], 'POST', ops, { code: s.op, stage: 12, reason: 'محاولة نط' });
H.ok('TRIP-12: المكتب ما يقدرش يسجّل وصول التسليم قبل تحرك للتسليم', !skip13.ok && /تحرك للتسليم/.test(skip13.error) && !SG.has(s.op, 12), JSON.stringify(skip13));

// ---- ٣) المسار الحقيقي: ٧ → ٨ → ١٠ → ١٢ (من غير ١١) ----
// الموافقة بتتسجل بعد الإسناد: الإسناد بيرجّع client_ok لـ«بانتظار» فمينفعش تتسجل قبل كده.
approveTruck(s.op);
setStatus(s.op, 'جاري التنفيذ');
H.ok('TRIP-07: وصول التحميل اتسجل من مسار السواق', (await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 7, event_at: nowISO() })).ok && SG.has(s.op, 7));
H.ok('TRIP-08: تم التحميل اتسجل (سعر العميل والتوقيع موجودين)', (await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 8, event_at: nowISO() })).ok && SG.has(s.op, 8));
setStatus(s.op, 'تم التحميل');
H.ok('TRIP-10: تحرك للتسليم اتسجل (مفيش عهدة على النقلة)', (await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 10, event_at: nowISO() })).ok && SG.has(s.op, 10));
setStatus(s.op, 'في الطريق');
const ok12 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 12, event_at: nowISO() });
H.ok('TRIP-12: وصول التسليم بيتسجل بـ١٠ ومن غير ١١', ok12.ok && SG.has(s.op, 12) && !SG.has(s.op, 11), JSON.stringify(ok12.body && ok12.body.status));

// ---- ٤) المرحلة ما تتقفلش من غير إثباتها ----
// ٢٢ ديسمبر ٢٠٢٦ (أمر main): بوابة التسليم (deliver_pay_gate_mode) بتمنع المرحلة ١٣ لو على العميل مستحق.
// التيست ده بيقيس ترتيب المراحل وإثبات التسليم، مش المال — فبيقفل بوابة التسليم عشان يوصل لبوابة الـPOD.
// البوابة نفسها متغطية في uj-deliver-gate (16/0) وtrip-stages-money.
D.setSetting('deliver_pay_gate_mode', 'off');
const noPod = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 13, event_at: nowISO() });
H.ok('TRIP-13: تم التسليم مرفوض من غير إثبات تسليم (POD/بوليصة)', !noPod.ok && /إثبات تسليم/.test(noPod.error) && !SG.has(s.op, 13), JSON.stringify(noPod));
// ٣٠/١٢/٢٠٢٦ (POD-MISSING-TWO-SOURCES): إثبات التسليم المكتمل = صورة POD **و** توقيع المستلم — التيست بيعمل stub للاتنين
stubMod('../payproof', { hasPod: () => true, receiverSig: () => true });
const withPod = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 13, event_at: nowISO() });
H.ok('TRIP-13: تم التسليم بيتسجل بعد وجود الإثبات', withPod.ok && SG.has(s.op, 13), JSON.stringify(withPod.body && withPod.body.status));

// ---- ٥) إثبات التحميل: مفيش تحميل من غير سعر عميل ----
const noPrice = code(D.insert('operations', { offer: s.offer, truck: s.truck, driver: s.driver, status: 'جاري التنفيذ', start_date: '2026-12-20', has_custody: 'لا' }, 'test'));
SG.rec(noPrice, 3, { user: 'system', role: 'system', approx: 1 });
SG.rec(noPrice, 4, { user: 'system', role: 'system', approx: 1 });
SG.rec(noPrice, 7, { user: 'drv1', role: 'driver', event_at: nowISO() });
const g8 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 8, event_at: nowISO() });
H.ok('TRIP-08: بوابة التحميل بترفض نقلة من غير سعر عميل', !g8.ok && /سعر العميل/.test(g8.error) && !SG.has(noPrice, 8), JSON.stringify(g8));

// ---- ٦) العهدة بوابة للتحرك للتسليم ----
D.update('operations', noPrice, { has_custody: 'نعم' }, 'test');
D.update('operations', noPrice, { c_rate: 100 }, 'test');
agreeTrip(noPrice);
approveTruck(noPrice);
const ok8 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 8, event_at: nowISO() });
H.ok('TRIP-08: التحميل اتسجل بعد ما السعر والعهدة ظبطوا', ok8.ok && SG.has(noPrice, 8), JSON.stringify(ok8));
D.update('operations', noPrice, { status: 'تم التحميل' }, 'test');
const g10 = await stageRoute(['driver', 'stage'], 'POST', drv, { stage: 10, event_at: nowISO() });
H.ok('TRIP-10: تحرك للتسليم مرفوض والعهدة لسه مسجلة', !g10.ok && /العهدة/.test(g10.error) && !SG.has(noPrice, 10), JSON.stringify(g10).slice(0, 220));

// ---- ٧) العميل ما يكتبش مراحل ----
const byClient = await stageRoute(['op-stages'], 'POST', client, { code: s.op, stage: 12, reason: 'العميل بيحاول' });
H.ok('TRIP-01…TRIP-15: حساب العميل ممنوع يكتب مرحلة', !byClient.ok && byClient.status === 403, JSON.stringify(byClient));

H.done();
})();
