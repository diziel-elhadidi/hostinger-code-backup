'use strict';
// ============================================================================
// test/uj-bg-01.behavior.test.js — UJ-BG-01 (الإغلاق اليومي للمقر)
//   قبل الإصلاح `8010f042`: aiclose.js موديول ميت (صفر ذكر في server.js) وجوب الليل
//   بينادي `dailyRun('timer')` من غير dry ⇒ بيبعت إيميل للمالك، و`closeTick()` بيشتغل
//   دايمًا حتى لو الإقفال التلقائي مقفول ⇒ مهام حقيقية بتتقفل من غير إنسان.
//   بعد الإصلاح: الجوب توليد بس (dry)، والإقفال بزرار، و`tick:false` معناها قراءة تقرير
//   من غير أي تعديل على صفوف المهام.
//   الفحص: مهمة متأخرة مستحقة الإقفال ⇒ على الأب بتتقفل لوحدها (closed_now=1 والحالة
//   «مكتملة»)، وعلى الإصلاح بتفضل مفتوحة وclosed_now=0.
// ============================================================================
const H = require('./_evharness').boot('bg01');
const D = H.D;
const AIC = require('../aiclose');
const ADM = H.user('bg01admin', 'admin');

const yest = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
H.ins('tasks', { code: 'T-BG-1', title: 'مهمة عليها إثبات كامل ومتأخرة', status: 'مفتوحة', dept: 'التشغيل', due: yest, proof_at: new Date().toISOString(), pct: 100, created_at: new Date().toISOString() });
H.ins('tasks', { code: 'T-BG-2', title: 'مهمة مفتوحة عادية', status: 'مفتوحة', dept: 'التشغيل', created_at: new Date().toISOString() });

const st = (c) => { const r = D.db.prepare('SELECT status, late_at FROM tasks WHERE code=?').get(c) || {}; return { status: r.status, late: r.late_at }; };
const before = st('T-BG-1');
H.ok(before.status === 'مفتوحة' && !before.late, 'UJ-BG-01: قبل الجوب المهمة مفتوحة ومش متأخرة', before);

(async () => {
  // مسار الجوب الليلي: توليد تقرير بس، من غير إقفال تلقائي (الافتراضي auto_tick=off)
  const out = await AIC.dailyRun('timer', { dry: true, tick: false });
  H.ok(!!out && !!out.report, 'UJ-BG-01: الجوب رجّع تقرير', !!out);
  H.ok(out && out.tick === false && out.dry === true, 'UJ-BG-01: الجوب توليد بس (dry) ومش بينفّذ قواعد الإقفال', out && [out.dry, out.tick]);
  H.ok(out && out.report.closed_now === 0 && out.report.late_now === 0, 'UJ-BG-01: التقرير بيقول اتقفل ٠ واتأخر ٠ (مفيش تعديل تلقائي)', out && [out.report.closed_now, out.report.late_now]);

  const after = st('T-BG-1');
  H.ok(after.status === 'مفتوحة', 'UJ-BG-01: المهمة فضلت مفتوحة بعد جوب الليل (مفيش إقفال من غير إنسان)', after.status);
  H.ok(!after.late, 'UJ-BG-01: المهمة ماتعلّمتش «متأخرة» من الجوب', after.late);
  H.ok(st('T-BG-2').status === 'مفتوحة', 'UJ-BG-01: المهمة التانية مفتوحة زي ما هي', st('T-BG-2').status);

  // الإقفال بزرار: الراوت مركّب وبيرجّع تقرير (مش ٤٠٤ زي الأب) — والمهمة لسه مفتوحة
  const t = await H.call('POST', '/api/aihq/close/tick', { cookie: H.sess(ADM) });
  H.ok(!!(t && t.status === 200 && t.json && t.json.report), 'UJ-BG-01: زرار الإقفال بيرجّع تقرير', t && t.status);
  H.ok(st('T-BG-1').status === 'مفتوحة', 'UJ-BG-01: بعد الزرار المهمة لسه مفتوحة (بوابة الإثبات هي اللي بتحكم)', st('T-BG-1').status);

  // الراوت اللي الشاشة بتنادي عليه موجود وبيرجّع أرقام
  const r = await H.call('GET', '/api/aihq/close/report', { cookie: H.sess(ADM) });
  H.ok(!!(r && r.status === 200 && r.json && r.json.report && typeof r.json.report.open_total === 'number'), 'UJ-BG-01: راوت التقرير بيرجّع أرقام المقر', r && r.status);
  H.done('UJ-BG-01');
})();
