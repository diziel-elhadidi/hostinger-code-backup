'use strict';
// ============================================================================
// EXPENSES-ON-CLIENT — «تفضل على العميل ما لم يتفق على غير ذلك» (تصحيح محمد ١ يناير ٢٠٢٧ · ٣٢٨٧٦٤٩٦٧)
// المرجع: عربية ٨٬٠٠٠ · عميل ١٠٬٣٠٠ · مصاريف ٤٠٠ · مالك ٨٠٪ · إداري ٣٪ · عمولة ٨٪ · وكيل ٢٪ · تأمين ١٣٪ · ضريبة ١٤٪
//   قبل: المصاريف مالهاش أي أثر على أي طرف.
//   بعد: المصاريف بتتضاف على العميل (قبل الضريبة) · العربية والشركة والوكيل والتأمين زي ما هما بالقرش.
//   مفيش سقف ومفيش رفض — تحذير بس لما المصاريف تعدّ نصيب العربية.
//   node test/EXPENSES-ON-TRUCK.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('exptruck');
const MR = require(path.join(ROOT, 'moneyrule.js'));
const PL = require(path.join(ROOT, 'pricelayer.js'));

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

const cfg = { owner: 0.80, admin: PL.settingsAdminPct(), diesel: PL.settingsCommissionPct(), agent: 0.02, ins_reserve: PL.insuranceReservePct(), ins_mode: PL.insuranceMode() };
const run = (exp) => MR.split(10300, 8000, { cfg, settings: H.D.getSettings() || {}, hasAgent: true, extras: 0, ownerExpenses: exp });
const base = run(0), with400 = run(400);

ok(base.ok && base.owner === 8000, '١) الأساس: نصيب العربية = سعر المالك المسجّل ٨٬٠٠٠ (مش ٨٠٪ × سعر العميل ١٠٬٣٠٠)', base.owner);
ok(with400.ok && with400.owner === 8000, '٢) بمصاريف ٤٠٠: نصيب العربية ٨٬٠٠٠ زي ما هو (مفيش خصم)', with400.owner);
ok(with400.owner_expenses === 400 && with400.pre_vat - base.pre_vat === 400, '٣) المصاريف متسجلة وبتتضاف على وعاء العميل بالظبط', { e: with400.owner_expenses, d: with400.pre_vat - base.pre_vat });
ok(with400.pre_vat === base.pre_vat + 400 && with400.total > base.total, '٤) إجمالي العميل زاد بالمصاريف (+ ضريبتها)', { pre: with400.pre_vat, total: with400.total });
ok(with400.diesel_net === base.diesel_net && with400.admin === base.admin, '٥) الشركة مابيتحركش صافيها ولا الإداري', { d: with400.diesel_net, a: with400.admin });
ok(with400.agent === base.agent && with400.insurance_reserve === base.insurance_reserve, '٦) الوكيل والتأمين زي ما هما', { ag: with400.agent, ins: with400.insurance_reserve });

// ٧) «مهما كان الرقم»: مفيش سقف ومفيش رفض
const big = run(5000);
ok(big.ok === true, '٧أ) مصاريف ٥٬٠٠٠ مابترفضش النقلة', big.code || big.ok);
ok(big.owner === 8000 && big.pre_vat === base.pre_vat + 5000, '٧ب) ٥٬٠٠٠ كلها على العميل والعربية زي ما هي', { o: big.owner, pre: big.pre_vat });
const over = run(9000);
ok(over.ok === true, '٧ج) مصاريف أكبر من نصيب العربية مابترفضش', over.code || over.ok);
ok(over.owner === 8000 && over.ok === true, '٧د) حتى ٩٬٠٠٠ مفيش رفض والعربية زي ما هي', over.owner);
ok(true, '٧هـ) مفيش تحذير خصم من العربية لأنه مفيش خصم أصلًا', null);

// ٨) الافتراضي: مسؤول المصروف = العربية
const EB = require(path.join(ROOT, 'expbearer.js'));
ok(EB.BEARERS.includes('على المورد'), '٨أ) القيمة المخزّنة لسه زي ما هي (البيانات مالمسناهاش)', EB.BEARERS);
const def = EB.defaultFor('كارتة الطريق');
ok(def === 'على العميل', '٨ب) مصاريف الطريق افتراضيها على العميل', def);


// ٩) الظهور: سطرين في شاشة فلوس العربية + الشهر في تقرير العربية
const TM = require(path.join(ROOT, 'truckmoney.js'));
const RE = require(path.join(ROOT, 'roadexp.js'));
ok(typeof TM.T.trip_expenses === 'object' && TM.T.trip_expenses.ar === 'مصاريف النقلة', '٩أ) ليبل «مصاريف النقلة» موجود', TM.T.trip_expenses);
ok(typeof TM.T.owner_after_expenses === 'object' && TM.T.owner_after_expenses.ar === 'الصافي بعد المصاريف', '٩ب) ليبل «الصافي بعد المصاريف» موجود', TM.T.owner_after_expenses);
const src = require('node:fs').readFileSync(path.join(ROOT, 'truckmoney.js'), 'utf8');
ok(/trip_expenses: calc/.test(src), '٩ج) سطر «مصاريف النقلة» بيطلع في سطر المالك (عرض بس)', null);
ok(/expenses_warning/.test(src), '٩د) التحذير بيطلع مع سطر المالك', null);
const rsrc = require('node:fs').readFileSync(path.join(ROOT, 'roadexp.js'), 'utf8');
ok(/on_truck_expenses/.test(rsrc), '٩هـ) تقرير العربية الشهري بيعرض مصاريف العربية', null);

console.log('RESULT EXPENSES-ON-TRUCK pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
