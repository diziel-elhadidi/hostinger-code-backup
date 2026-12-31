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
// ٣١ ديسمبر ٢٠٢٦ (النموذج النهائي): العميل = مالك + تأمين + ديزل = ١٦٬٤٠٠ + ٢٬٠٥٠ + ١٬٦٤٠ = ٢٠٬٠٩٠
T.ok(r.client_price === 20090, 'سعر العميل = مالك + تأمين + ديزل = ٢٠٬٠٩٠', r.client_price);
T.ok(Math.abs(r.diff - 4305) < 0.01, 'الفرق ٤٬٣٠٥ (٢٠٬٠٩٠ − ١٦٬٤٠٠ + إداري ٦١٥)', r.diff);
T.ok(Math.abs(r.agent - 328) < 0.01, 'نصيب الوكيل ٢٪ من سعر العربية = ٣٢٨', r.agent);
T.ok(Math.abs(r.insurance_reserve - 2050) < 0.01, 'التأمينات المحجوزة ١٠٪ × B ٢٠٬٥٠٠ = ٢٬٠٥٠', r.insurance_reserve);
T.ok(Math.abs(r.diesel - 1640) < 0.01, 'عمولة ديزل = ٨٪ × B ٢٠٬٥٠٠ = ١٬٦٤٠', r.diesel);
T.ok(Math.abs(r.admin - 615) < 0.01, 'الإداري ٣٪ × B ٢٠٬٥٠٠ = ٦١٥ (جوّه ديزل، مش على العميل)', r.admin);
T.ok(Math.abs(r.total - 22902.6) < 0.02, 'إجمالي العميل ٢٢٬٩٠٢٫٦٠', r.total);
// الوكيل بيتخصم من ديزل، فمش مكوّن على العميل
T.ok(Math.abs(r.truck + r.insurance_reserve + r.diesel - r.client_price) < 0.01, 'العربية + تأمينات + ديزل = سعر العميل بالظبط', null);

// مفيش وكيل: نصيب الوكيل بيروح لديزل — سعر العميل مايتغيّرش
const noAgent = MR.build(16400, { hasAgent: false });
T.ok(noAgent.client_price === r.client_price, 'من غير وكيل: سعر العميل زي ما هو', noAgent.client_price);
T.ok(Math.abs(noAgent.diesel - r.diesel) < 0.01, 'وديزل ٨٪ × B زي ما هو (الوكيل كان بيتخصم منه، مش بيضاف له)', { withAgent: r.diesel, without: noAgent.diesel });
T.done();
