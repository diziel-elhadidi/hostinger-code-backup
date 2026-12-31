'use strict';
// ============================================================================
// test/barrier-UJ-RT-7.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: «سعر العميل مقابل سعر الوكيل والعمولة» — سعر العميل = سعر العربية + الفرق،
//   والفرق بيتوزع (تأمينات محجوزة · وكيل · عمولة ديزل)، والعمولة = الباقي (بتقفل على قرش).
//   الفحص على قاعدة الفلوس الحقيقية (moneyrule.build) بمثال محمد المرجعي.
//   node test/barrier-UJ-RT-7.test.js
// ============================================================================
const B = require('./_barrier').boot('uj-rt-7');
const T = require('./_barrier').harness('UJ-RT-7');
const MR = require('../moneyrule');

B.D.setSetting('client_markup_pct', '0.2');
B.D.setSetting('agent_commission_pct', '0.02');
B.D.setSetting('insurance_reserve_pct', '0.1');
B.D.setSetting('admin_fee_pct', '0.03');
B.D.setSetting('vat_rate', '0.14');

const r = MR.build(16400, { hasAgent: true });
T.ok(r.ok && r.closes, 'القاعدة بتقفل: العربية + تأمينات + وكيل + ديزل = سعر العميل', { closes: r.closes });
T.ok(r.truck === 16400, 'سعر العربية ١٦٬٤٠٠ زي ما هو', r.truck);
T.ok(r.client_price === 19680, 'سعر العميل = العربية × ١٫٢ = ١٩٬٦٨٠', r.client_price);
T.ok(Math.abs(r.diff - 3280) < 0.01, 'الفرق ٣٬٢٨٠', r.diff);
T.ok(Math.abs(r.agent - 328) < 0.01, 'نصيب الوكيل ٢٪ من سعر العربية = ٣٢٨', r.agent);
T.ok(Math.abs(r.insurance_reserve - 1640) < 0.01, 'التأمينات المحجوزة ١٠٪ = ١٬٦٤٠', r.insurance_reserve);
T.ok(Math.abs(r.diesel - 1312) < 0.01, 'عمولة ديزل = الباقي ١٬٣١٢', r.diesel);
T.ok(Math.abs(r.admin - 590.4) < 0.01, 'الإداري ٣٪ على سعر العميل = ٥٩٠٫٤٠ (فوقه)', r.admin);
T.ok(Math.abs(r.total - 23108.26) < 0.02, 'إجمالي العميل ٢٣٬١٠٨٫٢٦', r.total);
T.ok(Math.abs(r.truck + r.insurance_reserve + r.agent + r.diesel - r.client_price) < 0.01, 'العربية + تأمينات + وكيل + ديزل = سعر العميل بالظبط', null);

// مفيش وكيل: نصيب الوكيل بيروح لديزل — سعر العميل مايتغيّرش
const noAgent = MR.build(16400, { hasAgent: false });
T.ok(noAgent.client_price === r.client_price, 'من غير وكيل: سعر العميل زي ما هو', noAgent.client_price);
T.ok(Math.abs(noAgent.diesel - (r.diesel + r.agent)) < 0.01, 'ونصيب الوكيل اتحوّل لعمولة ديزل', { withAgent: r.diesel, without: noAgent.diesel });
T.done();
