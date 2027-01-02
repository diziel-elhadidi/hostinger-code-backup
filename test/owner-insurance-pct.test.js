'use strict';
// ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): نسبة تأمين بتتخصم من مبلغ المالك كسطر منفصل.
// الإعداد: pricing.sales_layer.insurance_pct (افتراضي صفر) + insurance_base ('trip' | 'cargo'، افتراضي trip).
// صفر = مفيش خصم ومفيش سطر. الأساس 'trip' = سعر النقلة بعد قسط التأمين · 'cargo' = قيمة البضاعة المعلنة.
//   node test/owner-insurance-pct.test.js
require('./_harness').prepare('ownerins');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const PL = require('../pricelayer');
const TS = require('../tripsplit');
const D = require('../db');
const RD = require('../ratedefaults');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const near = (a, b) => Math.abs(+a - +b) < 0.005;
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

// ٢٥ ديسمبر ٢٠٢٦: الأرقام المتوقعة بقت **محسوبة من النسب السارية** في ratedefaults (٣٪ إداري فوق السعر ·
// ٢٠٪ عمولة ديزل · ٢٪ وكيل) بدل ما تكون مكتوبة على قرار قديم (٥٪ عمولة). قبل التعديل التيست كان
// بيتوقع صافي مالك ٩٬٥٠٠ — رقم عصر العمولة ٥٪ — والكود بيرجّع ٨٬٠٠٠ الصح على القرار الساري.
const P0 = 10000;
const ADMIN0 = r2(P0 * RD.DEFAULT_ADMIN_ON_TOP_PCT);
// M-436 (قرار محمد ١ يناير ٢٠٢٧): سعر المالك المسجّل ٨٬٠٠٠ ⇒ B = ١٠٬٠٠٠ · إداري ٣٠٠ · ديزل ٨١٦ · وكيل ١٦٠ ·
//   المالك = الباقي ٧٬٧٢٤ (مش ١٠٬٠٠٠ − العمولة) · والعميل = T = ١٠٬٠٠٠ (الإداري جوّه).
// ٢ يناير ٢٠٢٧ (أمر ٧٦٦ — CLIENT103): المالك بقى **٨٠٪ × B ثابت** (مش الباقي)، والتأمين ١٣٪ × سعر العميل.
//   ومسار «خصم تأمين المالك» اتشال: السطر فوق حساب المالك **عرض بس** (owner_insurance_charged = 0)
//   والتأمين كله على ديزل — pricelayer.js:672-673. التيست بقى يقيس الحالة دي.
const COST0 = 6400, DIZEL0 = 2172, AGENT0 = 128, ADMIN0v = 240;

// ---- المرجع الثابت: مثال محمد الحرفي (moneyrule.js:305) ----
const _M = PL.splitPrice(103000, 'single', 100000, 0);
ok(_M && _M.ok === true && near(_M.invoice, 103000) && near(_M.cost_budget, 80000) && near(_M.agent, 1600)
  && near(_M.insurance_reserved, 13390) && near(_M.dizel_take, 8010),
  'مثال محمد: ناولون ١٠٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠ · مالك ٨٠٬٠٠٠ · وكيل ١٬٦٠٠ · تأمين ١٣٬٣٩٠ · ديزل ٨٬٠١٠',
  _M && [_M.invoice, _M.cost_budget, _M.agent, _M.insurance_reserved, _M.dizel_take]);

// ١) الافتراضي صفر — ومفيش أثر على الحساب
ok(RD.DEFAULT_INSURANCE_PCT === 0 && RD.DEFAULT_INSURANCE_BASE === 'trip', 'الافتراضي في ratedefaults: صفر · أساس trip', [RD.DEFAULT_INSURANCE_PCT, RD.DEFAULT_INSURANCE_BASE]);
TS.saveInsurance({ pct: 0, base: 'trip' });
const s0 = PL.splitPrice(10000, 'single', 8000, 0);   // M-436: لازم سعر مالك
ok(s0 && s0.ok === true && near(s0.owner_insurance, 0), 'صفر: مفيش خصم تأمين على المالك', s0 && s0.owner_insurance);
ok(near(s0.owner_net, s0.cost_budget) && near(s0.cost_budget, COST0), 'صفر: صافي المالك = نصيب العربية (' + COST0 + ')', s0 && [s0.owner_net, s0.cost_budget]);
// M-436: linesFor بسعر صريح بقت ترفض (مفيش سعر مالك) ⇒ بنعمل نقلات بسعر مالك مسجّل ٨٬٠٠٠.
const mkOp = (code) => { try { D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,ins_price,c_vat,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0)").run(code, 'تم التسليم', '2026-12-28', 10000, 8000, 1, 'جنيه', 'جنيه', 'بالنقلة (مبلغ مقطوع)', 1, 0, 'لا'); D.bump(); } catch (e) { console.log('  (إدخال ' + code + ': ' + e.message + ')'); } };
mkOp('T-INS-0');
const l0 = TS.linesFor('T-INS-0');
ok(l0 && l0.lines.length > 0 && !l0.lines.some(x => x.k === 'owner_insurance'), 'صفر: مفيش سطر تأمين في الكشف');
ok(l0 && !l0.lines.some(x => x.k === 'owner_net'), 'صفر: مفيش سطر صافي مالك (السطر بيتعرض بس لما النسبة > ٠)');

// ٢) ١٪ على سعر النقلة → خصم من المالك + سطرين في الكشف
TS.saveInsurance({ pct: 0.01, base: 'trip' });
ok(near(TS.insuranceCfg().pct, 0.01) && TS.insuranceCfg().base === 'trip', 'الإعداد اتسجل: ١٪ على سعر النقلة', TS.insuranceCfg());
const s1 = PL.splitPrice(10000, 'single', 8000, 0);
ok(near(s1.owner_insurance, 100), '١٪: تأمين المالك ١٠٠', s1 && s1.owner_insurance);
ok(near(s1.owner_net, COST0) && near(s1.owner_insurance_charged, 0), '١٪: صافي المالك ' + COST0 + ' زي ما هو (التأمين عرض بس — مش متحمّله)', s1 && [s1.owner_net, s1.owner_insurance_charged]);
ok(near(s1.dizel_take, DIZEL0) && near(s1.agent, AGENT0) && near(s1.invoice, P0), '١٪: مفيش تغيير في نصيب ديزل ولا الوكيل ولا الفاتورة', s1 && [s1.dizel_take, s1.agent, s1.invoice]);
mkOp('T-INS-1');
const l1 = TS.linesFor('T-INS-1');
const oi1 = l1 && l1.lines.find(x => x.k === 'owner_insurance');
const on1 = l1 && l1.lines.find(x => x.k === 'owner_net');
ok(oi1 && near(oi1.amount, 100) && oi1.sign === 0, '١٪: سطر «تأمين على المالك» ١٠٠ للعرض (sign ٠ — مش خصم)', oi1);
ok(on1 && near(on1.amount, COST0) && on1.total === true, '١٪: سطر «صافي مبلغ المالك» ' + COST0, on1);

// ٣) الحساب لسه مقفول: الأطراف = الفاتورة − قسط التأمين
const c1 = l1 && l1.calc;
ok(c1 && near(r2(c1.owner_net + c1.diesel_net + c1.agent_commission + (+c1.insurance_reserved || 0)), r2(c1.client_account)), 'الأطراف (مالك صافي + ديزل + وكيل + تأمين محجوز) = T — وتأمين المالك مش من ضمنهم لأنه عرض', c1 && [c1.owner_net, c1.diesel_net, c1.agent_commission, c1.insurance_reserved, c1.client_account]);
ok(c1 && c1.check === true, 'فحص النقلة (check) لسه مقفول مع تأمين المالك');

// ٤) الأساس 'cargo' = قيمة البضاعة المعلنة
TS.saveInsurance({ pct: 0.01, base: 'cargo' });
const s2 = PL.splitPrice(10000, 'single', 8000, 0, null, { cargoValue: 50000 });
ok(near(s2.owner_insurance, 500), 'cargo: ١٪ على قيمة بضاعة ٥٠٬٠٠٠ = ٥٠٠', s2 && s2.owner_insurance);
ok(near(s2.owner_net, COST0) && near(s2.owner_insurance, 500), 'cargo: صافي المالك ' + COST0 + ' · التأمين ٥٠٠ عرض بس', s2 && [s2.owner_net, s2.owner_insurance]);
const s2b = PL.splitPrice(10000, 'single', 8000, 0, null, {});
ok(near(s2b.owner_insurance, 0), 'cargo: من غير قيمة بضاعة مسجلة → صفر (مفيش خصم من الهوا)', s2b && s2b.owner_insurance);

// ٥) مع قسط تأمين على العميل: الأساس 'trip' = الوعاء بعد القسط
TS.saveInsurance({ pct: 0.01, base: 'trip' });
// M-436: نقلات بسعر مالك مسجّل. قسط تأمين ٢٬٠٠٠ مش بيتحمّل من هامش ديزل في نقلة ١٠٬٠٠٠
  //   (ديزل بيطلع سالب ⇒ NO_DIESEL_MARGIN)، فالنقلة اللي بتشيل القسط ده أكبر: ٦٠٬٠٠٠ بسعر مالك ٤٨٬٠٠٠.
  TS.saveInsurance({ pct: 0.01, base: 'trip' });
  const s3 = PL.splitPrice(60000, 'single', 48000, 2000);
  // الأساس = سعر النقلة (قرار 9:50م) — التأمين مش بيتخصم منه
  const BASE3 = 60000, INS3 = r2(BASE3 * 0.01);
  ok(s3 && s3.ok !== false && near(s3.base, BASE3) && near(s3.owner_insurance, INS3),
     'تأمين عميل ٢٠٠٠: الأساس ' + BASE3 + ' → تأمين مالك ' + INS3, s3 && [s3.base, s3.owner_insurance, s3.owner_net]);
  // الهوية: صافي المالك + تأمين المالك + ديزل + وكيل + القسط المحجوز = T
  ok(s3 && s3.ok !== false && near(r2(s3.owner_net + s3.dizel_take + s3.agent + 2000), r2(s3.client_account || s3.invoice)),
     'هوية النقلة بقسط تأمين: الأطراف + القسط = T', s3 && [s3.owner_net, s3.owner_insurance, s3.dizel_take, s3.agent, s3.client_account]);

// ٦) حماية: نسبة تأمين أكبر من نصيب العربية بتترفض، مش بتطلع سالب
TS.saveInsurance({ pct: 0.2, base: 'cargo' });
const s4 = PL.splitPrice(10000, 'single', 8000, 0, null, { cargoValue: 100000 });
// ٢ يناير ٢٠٢٧: حارس OWNER_INSURANCE_OVER_SHARE كان بيمنع صافي مالك سالب — وده مستحيل بعد ما الخصم اتشال.
//   التأمين بقى عرض بس (owner_insurance_charged = 0)، فالنقلة بتعدّي. **الملاحظة اللي لازم تتقال:
//   سطر العرض ممكن يبقى أكبر من نصيب المالك** (٢٠٬٠٠٠ مقابل ٦٬٤٠٠) — ده عرض مضلِّل محتاج قرار، مش رقم.
ok(s4 && s4.ok !== false && near(s4.owner_insurance_charged, 0) && near(s4.cost_budget, COST0),
  'تأمين مالك أكبر من نصيبه: مش بيتخصم ومفيش رفض (owner_insurance_charged = 0) — لكن السطر بيفضل معروض',
  s4 && { ok: s4.ok, charged: s4.owner_insurance_charged, truck: s4.cost_budget, oi: s4.owner_insurance });

// ٧) الإعداد في مكانه الصح: pricing.sales_layer، والشاشة بتقراه
TS.saveInsurance({ pct: 0.015, base: 'trip' });
const pv = (D.getSettings().pricing || {}).sales_layer || {};
ok(near(pv.insurance_pct, 0.015) && pv.insurance_base === 'trip', 'الإعداد متسجل في pricing.sales_layer.insurance_pct/base', [pv.insurance_pct, pv.insurance_base]);
// اتشال ٢٥ ديسمبر — بند owner-insurance-pct اتلغى بقرار ٩:٥٠م (التأمين مش بيتخصم من حد)، والشاشة مش موجودة.
// الفحص القديم كان بيدوّر على نص جوه public/app.js (شكل كود مش سلوك)، وده دين مش حماية.
// الإعداد نفسه لسه متحقق فوق: الحفظ في pricing.sales_layer والقراءة منه.
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(srvSrc.includes("'insurance_pct' in b") && srvSrc.includes("D.audit(u.username, 'insurance_pct'"), 'السيرفر بيحفظ الإعداد ويكتبه في التدقيق');
ok(srvSrc.includes("insurance_pct: require('./pricelayer').ownerInsuranceCfg().pct"), 'الإعداد بيتعرض في meta للإعدادات');

// رجّع الافتراضي صفر عشان التيستات اللي بعده ما تتأثرش
TS.saveInsurance({ pct: 0, base: 'trip' });

console.log(fails ? '\nFAILED owner-insurance-pct — ' + fails + '/' + checks : '\nOK owner-insurance-pct — ' + checks + '/' + checks + ' فحص: تأمين على مبلغ المالك، صفر افتراضيًا، بسطر منفصل في الكشف');
process.exit(fails ? 1 : 0);
