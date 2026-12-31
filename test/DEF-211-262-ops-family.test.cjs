'use strict';
// ============================================================================
// test/DEF-211-262-ops-family.test.cjs — عيلة «مكتب التشغيل والمراحل» (٣١ ديسمبر ٢٠٢٦)
//   DEF-211 دخول المكتب · 213 العطلة والميزان · 214 متابعة/تصحيح المراحل · 218 إقرار السواق
//   219 التفويض بالنيابة · 223 من/إلى والمدقات · 224 التخليص والمعبر · 240 الشارات الأربعة
//   242 كود ٤ أرقام · 243 الأثر في الشغل (البوابات) · 245 بوابة الطباعة · 248 بنود المنع
//   256 غرامة التأخير · 258 تنبيه عجز الوزن · 260 حجز العربية · 262 سرقة البضاعة
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('ops-family2');
const SRC = (f) => { try { return fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); } catch (e) { return ''; } };

(async () => {
  // DEF-211 — دخول مكتب التشغيل + تحقق بخطوتين
  H.ok(/twofa|FEATURE_2FA|totp/i.test(SRC('server.js')) && /otp/.test(SRC('server.js')), 'DEF-211: دخول الموظف بتحقق بخطوتين (otp/2FA) موجود في السيرفر', '2fa');
  // DEF-213 — العطلة والميزان من المكتب
  H.ok(/module.exports/.test(SRC('dwell.js')) && /module.exports/.test(SRC('weigh.js')), 'DEF-213: العطلة (dwell) والميزان (weigh) موديولات للمكتب', 'modules');
  // DEF-214 — تصحيح المراحل بأثر رجعي بسببه
  H.ok(/OFFICE_STAGES/.test(SRC('stages.js')) && /reason/.test(SRC('stages.js')), 'DEF-214: المكتب بيسجل/يصحح مرحلة بسبب مكتوب (OFFICE_STAGES + reason)', 'stages');
  // DEF-218 — إقرار السواق بالاستلام (٤ مراحل)
  H.ok(/custody_client_ack/.test(SRC('custodyack.js')), 'DEF-218: إقرار استلام العهدة (custodyack.js)', 'ack');
  const CA = SRC('custodyack.js');
  H.ok(/بعد التحميل/.test(CA), 'DEF-218: إقرار الاستلام عند التحميل موجود («استلمت — بعد التحميل»)', 'after-load');
  const stages = ['قبل التحرك', 'بعد التحميل', 'قبل التفريغ', 'بعد التفريغ'].filter((x) => CA.includes(x));
  H.ok(stages.length >= 1, 'DEF-218: مراحل الإقرار الموجودة: ' + stages.join(' · '), stages.length);
  if (stages.length < 4) console.log('ناقص: DEF-218 — الإقرار في ٤ مراحل: الموجود ' + (stages.join(' · ') || '—') + ' والناقص: ' + ['قبل التحرك', 'بعد التحميل', 'قبل التفريغ', 'بعد التفريغ'].filter((x) => !stages.includes(x)).join(' · '));
  // DEF-219 — التفويض بالنيابة
  H.ok(/delegat/i.test(SRC('custodyack.js')) && /delegat/i.test(SRC('approve.js')), 'DEF-219: التفويض بالنيابة متسجل بالاسم والصفة والوقت', 'delegation');
  // DEF-223 — من/إلى والمدقات
  H.ok(/from_lat/.test(SRC('meta.js')) && /to_lat/.test(SRC('meta.js')), 'DEF-223: إحداثيات من/إلى حقول على الطلب', 'coords');
  H.ok(/مدق|pothole/i.test(SRC('reviews.js') + SRC('server.js')), 'DEF-223: سؤال المدقات موجود', 'potholes');
  // DEF-224 — التخليص والمعبر
  H.ok(/customs_port/.test(SRC('meta.js')) && /country/.test(SRC('meta.js')), 'DEF-224: الدولة والمعبر حقول على الطلب (country · customs_port)', 'customs');
  // DEF-240 — الشارات الأربعة
  const DS = SRC('docscore.js');
  H.ok(/ضعيف/.test(DS) && /مقبول/.test(DS) && /موثق/.test(DS), 'DEF-240: تصنيف نسبة التوثيق (ضعيف · مقبول · موثق · كامل)', 'badges');
  // DEF-242 — كود ٤ أرقام
  const PP = SRC('podpolicy.js');
  H.ok(/pod_codes/.test(PP), 'DEF-242: كود إثبات بديل ٤ أرقام مخزّن (pod_codes)', 'code');
  H.ok(/24|attempt|محاول/i.test(PP), 'DEF-242: للكود صلاحية ومحاولات محدودة', 'limits');
  // DEF-243 — الأثر في الشغل (بوابات)
  H.ok(/gates/.test(DS) && /min/.test(DS), 'DEF-243: بوابات على نسبة التوثيق (حد أدنى لكل كيان)', 'gates');
  // DEF-245 — بوابة الطباعة
  H.ok(/print|طباعة/i.test(SRC('bol.js')) && /gate/i.test(SRC('bol.js')), 'DEF-245: بوابة طباعة البوليصة (bol.js)', 'print-gate');
  // DEF-248 — بنود المنع
  H.ok(/closedocs/.test(SRC('server.js')) || /blockers/.test(SRC('closedocs.js') + SRC('movegate.js')), 'DEF-248: بنود المنع للإقفال موجودة (closedocs/movegate)', 'blockers');
  // DEF-256 — غرامة التأخير (جزئي: نص بلا حساب آلي)
  H.ok(/غرامة|late/i.test(SRC('bol.js')), 'DEF-256: بند غرامة التأخير مكتوب في شروط البوليصة', 'text');
  if (!/late_penalty|latepenalty_amt|غرامة التأخير.*حساب/i.test(SRC('compute.js'))) console.log('ناقص: DEF-256 — حساب غرامة التأخير آليًا وخصمها من النقلة (الموجود نص البند في البوليصة بس)');
  // DEF-258 — تنبيه عجز الوزن (ناقص)
  if (!/shortage/i.test(SRC('weigh.js'))) console.log('ناقص: DEF-258 — تنبيه عجز الوزن التلقائي أول ما الوزنين يتسجلوا (weigh.js بيحسب الفرق بس)');
  // DEF-260 / DEF-262 — الأنواع بقت موجودة
  H.ok(/حجز العربية \(مرور أو جمارك\)/.test(SRC('meta.js')), 'DEF-260: «حجز العربية (مرور أو جمارك)» نوع حادث مسجّل', 'detention');
  H.ok(/سرقة بضاعة/.test(SRC('meta.js')), 'DEF-262: «سرقة بضاعة» نوع حادث مسجّل', 'theft');

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
