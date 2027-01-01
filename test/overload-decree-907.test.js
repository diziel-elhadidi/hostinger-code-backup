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
H.ok('١) القرار مفعّل بقرار محمد (٥:٥٣م ٢٩ ديسمبر)', base.enabled === true);
H.ok('١) معلّم استرشادي (قرار محمد: موافق ولكن استرشادي)', base.advisory === true);
H.ok('١) الشرائح المعتمدة: ٠–١٠٪=٣٥ · ١٠–٢٥٪=٥٠ · فوق ٢٥٪=١٠٠', JSON.stringify(base.brackets) === JSON.stringify([{ from_pct: 0, to_pct: 10, egp_per_ton: 35 }, { from_pct: 10, to_pct: 25, egp_per_ton: 50 }, { from_pct: 25, to_pct: null, egp_per_ton: 100 }]), JSON.stringify(base.brackets));
H.ok('١) منع الكوبري عند ٢٥٪', base.bridge_ban_pct === 25, JSON.stringify(base.bridge_ban_pct));
H.ok('١) جدول الشرائح مصدره واحد: decree() بيرجّعه من غير أرقام تانية', (() => { const c = A.decree(); return c.enabled === true && c.brackets.length === 3 && c.bridge_ban_pct === 25; })(), JSON.stringify(A.decree()));

// ---------- ٢) مقفول ⇒ نفس الحساب القديم ----------
// ٤٠ طن حد، ٤٢ طن إجمالي = زيادة ٢ طن = ٥٪ بالظبط ⇒ لسه في السماح المجاني، فبناخد ٤٥ طن (١٢.٥٪ زيادة)
// شريحة ١ (٠–١٠٪): ٤٠ طن حد · ٤٣ طن = ٧.٥٪ ⇒ ٣ طن × ٣٥ = ١٠٥
const a1 = A.assess(43000, 40000);
H.ok('٢) شريحة ١ (٧.٥٪) = ٣ طن × ٣٥ = ١٠٥', a1.band === 'fine' && a1.fee_egp === 105, JSON.stringify({ band: a1.band, fee: a1.fee_egp }));
H.ok('٢) النتيجة معلّمة استرشادية', a1.decree_advisory === true, JSON.stringify(a1.decree_advisory));
// شريحة ٢ (١٠–٢٥٪): ٤٧ طن = ١٧.٥٪ ⇒ ٤ طن × ٣٥ + ٣ طن × ٥٠ = ١٤٠ + ١٥٠ = ٢٩٠
const a1b = A.assess(47000, 40000);
H.ok('٢) شريحة ٢ (١٧.٥٪) = ٤×٣٥ + ٣×٥٠ = ٢٩٠', a1b.band === 'fine' && a1b.fee_egp === 290, JSON.stringify({ pct: a1b.over_pct, fee: a1b.fee_egp }));
// شريحة ٣ (فوق ٢٥٪): ٥٠ طن = ٢٥٪ بالظبط ⇒ ٤×٣٥ + ٦×٥٠ = ١٤٠ + ٣٠٠ = ٤٤٠ (و٢٥٪ مش «فوق» فمفيش منع كوبري)
const a2 = A.assess(50000, 40000);
H.ok('٢) شريحة ٢ لحد ٢٥٪ بالظبط = ٤٤٠', a2.band === 'fine' && a2.fee_egp === 440, JSON.stringify({ pct: a2.over_pct, fee: a2.fee_egp }));
H.ok('٢) ٢٥٪ بالظبط مش «فوق» ⇒ مفيش منع كوبري', a2.bridge_banned === false, JSON.stringify(a2.bridge_banned));
// فوق ٣٠٪ لسه منع تحرك
const a2b = A.assess(53000, 40000);
H.ok('٢) فوق ٣٠٪ منع تحرك', a2b && a2b.band === 'block', JSON.stringify(a2b && a2b.band));

// ---------- ٣) التفعيل: شرائح + منع كوبري ----------
// تعديل من الإعدادات بنفس الشكل (المكان الواحد) — بيتقرا من غير نشر
D.setSetting('decree_907', JSON.stringify({ enabled: true, advisory: true, brackets: [{ from_pct: 0, to_pct: 10, egp_per_ton: 50 }, { from_pct: 10, to_pct: null, egp_per_ton: 100 }], bridge_ban_pct: 25, applied_by: 'اختبار' }));
const c3 = A.decree();
H.ok('٣) الشرائح اتقرت من المكان الواحد (تعديل إعدادات)', c3.enabled === true && c3.brackets.length === 2, JSON.stringify(c3.brackets));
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
H.ok('٥) قفل القرار بيرجّع الشريحة الواحدة (١٠ طن × ٣٥ = ٣٥٠)', a5.fee_egp === 350, a5.fee_egp);
H.ok('٥) ومفيش منع كوبري', a5.bridge_banned === false);

H.done();
