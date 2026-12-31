// ITEM: TRIP-07
'use strict';
// test/trip-stages-timing.test.js — توقيت مستقل لكل مرحلة في النقلة (TRIP-01 … TRIP-15)
// البند: «توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل في النظام كله»
// الفحص: كل مرحلة بساعتها (وقت حدثها هي) وميعادها (SLA) ومهلتها (grace)،
// ومفيش مرحلة بتورث ساعة مرحلة تانية. بيفشل على الكود القديم (مفيش stagetiming) وبينجح على الجديد.
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('trip-stages-timing');
const SG = require('../stages');
const ST = require('../stagetiming');
const H = harness();
const s = seed(D);
const cfg = ST.cfg();
const T = (x) => Date.parse(x);
const mins = (m) => m * 60000;

// ١) كل مرحلة ليها إعدادها الخاص — ١٥ زوج (SLA/مهلة) مختلف
const pairs = new Set(Object.keys(cfg).map((k) => cfg[k].sla_min + '/' + cfg[k].grace_min));
H.ok('TRIP-01…TRIP-15: كل مرحلة ليها SLA ومهلة خاصة بيها (مفيش مرحلتين بنفس الإعداد)', Object.keys(cfg).length === 15 && pairs.size === 15, pairs.size + '/' + Object.keys(cfg).length);

// ٢) ساعة المرحلة من حدثها هي، والميعاد والنهاية من إعداداتها هي
const t5 = '2026-12-20T05:00:00.000Z';
SG.rec(s.op, 5, { user: 'ops1', role: 'operations', event_at: t5, reason: 'تحرك للتحميل' });
const now = '2026-12-20T05:30:00.000Z';
const tm5 = ST.timingOf(s.op, 5, now);
H.ok('TRIP-05: الساعة = وقت حدث المرحلة ٥ نفسه', tm5.started_at === t5, tm5.started_at);
H.ok('TRIP-05: الميعاد = الساعة + SLA المرحلة ٥', T(tm5.due_at) === T(t5) + mins(cfg[5].sla_min), tm5.due_at);
H.ok('TRIP-05: النهاية = الميعاد + مهلة المرحلة ٥', T(tm5.deadline_at) === T(t5) + mins(cfg[5].sla_min + cfg[5].grace_min), tm5.deadline_at);
H.ok('TRIP-05: قبل الميعاد = «في الموعد»', tm5.state === 'في الموعد', tm5.state);

// ٣) المرحلة اللي بعدها مالهاش ساعة — مش وارثة ساعة اللي قبلها
const tm7a = ST.timingOf(s.op, 7, now);
H.ok('TRIP-07: مالهاش ساعة قبل حدثها (مش وارثة ساعة المرحلة ٥)', tm7a.started_at === null && tm7a.state === 'لم تبدأ', String(tm7a.started_at));

// ٤) المرحلة ١ (الطلب) ليها ساعة مسجلة من حدثها
const tm1 = ST.timingOf(s.op, 1, now);
H.ok('TRIP-01: المرحلة ١ ليها ساعة من حدثها هي', !!tm1.started_at, tm1.started_at);

// ٥) الحالات الثلاثة على نفس المرحلة
const atDue = new Date(T(t5) + mins(cfg[5].sla_min) + 1000).toISOString();
const atLate = new Date(T(t5) + mins(cfg[5].sla_min + cfg[5].grace_min) + mins(5)).toISOString();
H.ok('TRIP-05: بعد الميعاد وجوه المهلة = «داخل المهلة»', ST.timingOf(s.op, 5, atDue).state === 'داخل المهلة', ST.timingOf(s.op, 5, atDue).state);
const late = ST.timingOf(s.op, 5, atLate);
H.ok('TRIP-05: بعد النهاية = «متأخرة» بدقايق التأخير', late.state === 'متأخرة' && late.late_min >= 1, JSON.stringify(late.state) + ' ' + late.late_min);

// ٦) تسجيل مرحلة ٧ بساعتها هي مش بساعة ٥
const t7 = '2026-12-20T07:00:00.000Z';
SG.rec(s.op, 7, { user: 'drv', role: 'driver', event_at: t7 });
const tm7b = ST.timingOf(s.op, 7, now);
H.ok('TRIP-07: ساعتها = وقت حدثها هي (مش ساعة المرحلة ٥)', tm7b.started_at === t7, tm7b.started_at);
H.ok('TRIP-07: ميعادها من SLA ٧ مش من SLA ٥', T(tm7b.due_at) === T(t7) + mins(cfg[7].sla_min), tm7b.due_at);
H.ok('TRIP-05: ساعة ٥ ما اتغيّرتش بعد تسجيل ٧', ST.timingOf(s.op, 5, now).started_at === t5);

// ٧) تعديل إعداد مرحلة واحدة ما بيمسّش غيرها
D.db.prepare("INSERT INTO settings(k,v) VALUES('stage_timing_v1',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify({ 5: { sla_min: 90, grace_min: 10 } }));
const cfg2 = ST.cfg();
H.ok('TRIP-05: تعديل إعداد ٥ غيّر ٥ بس', cfg2[5].sla_min === 90 && cfg2[5].grace_min === 10, JSON.stringify(cfg2[5]));
H.ok('TRIP-01…TRIP-15: باقي المراحل ما اتغيّرتش', Object.keys(cfg).filter((k) => k !== '5').every((k) => cfg2[k].sla_min === cfg[k].sla_min && cfg2[k].grace_min === cfg[k].grace_min));
H.ok('TRIP-05: الميعاد اتحسب على الإعداد الجديد', T(ST.timingOf(s.op, 5, now).due_at) === T(t5) + mins(90), ST.timingOf(s.op, 5, now).due_at);

// ٨) التوقيت الكامل ١٥ مرحلة
const all = ST.timingsOf(s.op, now);
H.ok('TRIP-01…TRIP-15: التوقيت بيرجع ١٥ مرحلة كاملة', all.stages.length === 15 && all.stages.every((x) => x.stage >= 1 && x.stage <= 15), all.stages.length);

H.done();
