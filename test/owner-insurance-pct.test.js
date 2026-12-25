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

// ١) الافتراضي صفر — ومفيش أثر على الحساب
ok(RD.DEFAULT_INSURANCE_PCT === 0 && RD.DEFAULT_INSURANCE_BASE === 'trip', 'الافتراضي في ratedefaults: صفر · أساس trip', [RD.DEFAULT_INSURANCE_PCT, RD.DEFAULT_INSURANCE_BASE]);
TS.saveInsurance({ pct: 0, base: 'trip' });
const s0 = PL.splitPrice(10000, 'single', null, 0);
ok(s0 && s0.ok === true && near(s0.owner_insurance, 0), 'صفر: مفيش خصم تأمين على المالك', s0 && s0.owner_insurance);
ok(near(s0.owner_net, s0.cost_budget) && near(s0.cost_budget, 9500), 'صفر: صافي المالك = نصيب العربية (٩٬٥٠٠)', s0 && [s0.owner_net, s0.cost_budget]);
const l0 = TS.linesFor('T-INS-0', 10000);
ok(l0 && l0.lines.length > 0 && !l0.lines.some(x => x.k === 'owner_insurance'), 'صفر: مفيش سطر تأمين في الكشف');
ok(l0 && !l0.lines.some(x => x.k === 'owner_net'), 'صفر: مفيش سطر صافي مالك (السطر بيتعرض بس لما النسبة > ٠)');

// ٢) ١٪ على سعر النقلة → خصم من المالك + سطرين في الكشف
TS.saveInsurance({ pct: 0.01, base: 'trip' });
ok(near(TS.insuranceCfg().pct, 0.01) && TS.insuranceCfg().base === 'trip', 'الإعداد اتسجل: ١٪ على سعر النقلة', TS.insuranceCfg());
const s1 = PL.splitPrice(10000, 'single', null, 0);
ok(near(s1.owner_insurance, 100), '١٪: تأمين المالك ١٠٠', s1 && s1.owner_insurance);
ok(near(s1.owner_net, 9400), '١٪: صافي المالك ٩٬٤٠٠', s1 && s1.owner_net);
ok(near(s1.dizel_take, 600) && near(s1.agent, 200) && near(s1.invoice, 10300), '١٪: مفيش تغيير في نصيب ديزل ولا الوكيل ولا الفاتورة', s1 && [s1.dizel_take, s1.agent, s1.invoice]);
const l1 = TS.linesFor('T-INS-1', 10000);
const oi1 = l1 && l1.lines.find(x => x.k === 'owner_insurance');
const on1 = l1 && l1.lines.find(x => x.k === 'owner_net');
ok(oi1 && near(oi1.amount, 100) && oi1.sign === -1, '١٪: سطر «تأمين على المالك» ١٠٠ بخصم', oi1);
ok(on1 && near(on1.amount, 9400) && on1.total === true, '١٪: سطر «صافي مبلغ المالك» ٩٬٤٠٠', on1);

// ٣) الحساب لسه مقفول: الأطراف = الفاتورة − قسط التأمين
const c1 = l1 && l1.calc;
ok(c1 && near(r2(c1.owner_net + c1.owner_insurance + c1.diesel_net + c1.agent_commission), r2(c1.client_account - c1.insurance)), 'الأطراف (مالك صافي + تأمين + ديزل + وكيل) = الفاتورة − قسط التأمين', c1 && [c1.owner_net, c1.owner_insurance, c1.diesel_net, c1.agent_commission]);
ok(c1 && c1.check === true, 'فحص النقلة (check) لسه مقفول مع تأمين المالك');

// ٤) الأساس 'cargo' = قيمة البضاعة المعلنة
TS.saveInsurance({ pct: 0.01, base: 'cargo' });
const s2 = PL.splitPrice(10000, 'single', null, 0, null, { cargoValue: 50000 });
ok(near(s2.owner_insurance, 500), 'cargo: ١٪ على قيمة بضاعة ٥٠٬٠٠٠ = ٥٠٠', s2 && s2.owner_insurance);
ok(near(s2.owner_net, 9000), 'cargo: صافي المالك ٩٬٠٠٠', s2 && s2.owner_net);
const s2b = PL.splitPrice(10000, 'single', null, 0, null, {});
ok(near(s2b.owner_insurance, 0), 'cargo: من غير قيمة بضاعة مسجلة → صفر (مفيش خصم من الهوا)', s2b && s2b.owner_insurance);

// ٥) مع قسط تأمين على العميل: الأساس 'trip' = الوعاء بعد القسط
TS.saveInsurance({ pct: 0.01, base: 'trip' });
const s3 = PL.splitPrice(10000, 'single', null, 2000);
ok(near(s3.base, 8000) && near(s3.owner_insurance, 80) && near(s3.owner_net, 7520), 'تأمين عميل ٢٠٠٠: الأساس ٨٬٠٠٠ → تأمين مالك ٨٠ وصافي ٧٬٥٢٠', s3 && [s3.base, s3.owner_insurance, s3.owner_net]);

// ٦) حماية: نسبة تأمين أكبر من نصيب العربية بتترفض، مش بتطلع سالب
TS.saveInsurance({ pct: 0.2, base: 'cargo' });
const s4 = PL.splitPrice(10000, 'single', null, 0, null, { cargoValue: 100000 });
ok(s4 && s4.ok === false && s4.code === 'OWNER_INSURANCE_OVER_SHARE', 'تأمين مالك أكبر من نصيب العربية → مرفوض بكود واضح', s4 && s4.code);

// ٧) الإعداد في مكانه الصح: pricing.sales_layer، والشاشة بتقراه
TS.saveInsurance({ pct: 0.015, base: 'trip' });
const pv = (D.getSettings().pricing || {}).sales_layer || {};
ok(near(pv.insurance_pct, 0.015) && pv.insurance_base === 'trip', 'الإعداد متسجل في pricing.sales_layer.insurance_pct/base', [pv.insurance_pct, pv.insurance_base]);
const appSrc = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
ok(appSrc.includes("'تأمين على المالك %'") && appSrc.includes("insurance_base: insBase.value"), 'شاشة الإعدادات فيها الحقلين وبتبعتهما مع الحفظ');
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(srvSrc.includes("'insurance_pct' in b") && srvSrc.includes("D.audit(u.username, 'insurance_pct'"), 'السيرفر بيحفظ الإعداد ويكتبه في التدقيق');
ok(srvSrc.includes("insurance_pct: require('./pricelayer').ownerInsuranceCfg().pct"), 'الإعداد بيتعرض في meta للإعدادات');

// رجّع الافتراضي صفر عشان التيستات اللي بعده ما تتأثرش
TS.saveInsurance({ pct: 0, base: 'trip' });

console.log(fails ? '\nFAILED owner-insurance-pct — ' + fails + '/' + checks : '\nOK owner-insurance-pct — ' + checks + '/' + checks + ' فحص: تأمين على مبلغ المالك، صفر افتراضيًا، بسطر منفصل في الكشف');
process.exit(fails ? 1 : 0);
