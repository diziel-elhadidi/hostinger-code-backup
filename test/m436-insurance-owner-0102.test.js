'use strict';
// ============================================================================
// test/m436-insurance-owner-0102.test.js — M436-INSURANCE-OWNER
//   قرار محمد ٢ يناير ٢٠٢٧ ٣:٣٩م (رسالة تيليجرام 343893714، عبر main):
//   «تسعير مع النقلة ١٠٠ / إدارية ٣ / عميل ١٠٣ / مالك ٨٠ / ديزل ٢٣ تدفع منهم الوكيل والتأمين».
//   والأصل ٢٨ ديسمبر ٢٠٢٧ على ١٠٬٠٠٠: عميل ١٠٬٣٠٠ · العربية تستلم ٨٬٠٠٠ بعد تأمين ١٣٪ · ديزل ١٬٠٠٠
//   منها ٢٠٠ للوكيل ⇒ ٨٠٠. يعني التأمين **بيتخصم من المالك**، مش بند على العميل.
//   ده بيلغي قرار ٢٨٢ (٦:٣٨ص نفس اليوم: المالك ٩٣ والتأمين صفر).
//   نطاق: الحساب بيتنادى وقت إنشاء النقلة — النقلات والفواتير وكشوف الملاك القديمة مش بتتحسب تاني.
//   node test/m436-insurance-owner-0102.test.js
// ============================================================================
const os = require('node:os'), path = require('node:path'), fs = require('node:fs');
const DIR = path.join(os.tmpdir(), 'dz-test-m436ins');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const MR = require('../moneyrule');
const S = { truck_pct: 0.80, diesel_pct: 0.07, agent_commission_pct: 0.02, admin_fee_pct: 0.03, vat_rate: 0.14, min_diziel_pct: 0.07, company_insurance_on: 'on', owner_insurance_on: 'off', money_pct_basis: 'm436', ins_off_share: 'diesel' };
const ON = Object.assign({}, S, { insurance_reserve_pct: 0.13, insurance_off: '0' });
const OFF = Object.assign({}, S, { insurance_reserve_pct: 0.13, insurance_off: '1' });
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x !== undefined ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x !== undefined ? '  [' + x + ']' : '')); } };

const b100 = MR.build(100, { settings: ON });
const b10k = MR.build(10000, { settings: ON });
console.log('  (build 100: ' + JSON.stringify({ c: b100.client_price, o: b100.owner, i: b100.insurance_reserve, d: b100.diesel, n: b100.commission_net, a: b100.agent, ad: b100.admin }) + ')');
ok(b100.ok === true && b100.closes === true, 'الحساب قافل على سعر العميل', b100.ok + '/' + b100.closes);
ok(b100.client_price === 103, 'العميل ١٠٣ على ناولون ١٠٠', b100.client_price);
ok(b100.owner === 80, 'المالك ٨٠ = ٨٠٪ × الناولون (ثابت، مش ٩٣ ناقص تأمين)', b100.owner);
ok(b100.insurance_reserve === 13, 'التأمين ١٣ محجوز (١٣٪ × الناولون)', b100.insurance_reserve);
ok(b100.diesel === 23, 'ديزل ٢٣ = ١٠٣ − ٨٠ (فيه الإداري ٣)', b100.diesel);
ok(b100.commission_net === 5, 'commission_net ٥ (تعريفه القديم بعد الإداري)', b100.commission_net);
ok(b100.diesel_net_after_agent_and_insurance === 8, 'صافي ديزل ٨ = ٢٣ − ٢ وكيل − ١٣ تأمين', b100.diesel_net_after_agent_and_insurance);
ok(b100.agent === 2 && b100.admin === 3, 'الوكيل ٢ والإداري ٣', b100.agent + '/' + b100.admin);

console.log('  (build 10000: ' + JSON.stringify({ c: b10k.client_price, o: b10k.owner, i: b10k.insurance_reserve, d: b10k.diesel, n: b10k.commission_net }) + ')');
ok(b10k.client_price === 10300 && b10k.owner === 8000 && b10k.insurance_reserve === 1300 && b10k.diesel === 2300 && b10k.commission_net === 500,
  '١٠٬٠٠٠: عميل ١٠٣٠٠ · مالك ٨٠٠٠ · ديزل ٢٣٠٠ · تأمين ١٣٠٠ · صافي ٨٠٠',
  JSON.stringify({ c: b10k.client_price, o: b10k.owner, i: b10k.insurance_reserve, d: b10k.diesel, n: b10k.commission_net }));

const sp = MR.split(103, 100, { settings: ON });
ok(sp.ok && sp.owner === 80 && sp.insurance_reserve === 13 && sp.diesel === 23, 'split بنفس الأرقام (مالك ٨٠ · تأمين ١٣ · ديزل ٨)',
  JSON.stringify({ o: sp.owner, i: sp.insurance_reserve, d: sp.diesel }));

// حارس سالب ١: التأمين مقفول ⇒ السلوك القديم بايت-بايت (قرار ٢٨٢) — التغيير مابيمسّش الحالة المقفولة
const off = MR.build(100, { settings: OFF });
ok(off.owner === 80 && off.insurance_reserve === 0 && off.diesel === 23 && off.diesel_net_after_agent_and_insurance === 21,
  'تأمين مقفول: المالك ٨٠ ما اتغيّرش · صافي ديزل ٢١ (٢٣ − ٢)',
  JSON.stringify({ o: off.owner, i: off.insurance_reserve, d: off.diesel, n: off.diesel_net_after_agent_and_insurance }));

// حارس سالب ٢: التأمين على الناولون B مش على سعر العميل — لو اتحسب على ١٠٣ كان المالك طلع ٧٩٫٦١
ok(b100.owner === 80 && b100.owner !== 79.61, 'التأمين محسوب على B (١٠٠) مش على سعر العميل (١٠٣)', b100.owner);

// حارس سالب ٣: الوكيل تكلفة على ديزل — من غير وكيل، صافي ديزل يزيد بنصيبه
const noAgent = MR.build(100, { settings: ON, hasAgent: false });
ok(noAgent.diesel_net_after_agent_and_insurance === 10, 'من غير وكيل: صافي ديزل ١٠ (٢٣ − ١٣)', noAgent.diesel_net_after_agent_and_insurance);

fs.rmSync(DIR, { recursive: true, force: true });
console.log('\n' + (fail ? 'FAIL ' + fail : 'ALL PASS') + ' — نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
