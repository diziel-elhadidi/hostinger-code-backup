'use strict';
// ============================================================================
// بند ٥٢ — فلتر فترة لوحة التحكم (PH-02-F02) وإلغاء/تقدم الرفع (PH-02-F09)
//   node test/52-dash-period-upload.test.js
// الحارس ده بيمنع أي تراجع في الحاجتين: أي حد يشيل الفلتر أو يلغي حفظه
// للمستخدم، أو يشيل زر إلغاء الرفع/نسبة الرفع الحقيقية، الاختبار بيفشل.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

// ---------- PH-02-F02: فلتر فترة لوحة التحكم ----------
ok(/dz_dash_period_' \+ \(S\.meta\.user\.username \|\| ''\)/.test(APP), 'مفتاح الفلتر لكل مستخدم لوحده (مش مفتاح مشترك بين الموظفين)');
ok(!/localStorage\.setItem\('dz_dash_period'/.test(APP), 'مفيش كتابة على مفتاح مشترك بلا اسم المستخدم');
ok(/\[\s*'month',\s*'prev_month',\s*'d30',\s*'year',\s*'custom'\s*\]/.test(APP), 'قايمة الفترات المسموحة كاملة (month · prev_month · d30 · year · custom)');
ok(/catch \{ return \{ range: 'month' \};? \}/.test(APP), 'أي قيمة محفوظة بايظة بترجع للشهر الحالي');
for (const l of ['الشهر الحالي', 'الشهر السابق', 'آخر 30 يوم', 'السنة', 'مدى مخصص']) {
  // ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): التيست بيدوّر على النص الظاهر، والنص ده اتحوّل من العامية للفصحى في دفعات التحويل. اتحدّث المطلوب هنا للنص الجديد؛ مفيش منطق اتغيّر.
ok(APP.indexOf("'" + l + "'") > 0, 'اسم الفترة ظاهر للمستخدم: ' + l);
}
ok(/P\.range === 'custom' \? \[h\('span', \{\}, 'من'\)/.test(APP), 'المدى المخصص بيورّي خانتين من/إلى');
ok(APP.indexOf("'اختر تاريخ البداية قبل النهاية'") > 0, 'بيتحقق إن البداية قبل النهاية قبل التطبيق');
ok(/localStorage\.setItem\(pk, JSON\.stringify\(x\)\)/.test(APP), 'الاختيار بيتحفظ ويتقرأ تاني لنفس المستخدم');
for (const f of ['revenue_recognized', 'revenue_deferred', 'costs', 'net_profit', 'trips', 'new_leads']) {
  ok(APP.indexOf('P.' + f) > 0, 'أرقام الفترة: ' + f);
}
ok(APP.indexOf('لا تتغير بالفترة') > 0, 'الأرصدة اللحظية مكتوب صراحة إنها لا تتغير بالفترة');   // 2026-12-19: النص اتحوّل لفصحى في دفعة fix/en-revert — التيست بيقفل على الحرف، والمعنى واحد

// ---------- PH-02-F09: إلغاء الرفع وتقدمه ----------
ok(/x\.upload\.onprogress = \(e\) => \{ if \(e\.lengthComputable\)/.test(APP), 'نسبة الرفع جاية من الحدث الحقيقي (lengthComputable)');
ok(APP.indexOf('رفع ${Math.round(e.loaded / 1024)} من ${Math.round(e.total / 1024)} ك.ب') > 0, 'النسبة بتظهر للمستخدم بالكيلوبايت');
ok(/new AbortController\(\)/.test(APP) && /cancel\.onclick = \(\) => ac\.abort\(\)/.test(APP), 'زر الإلغاء بيوقف الرفع فعلاً (AbortController)');
ok(/signal: ac\.signal/.test(APP) && /signal: o\.signal/.test(APP), 'إشارة الإلغاء بتوصل من الزر لطلب الشبكة');
ok(APP.indexOf('تم إلغاء الرفع') > 0, 'لما المستخدم يلغي، بيشوف رسالة عربي واضحة مش رسالة المتصفح');
ok(/cancel\.hidden = false/.test(APP) && /cancel\.hidden = true/.test(APP), 'زر الإلغاء بيظهر وقت الرفع بس');
ok(/function dzUpload\(path, body, pg\)/.test(APP) && /x\.upload\.onload = \(\) => pg\.est/.test(APP), 'الرفع بيبلّغ مرحلة «جاري الفحص والحفظ» بعد ما النقل يخلص');
ok(/async function dzReadBody\(r, pg, label\)/.test(APP) && /got \+= value\.length/.test(APP), 'التنزيل كذلك بنسبة حقيقية من Content-Length');

console.log(fails ? '\nFAILED 52 — ' + fails + '/' + checks : '\nOK 52 — ' + checks + '/' + checks + ' فحص: فلتر الفترة بيتحفظ لكل مستخدم، وإلغاء الرفع شغال ورسالته عربي');
process.exit(fails ? 1 : 0);
