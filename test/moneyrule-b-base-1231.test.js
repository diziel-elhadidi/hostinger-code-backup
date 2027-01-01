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
// ١ يناير ٢٠٢٧: مساعد تقريب محلي (اسم r2 محجوز لكائن build في الملف ده).
const _r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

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
const ref = MR.build(8000);
ok(ref.ok === true, 'الحساب اشتغل', ref);
eq(ref.base_b, 10000.00, 'الأساس B = ٨٬٠٠٠ ÷ ٠٫٨٠ = ١٠٬٠٠٠');
eq(ref.owner, 8000.00, 'المالك ٨٬٠٠٠ — سعره كامل، مفيش خصم');
eq(ref.insurance_reserve, 1300.00, 'التأمين ١٣٪ × B = ١٬٣٠٠');
// ١ يناير ٢٠٢٧ (قرار محمد): الوكيل ٢٪ × نصيب العربية (١٦٠) والفرق بيروح ديزل لأن العمولة = الباقي.
//   الأرقام القديمة (٨٠٠/٥٠٠/٢٠٠) كانت بتفترض وكيل ٢٪ × B — بتتشتق من الدالة دلوقتي.
eq(ref.diesel, _r2(ref.pre_vat - ref.owner - ref.agent - ref.insurance_reserve), 'ديزل = العميل − المالك − الوكيل − التأمين');
eq(ref.admin, 300.00, 'الإداري ٣٪ × B = ٣٠٠ (جزء من الـ٨٠٠)');
eq(ref.commission_net, _r2(ref.diesel - ref.admin), 'العمولة الصافية = ديزل − الإداري');
eq(ref.agent, _r2(ref.owner * 0.02), 'الوكيل ٢٪ × نصيب العربية');
eq(ref.client_price, 10000.00, 'سعر النقل قبل الإداري = ١٠٬٠٠٠');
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
eq(r2.diesel, _r2(r2.pre_vat - r2.owner - r2.agent - r2.insurance_reserve), 'ديزل = العميل − المالك − الوكيل − التأمين');
eq(r2.agent, _r2(r2.owner * 0.02), 'الوكيل ٢٪ × نصيب العربية (١٦٬٤٠٠)');
eq(r2.pre_vat, 21115.00, 'اللي العميل بيدفعه ٢١٬١١٥');
ok(r2.closes === true, 'الإقفال صح على ١٦٬٤٠٠');

console.log('\n== ٣) من غير وكيل: نصيب الوكيل مش على العميل');
const noAgent = MR.build(8000, { hasAgent: false });
eq(noAgent.agent, 0, 'الوكيل صفر');
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746 — نافذ): من غير وكيل، نصيبه بيتحول لديزل
// وسعر العميل ما بينزلش. الشكل القديم (٩٬٨٠٠ / ١٠٬١٠٠) كان بيلغي القرار ده.
eq(noAgent.client_price, 10000.00, 'سعر النقل قبل الإداري ١٠٬٠٠٠ — نصيب الوكيل ماينزلش من سعر العميل');
eq(noAgent.pre_vat, 10300.00, 'اللي العميل بيدفعه ١٠٬٣٠٠ = ١٠٬٠٠٠ + إداري ٣٠٠');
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
const sp = MR.split(10000, 8000);
eq(sp.insurance_reserve, 1300.00, 'التأمين ١٬٣٠٠');
eq(sp.agent, _r2(8000 * 0.02), 'الوكيل ٢٪ × نصيب العربية (٨٬٠٠٠) = ١٦٠');
eq(sp.admin, 300.00, 'الإداري ٣٠٠');
eq(sp.diesel, _r2(sp.pre_vat - 8000 - sp.agent - sp.insurance_reserve), 'ديزل = العميل − المالك − الوكيل − التأمين');
eq(sp.commission_net, _r2(sp.diesel - sp.admin), 'الصافي = ديزل − الإداري');
// ١ يناير ٢٠٢٧: السعر ١٠٬٠٠٠ اتحدد على قاعدة الوكيل ٢٪ × سعر النقل، فبقى ينحرف ٤٠ عن القاعدة الجديدة
//   (الوكيل ٢٪ × نصيب العربية). الانحراف المتوقع = فرق الوكيل نفسه، مش صفر.
eq(sp.deviation, _r2(8000 * 0.02 * 0 + (200 - sp.agent)), 'الانحراف = فرق الوكيل القديم (٢٠٠) عن الجديد');
eq(sp.pre_vat, 10300.00, 'اللي العميل بيدفعه = ١٠٬٣٠٠');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
