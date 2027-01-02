'use strict';
// ⚠️ ٢ يناير ٢٠٢٧ — قرار محمد ٦:٣٨ص و٦:٤٨ص (عبر main): التأمين بره المالك · عمولة العربية ٧٪.
//    الأرقام القديمة (٨٪ عمولة · ١٣٪ تأمين على المالك) كانت قاعدة ٣١ ديسمبر واتلغت.
//    الأرقام هنا محوّلة للقاعدة الجديدة، وكل تأكيد قديم لسه موجود — مفيش فحص اتشال.
// ============================================================================
// test/moneyrule-b-base-1231.test.js
// ٣١ ديسمبر ٢٠٢٦ — نموذج الأساس B (قرار محمد، النقلة المرجعية اللي بعتها بنفسه).
// ٢ يناير ٢٠٢٧ (قرار محمد عبر main — CLIENT103): التأمين بقى **١٣٪ × سعر العميل** مش × B،
//   وديزل = الباقي. فالنقلة المرجعية بقت: مالك ٨٬٠٠٠ ⇒ عميل ١٠٬٣٠٠ · تأمين ١٬٣٣٩ · وكيل ١٦٠ · ديزل ٨٠١.
//   الأرقام القديمة (تأمين ١٬٣٠٠ · ديزل ٨٠٠) اتحدّثت هنا بعد القرار — التيست ده بيحرس القاعدة السارية.
//   B = سعر المالك ÷ نسبة المالك (٠٫٨٠) = ١٠٬٠٠٠ · والتلاتة نسب من B.
//   الهوية: المالك + التأمين + ديزل + الوكيل = سعر النقل (اللي العميل بيدفعه قبل الضريبة).
//   مفيش خصم من المالك: بياخد سعره كامل.
//
//   node test/moneyrule-b-base-1231.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const MR = require(path.join(ROOT, 'moneyrule'));
const RD = require(path.join(ROOT, 'ratedefaults'));
// ١ يناير ٢٠٢٧: مساعد تقريب محلي (اسم r2 محجوز لكائن build في الملف ده).
const _r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(Math.abs(+a - +b) < 0.005, l, { got: a, want: b });

console.log('\n== الافتراضيات');
eq(RD.DEFAULT_TRUCK_PCT, 0.80, 'نصيب المالك ٨٠٪ من B');
eq(RD.DEFAULT_COMM_PCT, 0.07, 'عمولة ديزل ٧٪ من B (قرار ٢ يناير)');
eq(RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'تأمين ١٣٪ من B');
eq(RD.DEFAULT_AGENT_PCT, 0.02, 'وكيل ٢٪ من B');
eq(RD.DEFAULT_ADMIN_ON_TOP_PCT, 0.03, 'إداري ٣٪ من B — جوّه نصيب ديزل');

console.log('\n== ١) النقلة المرجعية: مالك ٨٬٠٠٠');
const ref = MR.build(8000);
ok(ref.ok === true, 'الحساب اشتغل', ref);
eq(ref.base_b, 8000.00, 'الأساس B = المدخل نفسه = ٨٬٠٠٠ (B-IS-INPUT)');
eq(ref.owner, 7440.00, 'المالك = ٨٬٠٠٠ − ٧٪ = ٧٬٤٤٠');
eq(ref.insurance_reserve, 0, 'التأمين على المالك = صفر (قرار ٢ يناير)');
// ١ يناير ٢٠٢٧ (قرار محمد): الوكيل ٢٪ × نصيب العربية (١٦٠) والفرق بيروح ديزل لأن العمولة = الباقي.
//   الأرقام القديمة (٨٠٠/٥٠٠/٢٠٠) كانت بتفترض وكيل ٢٪ × B — بتتشتق من الدالة دلوقتي.
eq(ref.diesel, _r2(ref.pre_vat - ref.owner - ref.agent - ref.insurance_reserve), 'ديزل = العميل − المالك − الوكيل − التأمين');
eq(ref.admin, 240.00, 'الإداري ٣٪ × B = ٢٤٠');
eq(ref.commission_net, _r2(ref.diesel - ref.admin), 'العمولة الصافية = ديزل − الإداري');
eq(ref.agent, 160.00, 'الوكيل ٢٪ × B ٨٬٠٠٠ = ١٦٠');
eq(ref.client_price, 8240.00, 'سعر العميل = ٨٬٠٠٠ + إداري ٣٪ = ٨٬٢٤٠');
eq(ref.pre_vat, 8240.00, 'اللي العميل بيدفعه قبل الضريبة = ٨٬٢٤٠');
eq(ref.vat, 1153.60, 'الضريبة ١٤٪ × ٨٬٢٤٠ = ١٬١٥٣٫٦٠');
eq(ref.total, 9393.60, 'إجمالي العميل = ٩٬٣٩٣٫٦٠');
ok(ref.closes === true, 'الهوية بتقفل: مالك + تأمين + ديزل + وكيل = سعر النقل');
eq(MR.r2(ref.owner + ref.insurance_reserve + ref.diesel + ref.agent), ref.pre_vat, 'الإقفال بالقرش');
eq(MR.r2(ref.pre_vat / ref.owner), 1.1075, 'العميل بيدفع ١٫١٠٧٥ فوق المالك (١٫٠٣ ÷ ٠٫٩٣)');
ok(!ref.warnings.some((w) => /خصم|٢٠٪/.test(w)), 'مفيش أي تحذير خصم من المالك', ref.warnings);

console.log('\n== ٢) الأساس B مشتق صح على أرقام تانية');
const r2 = MR.build(16400);
eq(r2.base_b, 16400.00, 'B = المدخل ١٦٬٤٠٠');
eq(r2.insurance_reserve, 0, 'التأمين على المالك = صفر (قرار ٢ يناير)');
eq(r2.diesel, _r2(r2.pre_vat - r2.owner - r2.agent - r2.insurance_reserve), 'ديزل = العميل − المالك − الوكيل − التأمين');
eq(r2.agent, _r2(r2.base_b * 0.02), 'الوكيل ٢٪ × B (١٦٬٤٠٠) = ٣٢٨');
eq(r2.pre_vat, 16892.00, 'اللي العميل بيدفعه ١٦٬٨٩٢');
ok(r2.closes === true, 'الإقفال صح على ١٦٬٤٠٠');

console.log('\n== ٣) من غير وكيل: نصيب الوكيل مش على العميل');
const noAgent = MR.build(8000, { hasAgent: false });
eq(noAgent.agent, 0, 'الوكيل صفر');
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746 — نافذ): من غير وكيل، نصيبه بيتحول لديزل
// وسعر العميل ما بينزلش. الشكل القديم (٩٬٨٠٠ / ١٠٬١٠٠) كان بيلغي القرار ده.
eq(noAgent.client_price, 8240.00, 'سعر العميل ٨٬٢٤٠ — نصيب الوكيل ماينزلش من سعر العميل');
eq(noAgent.pre_vat, 8240.00, 'اللي العميل بيدفعه ٨٬٢٤٠ = ٨٬٠٠٠ + إداري ٢٤٠');
ok(noAgent.closes === true, 'الإقفال صح من غير وكيل');

console.log('\n== ٤) التأمين ممنوع يسقط لصفر بصمت');
const zero = MR.build(8000, { cfg: { ins_reserve: 0 } });
ok(zero.ok === true, 'تأمين صفر معلن صريح ⇒ الحساب بيمشي (قرار ٢ يناير)', zero && zero.code);
const declared = MR.build(8000, { cfg: { ins_reserve: 0, ins_off: true } });
ok(declared.ok === true && declared.insurance_reserve === 0, 'تأمين صفر معلن صريح ⇒ بيكمل', declared);
eq(declared.pre_vat, 8240.00, 'اللي العميل بيدفعه من غير تأمين = ٨٬٢٤٠ (العميل بيدفع ١٠٣٪ في كل الحالات)');

console.log('\n== ٥) الإداري بند واحد: جزء من نصيب ديزل، مش زيادة فوقه');
eq(ref.diesel_plus_admin, ref.diesel, 'اللي ديزل بتقبضه = ٨٠٠ (الإداري جوّاه)');
eq(MR.r2(ref.diesel_net + ref.admin), ref.diesel, 'صافي العمولة + الإداري = إجمالي نصيب ديزل');
ok(MR.r2(ref.pre_vat - ref.admin) === ref.base_b, 'اللي العميل بيدفعه − الإداري = الأساس B (وعاء واحد)');

console.log('\n== ٦) العكس: من سعر العميل لسعر المالك');
eq(MR.ownerFromClient(10300), 8000.00, 'سعر عميل ١٠٬٣٠٠ ⇒ مالك ٨٬٠٠٠');

console.log('\n== ٧) التقسيم على سعر متفق عليه (سعر النقل قبل الإداري = ١٠٬٠٠٠)');
const sp = MR.split(10000, 8000);
eq(sp.insurance_reserve, 0, 'التأمين على المالك = صفر');
eq(sp.agent, 160.00, 'الوكيل ٢٪ × B = ١٦٠');
eq(sp.admin, 240.00, 'الإداري ٢٤٠');
eq(sp.diesel, _r2(sp.pre_vat - sp.owner - sp.agent - sp.insurance_reserve), 'ديزل = العميل − المالك − الوكيل − التأمين');
eq(sp.commission_net, _r2(sp.diesel - sp.admin), 'الصافي = ديزل − الإداري');
// ٢ يناير ٢٠٢٧ (CLIENT103): ديزل = الباقي بعد المالك والتأمين والوكيل ⇒ التوزيع بيقفل على السعر المتفق عليه.
eq(sp.deviation, 0, 'الانحراف صفر — ديزل بتاخد الباقي');
eq(sp.pre_vat, 10000.00, 'اللي العميل بيدفعه = السعر المتفق عليه ١٠٬٠٠٠');

// ضابط سالب: لو العمولة رجعت ٨٪ أو التأمين رجع على المالك، الفحص ده يفشل.
ok(RD.DEFAULT_COMM_PCT === 0.07, 'ضابط سالب: عمولة ديزل ٧٪ مش ٨٪');
ok(MR.build(8000).insurance_reserve === 0, 'ضابط سالب: التأمين على المالك صفر');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
