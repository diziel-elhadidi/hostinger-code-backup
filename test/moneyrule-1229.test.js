'use strict';
// ============================================================================
// moneyrule-1229.test.js — عقد moneyrule الجديد (نموذج الأساس B، ٣١ ديسمبر ٢٠٢٦).
//
//   التيست القديم كان بيتست عقد الـmarkup (سعر العربية + ٢٠٪ + إداري فوقه)، والعقد ده اتغيّر
//   في p1: build(سعر المالك) بقى يشتق الأساس B = المالك ÷ نسبة المالك، والتأمين والوكيل
//   والإداري وديزل نسب من B، والإداري **جوّه** نصيب ديزل.
//
//   المرجع: مالك ١٦٬٤٠٠ ⇒ B = ٢٠٬٥٠٠ · تأمين ٢٬٦٦٥ · ديزل ١٬٦٤٠ (منهم إداري ٦١٥، صافي ١٬٠٢٥)
//   وكيل ٤١٠ · سعر النقل ٢٠٬٥٠٠ · قبل الضريبة ٢١٬١١٥ · ضريبة ١٤٪ ٢٬٩٥٦٫١٠ · الإجمالي ٢٤٬٠٧١٫١٠.
//
//   node test/moneyrule-1229.test.js
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const MR = require('../moneyrule');
const RD = require('../ratedefaults');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

test('الافتراضيات من ratedefaults', () => {
  assert.strictEqual(RD.DEFAULT_TRUCK_PCT, 0.80, 'نسبة المالك ٠٫٨٠');
  assert.strictEqual(RD.DEFAULT_INSURANCE_RESERVE_PCT, 0.13, 'التأمين ١٣٪ من B');
  assert.strictEqual(RD.DEFAULT_ADMIN_ON_TOP_PCT, 0.03, 'الإداري ٣٪');
  assert.strictEqual(RD.DEFAULT_AGENT_PCT, 0.02, 'الوكيل ٢٪');
  assert.strictEqual(RD.DEFAULT_VAT_RATE, 0.14, 'الضريبة ١٤٪');
});

test('مالك ١٦٬٤٠٠ — كل الأرقام', () => {
  const r = MR.build(16400, {});
  assert.strictEqual(r.ok, true, 'الحساب اشتغل');
  assert.strictEqual(r2(r.owner), 16400, 'المالك بياخد سعره كامل');
  assert.strictEqual(r2(r.base_b), 20500, 'الأساس B = ١٦٬٤٠٠ ÷ ٠٫٨٠');
  assert.strictEqual(r2(r.insurance_reserve), 2665, 'تأمين ١٣٪ × B');
  // OLD-MODEL-MONEY-TESTS-08 (١ يناير ٢٠٢٧، أمر main): كان الوكيل ٢٪ × B = ٤١٠.
  //   القرار المنفّذ (مثال محمد المسجّل ١٠٬٠٠٠/٨٬٠٠٠ ⇒ ١٦٠ مش ٢٠٠): الوكيل ٢٪ × **نصيب العربية** = ٣٢٨،
  //   والفرق ٨٢ بيروح نصيب ديزل.
  assert.strictEqual(r2(r.agent), 328, 'وكيل ٢٪ × نصيب العربية (١٦٬٤٠٠) = ٣٢٨');
  assert.strictEqual(r2(r.admin), 615, 'إداري ٣٪ × B');
  // الوكيل بقى ٢٪ × نصيب العربية بدل × B، فالفرق (٨٢) بيروح ديزل: ١٬٦٤٠ + ٨٢ = ١٬٧٢٢
  assert.strictEqual(r2(r.diesel), 1722, 'ديزل ٨٪ × B + فرق الوكيل (فيه الإداري)');
  assert.strictEqual(r2(r.commission_net), 1107, 'صافي ديزل = ١٬٧٢٢ − ٦١٥ (بعد فرق الوكيل ٨٢)');
  assert.strictEqual(r2(r.client_price), 20500, 'سعر النقل قبل الإداري');
  assert.strictEqual(r2(r.pre_vat), 21115, 'اللي العميل بيدفعه = ٢٠٬٥٠٠ + ٦١٥');
  assert.strictEqual(r2(r.vat), 2956.10, 'ضريبة ١٤٪ على ٢١٬١١٥');
  assert.strictEqual(r2(r.total), 24071.10, 'الإجمالي');
  assert.strictEqual(r.closes, true, 'المجموع بيقفل');
});

test('من غير وكيل: النصيب بيتحول لديزل وسعر العميل ما بينزلش', () => {
  const n = MR.build(16400, { hasAgent: false });
  assert.strictEqual(n2(n.agent), 0, 'الوكيل صفر');
  assert.strictEqual(n2(n.diesel), 2050, 'ديزل خدت الـ٤١٠');
  assert.strictEqual(n2(n.pre_vat), 21115, 'سعر العميل ما اتغيّرش');
});
const n2 = (x) => r2(x);

test('تأمين صفر غير معلن ⇒ مرفوض', () => {
  const z = MR.build(16400, { cfg: { ins_reserve: 0 } });
  assert.strictEqual(z.ok, false, 'الحساب بيقف');
  assert.strictEqual(z.code, 'INSURANCE_ZERO', 'السبب: تأمين صفر');
});

test('تأمين صفر معلن صريح ⇒ بيكمل', () => {
  const z = MR.build(16400, { cfg: { ins_reserve: 0, ins_off: true } });
  assert.strictEqual(z.ok, true, 'معلن ⇒ بيكمل');
  assert.strictEqual(r2(z.insurance_reserve), 0, 'التأمين صفر');
  assert.strictEqual(r2(z.pre_vat), 18450, 'اللي العميل بيدفعه من غير تأمين');
});
