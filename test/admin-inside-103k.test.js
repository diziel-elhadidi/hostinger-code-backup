'use strict';
// test/admin-inside-103k.test.js — قفل على أرقام محمد (٣١ ديسمبر ٢٠٢٦):
//   مالك ٨٠٬٠٠٠ ⇒ العميل ١٠٣٬٠٠٠ بالظبط · ديزل ٨٬٠٠٠ منها إداري ٣٬٠٠٠ ⇒ صافي ٥٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ٢٬٠٠٠.
//   الإداري **جوّه** نصيب ديزل، مش بيتضاف فوق سعر العميل.
//   الفخ: سعر النقل قبل الإداري هو ١٠٠٬٠٠٠ — اللي بيمرر ١٠٣٬٠٠٠ مكانه بيطلّع فاتورة أكبر.
const assert = require('node:assert');
const MR = require('../moneyrule');
const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const OWNER = 80000;
const FREIGHT = 100000;      // سعر النقل قبل الإداري
const CLIENT = 103000;       // اللي العميل بيدفعه قبل الضريبة

const b = MR.build(OWNER, {});
assert.strictEqual(b.ok, true, 'build اشتغل');
assert.strictEqual(r2(b.client_price), FREIGHT, 'سعر النقل قبل الإداري ١٠٠٬٠٠٠');
assert.strictEqual(r2(b.pre_vat), CLIENT, 'اللي العميل بيدفعه ١٠٣٬٠٠٠ بالظبط — مش ١٠٦٬٠٩٠');
assert.strictEqual(r2(b.admin), 3000, 'الإداري ٣٬٠٠٠');
// ١ يناير ٢٠٢٧ (قرار محمد: الوكيل ٢٪ × نصيب العربية): الوكيل بقى ١٬٦٠٠ بدل ٢٬٠٠٠،
//   والفرق ٤٠٠ راح ديزل لأن العمولة = الباقي ⇒ ديزل ٨٬٤٠٠ وصافيه ٥٬٤٠٠. الإداري ٣٬٠٠٠ زي ما هو.
assert.strictEqual(r2(b.diesel), 8400, 'ديزل ٨٬٤٠٠ والإداري جوّاها');
assert.strictEqual(r2(b.commission_net), 5400, 'صافي ديزل ٥٬٤٠٠');
assert.strictEqual(r2(b.owner), 80000, 'المالك ٨٠٬٠٠٠ كامل');
assert.strictEqual(r2(b.insurance_reserve), 13000, 'التأمين ١٣٬٠٠٠');
assert.strictEqual(r2(b.agent), 1600, 'الوكيل ٢٪ × نصيب العربية ٨٠٬٠٠٠ = ١٬٦٠٠');
assert.strictEqual(r2(b.vat), 14420, 'ضريبة ١٤٪ على ١٠٣٬٠٠٠');
assert.strictEqual(r2(b.total), 117420, 'إجمالي العميل ١١٧٬٤٢٠');
assert.strictEqual(b.closes, true, 'المجموع بيقفل');

const s = PL.splitPrice(FREIGHT, 'single', OWNER, 0);
assert.strictEqual(s.ok, true, 'splitPrice اشتغل');
assert.strictEqual(r2(s.invoice), CLIENT, 'نفس الرقم من مسار الفاتورة');
assert.strictEqual(r2(s.admin), 3000, 'الإداري ٣٬٠٠٠');
assert.strictEqual(r2(s.comm), 5400, 'صافي ديزل ٥٬٤٠٠');
assert.strictEqual(r2(s.dizel_take), 8400, 'ديزل ٨٬٤٠٠');
assert.strictEqual(r2(s.cost_budget), 80000, 'المالك ٨٠٬٠٠٠');

// القفل العكسي: تمرير الإجمالي مكان سعر النقل بيكسر الرقم — عشان الفخ يبان لو رجع تاني.
const wrong = PL.splitPrice(CLIENT, 'single', OWNER, 0);
assert.notStrictEqual(r2(wrong.invoice), CLIENT, 'تمرير ١٠٣٬٠٠٠ كسعر نقل مرفوض — الرقم بيتغيّر');

console.log('OK — الإداري جوّه الـ٨٬٠٠٠ · العميل ١٠٣٬٠٠٠ · صافي ديزل ٥٬٠٠٠');
