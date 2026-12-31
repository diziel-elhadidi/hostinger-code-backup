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
  const parts = r2(r2(s.cost_budget) + r2(s.insurance_reserved) + r2(s.agent) + r2(s.comm));
  T.ok(Math.abs(parts - r2(s.invoice)) < 0.01, '١ · P=' + P + ' مورد=' + (SUP || '—') + ': العربية+التأمين+الوكيل+العمولة = الفاتورة', { parts, invoice: s.invoice });
  T.ok(r2(s.comm) >= 0, '١ · P=' + P + ': العمولة مش سالبة', s.comm);
  T.ok(Math.abs(r2(s.invoice) - r2(P + s.admin)) < 0.01, '١ · P=' + P + ': فاتورة العميل = السعر + الإداري بس', { invoice: s.invoice, admin: s.admin });
}

// (٢) سعر المورد مابيغيّرش اللي العميل بيدفعه — بيغيّر التوزيع بس
{
  const a = PL.splitPrice(100000, 'single', null, 0, null, { commissionBase: 'client' });
  const b = PL.splitPrice(100000, 'single', 80000, 0, null, { commissionBase: 'client' });
  T.ok(r2(a.invoice) === r2(b.invoice), '٢ · نفس السعر بمورد وبدون مورد: فاتورة العميل واحدة', { a: a.invoice, b: b.invoice });
  T.ok(r2(a.comm) !== r2(b.comm), '٢ · والتوزيع بيتغيّر لما سعر المورد يبقى معروف (مش نفس الرقم)', { a: a.comm, b: b.comm });
}

// (٣) comm_base بيعبّر عن الوعاء اللي اتحسب عليه فعلًا
{
  const cl = PL.splitPrice(100000, 'single', 80000, 0, null, { commissionBase: 'client' });
  T.ok(r2(cl.comm_base) === 100000 && cl.comm_base_kind === 'client', '٣ · أساس «سعر العميل»: comm_base = ١٠٠٬٠٠٠', { base: cl.comm_base, kind: cl.comm_base_kind });
  const sp = PL.splitPrice(100000, 'single', 80000, 0, null, { commissionBase: 'supplier' });
  T.ok(r2(sp.comm_base) === 80000 && sp.comm_base_kind === 'supplier', '٣ · أساس «سعر المورد»: comm_base = ٨٠٬٠٠٠', { base: sp.comm_base, kind: sp.comm_base_kind });
  const sum2 = r2(r2(sp.cost_budget) + r2(sp.insurance_reserved) + r2(sp.agent) + r2(sp.comm));
  T.ok(Math.abs(sum2 - r2(sp.invoice)) < 0.01, '٣ · والهوية بتتحقق على أساس المورد كمان', { sum2, invoice: sp.invoice });
}

// (٤) الرسوم المارّة (إيزي كاش/بوليصة ورقية) مابتتحسبش عليها عمولة — بتتضاف بعد الوعاء
{
  const a = PL.splitPrice(100000, 'single', null, 0, null, { commissionBase: 'client' });
  const b = PL.splitPrice(100000, 'single', null, 0, null, { commissionBase: 'client', passThrough: 250 });
  // الرسم المار بيتسجل في pass_through وبيتضاف على المطلوب في الشاشة/الفاتورة، مش جوّه invoice الوعاء
  T.ok(r2(b.pass_through) - r2(a.pass_through) === 250, '٤ · الرسم المار بيتسجل ٢٥٠ في pass_through (جوّه الوعاء لأ)', { a: a.pass_through, b: b.pass_through });
  T.ok(r2(b.invoice) === r2(a.invoice), '٤ · والرسم المار مابيدخلش وعاء العمولة (الفاتورة الأساسية ما اتغيّرتش)', { a: a.invoice, b: b.invoice });
  T.ok(r2(b.comm) === r2(a.comm), '٤ · والرسم المار مابيغيّرش العمولة', { a: a.comm, b: b.comm });
}

T.done();
