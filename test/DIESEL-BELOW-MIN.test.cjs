// DIESEL-BELOW-MIN — حارس «نسبة الوكيل ≤ نسبة العمولة» (٣١ ديسمبر ٢٠٢٦، محمد وافق عليه).
// عمولة الوكيل بتطلع من نصيب ديزل، فلو الوكيل أعلى من العمولة ديزل بتدفع الفرق من جيبها.
// قبل الإصلاح: tripsplit كان بيرفض السالب و≥٥٠٪ بس — وكيل ٥٪ وعمولة ٣٪ كان **بيعدي**.
// بعد الإصلاح: يترفض بكود DIESEL_BELOW_MIN، ووكيل ٢٪ وعمولة ٥٪ يعدي.
const H = require('./_evharness').boot('DIESEL-BELOW-MIN');
const TS = require('../tripsplit');
const assert = require('assert');

// ١) وكيل ٥٪ وعمولة ٣٪ ⇒ مرفوض
let threw = null;
try { TS.saveCfg({ admin_fee_pct: 0.03, diesel_margin_pct: 0.03, agent_commission_pct: 0.05 }); }
catch (e) { threw = e; }
assert.ok(threw, 'وكيل ٥٪ مع عمولة ٣٪ لازم يترفض — الكود قبله كان بيقبله');
assert.strictEqual(threw.code, 'DIESEL_BELOW_MIN', 'كود الرفض DIESEL_BELOW_MIN — الفعلي ' + (threw && threw.code));
assert.strictEqual(threw.status, 400, 'الرفض 400');
assert.ok(/الوكيل/.test(threw.message) && /العمولة/.test(threw.message), 'الرسالة بتقول النسبتين: ' + threw.message);

// ٢) النسب ماتغيرتش بعد الرفض
const after = TS.cfg();
assert.ok(after.agent_commission_pct <= after.diesel_margin_pct + 1e-9,
  'بعد الرفض الإعدادات لسه متسقة (وكيل ≤ عمولة) — الفعلي ' + JSON.stringify(after));

// ٣) وكيل ٢٪ وعمولة ٥٪ ⇒ مقبول
// ملاحظة: العمولة في cfg() بتيجي من إعداد settings.commission_pct لو مسجل (سلوك موجود، مش من الحارس ده)،
// فالفحص هنا على إن الحارس **مابيرفضش** الحالة السليمة، وعلى إن نسبة الوكيل اتسجلت فعلاً.
let okCfg = null;
try { okCfg = TS.saveCfg({ admin_fee_pct: 0.03, diesel_margin_pct: 0.05, agent_commission_pct: 0.02 }); }
catch (e) { assert.fail('وكيل ٢٪ مع عمولة ٥٪ لازم يعدي — اترفض بـ' + (e && e.code) + ': ' + (e && e.message)); }
assert.ok(okCfg && Math.abs(okCfg.agent_commission_pct - 0.02) < 1e-9, 'الوكيل اتسجل ٢٪ — الفعلي ' + (okCfg && okCfg.agent_commission_pct));

// ٤) الحد المسموح: وكيل = عمولة بالظبط ⇒ مقبول (مش أعلى)
const eq = TS.assertAgentNotAboveDiesel({ diesel_margin_pct: 0.02, agent_commission_pct: 0.02 });
assert.ok(eq && eq.diesel_margin_pct === 0.02, 'وكيل = عمولة بيعدي — الحد هو «مايزيدش»، مش «يقل»');

console.log('DIESEL-BELOW-MIN PASS ' + JSON.stringify({ rejected: threw.code, ok_agent: okCfg.agent_commission_pct, ok_diesel: okCfg.diesel_margin_pct }));
