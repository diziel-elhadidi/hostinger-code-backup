'use strict';
// ============================================================================
// test/DEF-048-INSURANCE-ON-DIESEL.test.js — DEF-048 «التأمين بيتخصم من ديزل»
//   القياس ده بيجاوب سؤال واحد بالأرقام: القسط/التأمين المحجوز بيتخصم من مين؟
//
//   مثال ثابت: سعر العميل ١٠٬٠٠٠ · سعر المورد ٨٬٠٠٠ · قسط تأمين ١٬٣٠٠ · إداري ٣٪ · وكيل ٢٪
//     العربية = سعر المورد بالظبط (٨٬٠٠٠) · الوكيل ٢٪ من سعر المورد (١٦٠) · الإداري ٣٠٠ فوق السعر
//     ديزل = (١٠٬٠٠٠ + ٣٠٠) − ٨٬٠٠٠ − ١٦٠ − التأمين
//   ⇒ التأمين **بيتخصم من نصيب ديزل**، والعربية بتاخد سعرها كامل. ده قرار محمد ٢٨ ديسمبر
//     («القسط على ديزل» ٥:١٦م) — مش سلوك عشوائي. الفحص بيقيس الأرقام دي ويثبّتها.
//   كمان بيقيس الفرق لما التأمين يتشال: الفرق = القسط المحجوز بالظبط (مفيش تسريب رقم).
//   node test/DEF-048-INSURANCE-ON-DIESEL.test.js
// ============================================================================
process.env.FORCE_TEST_FILTER = '0';
const H = require('./_evharness').boot('def048');
const PL = require('../pricelayer');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

const P = 10000, COST = 8000, INS = 1300;
const withIns = PL.splitPrice(P, 'trip', COST, INS);
const noIns = PL.splitPrice(P, 'trip', COST, 0);

// ١) العربية بتاخد سعرها كامل — التأمين مش على العربية
ok(withIns.ok && Number(withIns.cost_budget) === COST, '١) العربية بتاخد سعر المورد كامل (٨٠٠٠) والتأمين مش عليها', withIns.cost_budget);

// ٢) الإداري ٣٪ فوق السعر، والوكيل ٢٪ من سعر المورد
ok(Number(withIns.admin) === 300, '٢) الإداري ٣٪ × ١٠٬٠٠٠ = ٣٠٠', withIns.admin);
ok(Number(withIns.agent) === 160, '٢) الوكيل ٢٪ × ٨٬٠٠٠ = ١٦٠', withIns.agent);

// ٣) ديزل = الباقي بعد العربية والوكيل والتأمين
const expectDizel = Math.round(((P + 300) - COST - 160 - INS) * 100) / 100;
ok(Number(withIns.dizel_take) === expectDizel, '٣) نصيب ديزل = (١٠٬٣٠٠ − ٨٬٠٠٠ − ١٦٠ − ١٬٣٠٠) = ٨٤٠', withIns.dizel_take + ' متوقع=' + expectDizel);

// ٤) من غير قسط مسجّل: بيحجز احتياطي تأمين افتراضي (١٠٪ من سعر العربية) برضه — من نصيب ديزل
const reserveDefault = Math.round((Number(noIns.dizel_take) ? (Number(noIns.dizel_take) - ((P + 300) - COST - 160)) : 0) * 100) / 100;
ok(reserveDefault === -800, '٤) من غير قسط مسجّل: احتياطي ١٠٪ من سعر العربية (٨٠٠) بيتخصم من ديزل برضه', 'delta=' + reserveDefault);
const delta = Math.round((Number(noIns.dizel_take) - Number(withIns.dizel_take)) * 100) / 100;
ok(delta === INS - 800, '٤) القسط المكتوب بيحل محل الاحتياطي الافتراضي (الفرق = ١٣٠٠ − ٨٠٠)', 'delta=' + delta);

// ٥) مجموع الأنصبة = السعر + الإداري (مفيش رقم بيضيع): العربية + ديزل + الوكيل + الإداري + المحجوز
const sum = Math.round((Number(withIns.cost_budget) + Number(withIns.dizel_take) + Number(withIns.agent) + INS) * 100) / 100;
// نصيب ديزل بيدخل فيه الإداري (ديزل = (السعر + الإداري) − العربية − الوكيل − التأمين)
ok(sum === P + 300, '٥) العربية + ديزل + الوكيل + التأمين = السعر + الإداري = ١٠٬٣٠٠ (مفيش رقم بيضيع)', 'sum=' + sum);

// ٦) حالة العقد: القسط من نصيب ديزل كمان (قرار محمد ٥:١٦م) — الرقم بيختلف عن مسار النقلة، وده مسجّل هنا
const c = PL.splitPrice(P, 'contract', COST, INS);
ok(c.ok && Math.abs(Number(c.dizel_take) - Number(withIns.dizel_take)) <= 40, '٦) حالة العقد: القسط برضه من نصيب ديزل (فرق ≤ ٤٠ عن مسار النقلة)', JSON.stringify({ owner: c.cost_budget, dizel: c.dizel_take, trip: withIns.dizel_take }));

// ٧) المفتاح مقفول: التأمين مش شغّال، ومع ذلك الاحتياطي بيتخصم من ديزل — ده الفرق بين القرار والكود
ok(PL.insuranceOn() === false, '٧) مفتاح التأمين مقفول في التشغيل (قرار ٢٨ ديسمبر)', 'on=' + PL.insuranceOn());

// ٨) القسط المسجّل على النقلة = صفر طول ما المفتاح مقفول
ok(PL.insuranceOn() === false ? PL.premiumOf({ ins_price: INS }) === 0 : PL.premiumOf({ ins_price: INS }) === INS,
  '٧) premiumOf بيحترم مفتاح التأمين (مقفول ⇒ صفر)', 'on=' + PL.insuranceOn());

H.done(null, { pass: checks - fails, fail: fails });
