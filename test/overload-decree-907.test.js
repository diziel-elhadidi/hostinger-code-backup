'use strict';
// ============================================================================
// test/overload-decree-907.test.js — OVERLOAD-DECREE-907 (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   البند: حساب الحمولة الزائدة مش متوافق مع قرار ٩٠٧/٢٠٢٦ — شرائح جديدة بدل ٣٥ ج/طن ثابت،
//   ومنع كوبري فوق نسبة معينة، ونولون مكافئ للطن عند تغيير الحمولة.
//   الأرقام قرار مالي لمحمد ⇒ الفحص ده بيثبت **الهيكل** فقط:
//     (١) كل أرقام القرار في مكان واحد (DECREE_907) ومفيش رقم مكرر في الكود
//     (٢) مقفول افتراضيًا ⇒ الحساب الحالي بالحرف (٣٥ ج/طن · منع فوق ٣٠٪) — مفيش تغيير سلوك
//     (٣) لما يتفعّل: الشرائح بتتحسب شريحة شريحة، ومنع الكوبري بيتفعّل بنسبته
//     (٤) النولون المكافئ للطن بيتحسب صح
//   node test/overload-decree-907.test.js
// ============================================================================
const H = require('./_evharness').boot('decree907');
const D = H.D;
const A = require('../axleload');

// ---------- ١) المكان الواحد ----------
const base = A.DECREE_907;
H.ok('١) رقم القرار مسجل في المكان الواحد', base.number === '٩٠٧/٢٠٢٦', base.number);
H.ok('١) القرار مقفول افتراضيًا (مفيش رقم بيتطبق قبل قرار محمد)', base.enabled === false);
H.ok('١) الشريحة الافتراضية = السلوك الحالي بالحرف (٣٥ ج/طن، مفتوحة)', base.brackets.length === 1 && base.brackets[0].egp_per_ton === 35 && base.brackets[0].to_pct === null, JSON.stringify(base.brackets));
H.ok('١) منع الكوبري مفيش له رقم قبل القرار (null)', base.bridge_ban_pct === null, JSON.stringify(base.bridge_ban_pct));
H.ok('١) جدول الشرائح مصدره واحد: decree() بيرجّعه من غير أرقام تانية', (() => { const c = A.decree(); return c.enabled === false && c.brackets.length === 1 && c.bridge_ban_pct === null; })(), JSON.stringify(A.decree()));

// ---------- ٢) مقفول ⇒ نفس الحساب القديم ----------
// ٤٠ طن حد، ٤٢ طن إجمالي = زيادة ٢ طن = ٥٪ بالظبط ⇒ لسه في السماح المجاني، فبناخد ٤٥ طن (١٢.٥٪ زيادة)
const a1 = A.assess(45000, 40000);
H.ok('٢) زيادة ١٢.٥٪ = شريحة الغرامة', a1 && a1.band === 'fine', JSON.stringify(a1 && a1.band));
H.ok('٢) الغرامة = ٥ طن × ٣٥ = ١٧٥ (زي الأول بالحرف)', a1 && a1.fee_egp === 175, JSON.stringify(a1 && a1.fee_egp));
H.ok('٢) الغرامة القديمة = الجديدة من الشرائح على شريحة واحدة', a1.fee_egp === Math.round(a1.over_tons * 35 * 100) / 100, a1.over_tons + ' × 35');
const a2 = A.assess(55000, 40000);
H.ok('٢) فوق ٣٠٪ لسه منع (مش بيتغير قبل القرار)', a2 && a2.band === 'block', JSON.stringify(a2 && a2.band));
H.ok('٢) مفيش منع كوبري مطبّق قبل القرار', a2 && a2.bridge_banned === false, JSON.stringify(a2 && a2.bridge_banned));

// ---------- ٣) التفعيل: شرائح + منع كوبري ----------
D.setSetting('decree_907', JSON.stringify({ enabled: true, brackets: [{ from_pct: 0, to_pct: 10, egp_per_ton: 50 }, { from_pct: 10, to_pct: null, egp_per_ton: 100 }], bridge_ban_pct: 25, applied_by: 'اختبار' }));
const c3 = A.decree();
H.ok('٣) الشرائح اتقرت من المكان الواحد بعد التفعيل', c3.enabled === true && c3.brackets.length === 2, JSON.stringify(c3.brackets));
// ٤٠ طن حد · ٥٠ طن إجمالي = زيادة ١٠ طن = ٢٥٪ ⇒ كل الزيادة في الشريحة الأولى (٠–١٠٪ = ٤ طن × ٥٠) والباقي (٦ طن × ١٠٠)
const a3 = A.assess(50000, 40000);
H.ok('٣) الزيادة ٢٥٪ = شريحة غرامة', a3.band === 'fine', a3.band);
H.ok('٣) الغرامة على الشرائح: ٤×٥٠ + ٦×١٠٠ = ٨٠٠', a3.fee_egp === 800, a3.fee_egp);
H.ok('٣) منع الكوبري بيتفعّل فوق ٢٥٪ بس (٢٥٪ نفسه مش فوق)', a3.bridge_banned === false, JSON.stringify({ pct: a3.over_pct, banned: a3.bridge_banned }));
const a4 = A.assess(51000, 40000);   // ٢٧.٥٪
H.ok('٣) ٢٧.٥٪ ⇒ منع كوبري', a4.bridge_banned === true, JSON.stringify({ pct: a4.over_pct, banned: a4.bridge_banned }));
H.ok('٣) نسبة منع الكوبري بترجع مع النتيجة (مش رقم مخفي)', a4.bridge_ban_pct === 25, JSON.stringify(a4.bridge_ban_pct));

// ---------- ٤) النولون المكافئ للطن ----------
H.ok('٤) ١٠٬٠٠٠ ج على ٢٥ طن = ٤٠٠ للطن', A.tonEquivalent(10000, 25) === 400, A.tonEquivalent(10000, 25));
H.ok('٤) نفس النولون على ٢٠ طن = ٥٠٠ للطن (الحمولة أقل ⇒ الطن أغلى)', A.tonEquivalent(10000, 20) === 500, A.tonEquivalent(10000, 20));
H.ok('٤) مدخلات ناقصة = null مش صفر', A.tonEquivalent(0, 20) === null && A.tonEquivalent(10000, 0) === null);

// ---------- ٥) رجوع القرار لقفله بيرجّع السلوك القديم ----------
D.setSetting('decree_907', JSON.stringify({ enabled: false }));
const a5 = A.assess(50000, 40000);
H.ok('٥) قفل القرار بيرجّع الغرامة القديمة (١٠ طن × ٣٥ = ٣٥٠)', a5.fee_egp === 350, a5.fee_egp);
H.ok('٥) ومفيش منع كوبري', a5.bridge_banned === false);

H.done();
