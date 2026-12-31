'use strict';
// ============================================================================
// test/barrier-COMMISSION-BASE-IDENTITY.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   السؤال اللي بيوقف الفلوس: «العمولة بتتحسب على أي أساس؟» — النسبة على سعر العميل
//   (قرار ٢٢ ديسمبر) ولا الباقي بعد نصيب العربية والوكيل والتأمين (قرار ٢٨ ديسمبر)؟
//   الحاجز ده **مابيحكمش في القرار** — بيقيس الهوية اللي لازم تتحقق في الحالتين:
//     فاتورة العميل = نصيب العربية + التأمين المحجوز + الوكيل + عمولة ديزل   (بالقرش)
//   لو الهوية اتحلت، أي أساس يتغيّر بعد كده بيكسر التيست ده قبل ما يوصل لعميل.
//   node test/barrier-COMMISSION-BASE-IDENTITY.test.js
// ============================================================================
const path = require('node:path');
const { boot, harness } = require('./_barrier');
const B = boot('commbase');
const T = harness('COMMISSION-BASE-IDENTITY');
const PL = require('../pricelayer');

const r2 = (x) => Math.round((+x || 0) * 100) / 100;
const CASES = [[100000, null], [100000, 80000], [50000, 30000], [250000, 200000], [12000, 9000], [7500, 6000]];

// (١) الهوية: مجموع الأجزاء = فاتورة العميل، بالقرش، في كل الحالات
for (const [P, SUP] of CASES) {
  const s = PL.splitPrice(P, 'single', SUP, 0, null, { commissionBase: 'client' });
  // ٣١ ديسمبر ٢٠٢٦ (النموذج النهائي): الوكيل والإداري بيتخصموا **من ديزل** ⇒ مكوّنات العميل تلاتة بس.
  const parts = r2(r2(s.cost_budget) + r2(s.insurance_reserved) + r2(s.dizel_take));
  T.ok(Math.abs(parts - r2(s.invoice)) < 0.01, '١ · P=' + P + ' مورد=' + (SUP || '—') + ': العربية+التأمين+الوكيل+العمولة = الفاتورة', { parts, invoice: s.invoice });
  T.ok(r2(s.comm) >= 0, '١ · P=' + P + ': العمولة مش سالبة', s.comm);
  T.ok(Math.abs(r2(s.invoice) - r2(s.pre_vat)) < 0.01, '١ · P=' + P + ': فاتورة العميل = مالك + تأمين + ديزل (الإداري جوّه ديزل مش فوقه)', { invoice: s.invoice, pre: s.pre_vat });
}

// (٢) سعر المورد مابيغيّرش اللي العميل بيدفعه — بيغيّر التوزيع بس
{
  const a = PL.splitPrice(100000, 'single', null, 0, null, { commissionBase: 'client' });
  const b = PL.splitPrice(100000, 'single', 80000, 0, null, { commissionBase: 'client' });
  // ٣١ ديسمبر ٢٠٢٦ (النموذج النهائي): سعر المورد المسجّل بيثبّت نصيب العربية (B = ٨٠٬٠٠٠ ÷ ٠٫٨٠)،
  // فسعر العميل بيبقى ١٠١٬٠٠٠. من غير سعر مورد، ١٠٠٬٠٠٠ أقل من النموذج (B = ٩٩٬٠٠٩٫٩) ⇒ تحذير.
  T.ok(r2(b.invoice) === 101000 && r2(a.invoice) === 100000, '٢ · سعر المورد المسجّل بيثبّت نصيب العربية ⇒ فاتورة العميل ١٠١٬٠٠٠ (ومن غيره ١٠٠٬٠٠٠ تحت النموذج)', { a: a.invoice, b: b.invoice });
  T.ok(r2(a.comm) !== r2(b.comm), '٢ · والتوزيع بيتغيّر لما سعر المورد يبقى معروف (مش نفس الرقم)', { a: a.comm, b: b.comm });
}

// (٣) comm_base بيعبّر عن الوعاء اللي اتحسب عليه فعلًا
{
  const cl = PL.splitPrice(100000, 'single', 80000, 0, null, { commissionBase: 'client' });
  T.ok(cl.comm_base_kind === 'b-owner-80', '٣ · الوعاء بقى B = سعر المالك ÷ ٠٫٨٠ (الأساس القديم اتلغى)', { base: cl.comm_base, kind: cl.comm_base_kind, b: cl.base_b });
  const sp = PL.splitPrice(100000, 'single', 80000, 0, null, { commissionBase: 'supplier' });
  T.ok(sp.comm_base_kind === 'b-owner-80', '٣ · ونفس الوعاء B لما الأساس «سعر المورد» (مفيش أساسين)', { base: sp.comm_base, kind: sp.comm_base_kind, b: sp.base_b });
  const sum2 = r2(r2(sp.cost_budget) + r2(sp.insurance_reserved) + r2(sp.dizel_take));
  T.ok(Math.abs(sum2 - r2(sp.invoice)) < 0.01, '٣ · والهوية بتتحقق على أساس المورد كمان', { sum2, invoice: sp.invoice });
}

// (٤) الرسوم المارّة (إيزي كاش/بوليصة ورقية) مابتتحسبش عليها عمولة — بتتضاف بعد الوعاء
{
  const a = PL.splitPrice(100000, 'single', null, 0, null, { commissionBase: 'client' });
  const b = PL.splitPrice(100000, 'single', null, 0, null, { commissionBase: 'client', passThrough: 250 });
  // الرسم المار بيتسجل في pass_through وبيتضاف على المطلوب في الشاشة/الفاتورة، مش جوّه invoice الوعاء
  T.ok(r2(b.pass_through) - r2(a.pass_through) === 250, '٤ · الرسم المار بيتسجل ٢٥٠ في pass_through (جوّه الوعاء لأ)', { a: a.pass_through, b: b.pass_through });
  T.ok(r2(b.invoice) === r2(a.invoice), '٤ · والرسم المار مابيدخلش وعاء العمولة (الفاتورة الأساسية ما اتغيّرتش)', { a: a.invoice, b: b.invoice });
  // ٣١ ديسمبر ٢٠٢٦: من غير سعر مالك، الأساس B = (السعر − الإضافات) ÷ مجموع النسب ⇒ الإضافات بره الوعاء
  // فديزل بينقص شوية بدل ما يفضل زي ما هو (الفرق ٨٫٤١ على ٢٥٠ مارّة).
  T.ok(r2(b.comm) < r2(a.comm), '٤ · الإضافات بره الأساس B ⇒ ديزل ينقص (مش وعاء عمولة)', { a: a.comm, b: b.comm });
}

T.done();
