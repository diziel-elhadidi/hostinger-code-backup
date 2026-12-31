'use strict';
// ============================================================================
// test/moneyrule-b-base-1231.test.js
// ٣١ ديسمبر ٢٠٢٦ — نموذج الأساس B (قرار محمد، النقلة المرجعية اللي بعتها بنفسه):
//   مالك ٨٬٠٠٠ ⇒ عميل ١٠٬٣٠٠ · تأمين ١٬٣٠٠ · ديزل ٨٠٠ · وكيل ٢٠٠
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

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (a, b, l) => ok(Math.abs(+a - +b) < 0.005, l, { got: a, want: b });

console.log('\n== الافتراضيات');
eq(RD.DEFAULT_TRUCK_PCT, 0.80, 'نصيب المالك ٨٠٪ من B');
eq(RD.DEFAULT_COMM_PCT, 0.08, 'عمولة ديزل ٨٪ من B (قرار ٣١ ديسمبر)');
eq(RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'تأمين ١٣٪ من B');
eq(RD.DEFAULT_AGENT_PCT, 0.02, 'وكيل ٢٪ من B');
eq(RD.DEFAULT_ADMIN_ON_TOP_PCT, 0.03, 'إداري ٣٪ من B — جوّه نصيب ديزل');

console.log('\n== ١) النقلة المرجعية: مالك ٨٬٠٠٠');
// ٣١ ديسمبر ٢٠٢٦ (CLIENT-PRICE-SINGLE): client_price بقى اللي العميل بيدفعه (فيه الإداري)، وسعر النقل
//   قبل الإداري بقى حقل freight_price. القديم: client_price = ١٠٬٠٠٠ · الجديد: freight_price = ١٠٬٠٠٠
//   و client_price = ١٠٬٣٠٠ · السبب: قرار main — اسم واحد لرقم واحد.
const ref = MR.build(8000);
ok(ref.ok === true, 'الحساب اشتغل', ref);
eq(ref.base_b, 10000.00, 'الأساس B = ٨٬٠٠٠ ÷ ٠٫٨٠ = ١٠٬٠٠٠');
eq(ref.owner, 8000.00, 'المالك ٨٬٠٠٠ — سعره كامل، مفيش خصم');
eq(ref.insurance_reserve, 1300.00, 'التأمين ١٣٪ × B = ١٬٣٠٠');
eq(ref.diesel, 800.00, 'ديزل ٨٪ × B = ٨٠٠');
eq(ref.admin, 300.00, 'الإداري ٣٪ × B = ٣٠٠ (جزء من الـ٨٠٠)');
eq(ref.commission_net, 500.00, 'العمولة الصافية = ٨٠٠ − ٣٠٠ = ٥٠٠');
eq(ref.agent, 200.00, 'الوكيل ٢٪ × B = ٢٠٠');
eq(ref.freight_price, 10000.00, 'سعر النقل قبل الإداري = ١٠٬٠٠٠');
eq(ref.client_price, 10300.00, 'واللي العميل بيدفعه = ١٠٬٣٠٠ (فيه الإداري)');
eq(ref.pre_vat, 10300.00, 'اللي العميل بيدفعه قبل الضريبة = ١٠٬٣٠٠');
eq(ref.vat, 1442.00, 'الضريبة ١٤٪ × ١٠٬٣٠٠ = ١٬٤٤٢');
eq(ref.total, 11742.00, 'إجمالي العميل = ١١٬٧٤٢');
ok(ref.closes === true, 'الهوية بتقفل: مالك + تأمين + ديزل + وكيل = سعر النقل');
eq(MR.r2(ref.owner + ref.insurance_reserve + ref.diesel + ref.agent), ref.pre_vat, 'الإقفال بالقرش');
eq(MR.r2(ref.pre_vat / ref.owner), 1.2875, 'العميل بيدفع ١٫٢٨٧٥ فوق المالك (١٫٠٣ ÷ ٠٫٨٠)');
ok(!ref.warnings.some((w) => /خصم|٢٠٪/.test(w)), 'مفيش أي تحذير خصم من المالك', ref.warnings);

console.log('\n== ٢) الأساس B مشتق صح على أرقام تانية');
const r2 = MR.build(16400);
eq(r2.base_b, 20500.00, 'B لمالك ١٦٬٤٠٠ = ٢٠٬٥٠٠');
eq(r2.insurance_reserve, 2665.00, 'التأمين ٢٬٦٦٥');
eq(r2.diesel, 1640.00, 'ديزل ١٬٦٤٠');
eq(r2.agent, 410.00, 'الوكيل ٤١٠');
eq(r2.pre_vat, 21115.00, 'اللي العميل بيدفعه ٢١٬١١٥');
ok(r2.closes === true, 'الإقفال صح على ١٦٬٤٠٠');

console.log('\n== ٣) من غير وكيل: نصيب الوكيل مش على العميل');
const noAgent = MR.build(8000, { hasAgent: false });
eq(noAgent.agent, 0, 'الوكيل صفر');
// ٣١ ديسمبر ٢٠٢٦ (NO-AGENT-SHARE): القديم ٩٬٨٠٠ · الجديد ١٠٬٠٠٠ · السبب: قرار محمد 322895746 —
//   من غير وكيل العميل بيدفع زي ما هو، ونصيب الوكيل (٢٠٠) بيروح لديزل مش بيخصم من السعر.
eq(noAgent.freight_price, 10000.00, 'سعر النقل قبل الإداري ١٠٬٠٠٠ — نصيب الوكيل راح لديزل');
eq(noAgent.pre_vat, 10300.00, 'اللي العميل بيدفعه ١٠٬٣٠٠ — زي قرار محمد: العميل ما اتغيّرش');
ok(noAgent.closes === true, 'الإقفال صح من غير وكيل');

console.log('\n== ٤) التأمين ممنوع يسقط لصفر بصمت');
const zero = MR.build(8000, { cfg: { ins_reserve: 0 } });
ok(zero.ok === false && zero.code === 'INSURANCE_ZERO', 'تأمين صفر غير معلن ⇒ الحساب بيقف', zero);
const declared = MR.build(8000, { cfg: { ins_reserve: 0, ins_off: true } });
ok(declared.ok === true && declared.insurance_reserve === 0, 'تأمين صفر معلن صريح ⇒ بيكمل', declared);
eq(declared.pre_vat, 9000.00, 'اللي العميل بيدفعه من غير تأمين = ٩٬٠٠٠');

console.log('\n== ٥) الإداري بند واحد: جزء من نصيب ديزل، مش زيادة فوقه');
eq(ref.diesel_plus_admin, ref.diesel, 'اللي ديزل بتقبضه = ٨٠٠ (الإداري جوّاه)');
eq(MR.r2(ref.diesel_net + ref.admin), ref.diesel, 'صافي العمولة + الإداري = إجمالي نصيب ديزل');
ok(MR.r2(ref.pre_vat - ref.admin) === ref.base_b, 'اللي العميل بيدفعه − الإداري = الأساس B (وعاء واحد)');

console.log('\n== ٦) العكس: من سعر العميل لسعر المالك');
eq(MR.ownerFromClient(10300), 8000.00, 'سعر عميل ١٠٬٣٠٠ ⇒ مالك ٨٬٠٠٠');

console.log('\n== ٧) التقسيم على سعر متفق عليه (سعر النقل قبل الإداري = ١٠٬٠٠٠)');
// ٣١ ديسمبر ٢٠٢٦ (CLIENT-PRICE-SINGLE): المدخل بقى سعر العميل اللي بيدفعه فعلاً (١٠٬٣٠٠، فيه الإداري).
//   القديم ١٠٬٠٠٠ (قبل الإداري) · الجديد ١٠٬٣٠٠ · السبب: قرار main إن client_price = اللي العميل بيدفعه،
//   والإداري بيتشال من السعر في split بدل ما يتضاف فوقه (كان بيتحسب مرتين).
const sp = MR.split(10300, 8000);
eq(sp.insurance_reserve, 1300.00, 'التأمين ١٬٣٠٠');
eq(sp.agent, 200.00, 'الوكيل ٢٠٠');
eq(sp.admin, 300.00, 'الإداري ٣٠٠');
eq(sp.diesel, 800.00, 'ديزل = ١٠٬٣٠٠ − ٨٬٠٠٠ − ١٬٣٠٠ − ٢٠٠ = ٨٠٠');
eq(sp.commission_net, 500.00, 'الصافي ٥٠٠');
eq(sp.deviation, 0, 'السعر المتفق مطابق للقاعدة ⇒ انحراف صفر');
eq(sp.pre_vat, 10300.00, 'اللي العميل بيدفعه = ١٠٬٣٠٠');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
