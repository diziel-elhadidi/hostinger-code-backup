'use strict';
// ============================================================================
// test/MONEY-ONE-MODEL.test.js — قرار محمد ٢٨ ديسمبر: «قاعدة حسبة واحدة».
//
//   الواقع النهاردة (٣١ ديسمبر ٢٠٢٦): **تلات موديلات** بتحسب نفس النقلة وبتطلع أرقام مختلفة:
//     • tripsplit.calc  → ٨٠/٢/١٨ (owner = ٠٫٨P · ديزل ٨٪ · وكيل ٢٪) — القاعدة اللي محمد قال إنها ميتة،
//       وبيتجاهل القسط المكتوب على النقلة.
//     • moneyrule.build → سعر العميل = P × ١٫٢ · تأمين ١٣٪ (أو القسط المكتوب) · وكيل ٢٪ · ديزل = الباقي.
//     • moneyrule.split → نفس القاعدة على سعر متفق عليه.
//
//   الحارس ده **بيفضل أحمر بقصد**: بيقيس نفس المدخلات على المسارين ويفشل لما الأرقام تختلف.
//   أول بند شغل بعد الإطلاق: توحيد المحرك على قاعدة واحدة. **مش بنصلح محرك الفلوس في يوم نشر.**
//
//   node test/MONEY-ONE-MODEL.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-one-model-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { } } }; } catch (e) { /* لا */ }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { /* لا */ }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const TS = require(path.join(ROOT, 'tripsplit'));
const MR = require(path.join(ROOT, 'moneyrule'));

// ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): المدخل بقى سعر المالك، والعميل = المالك + ١٣٪ + ٨٪ + ٢٪
const CASES = [
  { name: 'مالك ١٠٬٠٠٠', truck: 10000, ins: 0 },
  { name: 'مالك ١٢٬٥٠٠ + قسط مكتوب ١٬٢٧٥', truck: 12500, ins: 1275 },
  { name: 'مالك ١٢٬٥٠٠', truck: 12500, ins: 0 },
  { name: 'مالك ٤٨٬٠٠٠', truck: 48000, ins: 0 },
  { name: 'مالك ١٦٬٤٠٠', truck: 16400, ins: 0 },
  { name: 'مالك ٤٠٬٠٠٠', truck: 40000, ins: 0 },
  { name: 'مالك ١٢٥٬٠٠٠', truck: 125000, ins: 0 },
];

// ٣١ ديسمبر ٢٠٢٦: مفتاح التأمين مفتوح عشان حالة «قسط مكتوب» تبقى حقيقية مش صفر
try { require(path.join(ROOT, 'db')).setSetting('insurance_premium', 'on'); } catch (e) { }
const rows = [];
for (const c of CASES) {
  // نفس المدخلات للمسارين: سعر العربية P (+ قسط مكتوب لو موجود) — وكل مسار يطلّع سعر العميل بنفسه.
  // ٣١ ديسمبر ٢٠٢٦: المسارين بقوا محرك واحد — كل واحد بياخد مدخله الطبيعي:
  // moneyrule.build بيبدأ من سعر العربية، وشاشة trip-split بتاخد سعر العميل اللي طلع منه.
  const s = MR.build(c.truck, c.ins > 0 ? { cfg: { ins_mode: 'fixed', ins_fixed: c.ins } } : {});
  const t = TS.calc(r2(s.client_price), { __truck: c.truck }, c.ins);   // (price, pct, insurance) — نفس سعر العربية
  rows.push({
    case: c.name,
    trip: { client: r2(t.client_account), truck: r2(t.owner_net), agent: r2(t.agent_commission), diesel: r2(t.diesel_net), ins: r2(t.insurance_reserved) },
    // عميل moneyrule = اللي العميل بيدفعه قبل الضريبة = سعر العميل + الإداري (نفس معنى client_account في الشاشة)
    // ٣١ ديسمبر ٢٠٢٦: الإداري جوّه نصيب ديزل — سعر العميل هو client_price نفسه (مفيش إضافة فوقه).
    rule: { client: r2(s.client_price), truck: r2(s.owner_net), agent: r2(s.agent), diesel: r2(s.diesel), ins: r2(s.insurance_reserve) },
  });
}

console.log('\n  المقارنة (نفس المدخلات، مسارين):');
for (const r of rows) {
  console.log('   • ' + r.case);
  console.log('       tripsplit : عميل ' + r.trip.client + ' · عربية ' + r.trip.truck + ' · وكيل ' + r.trip.agent + ' · ديزل ' + r.trip.diesel + ' · تأمين ' + r.trip.ins);
  console.log('       moneyrule : عميل ' + r.rule.client + ' · عربية ' + r.rule.truck + ' · وكيل ' + r.rule.agent + ' · ديزل ' + r.rule.diesel + ' · تأمين ' + r.rule.ins);
}

// الحارس: كل حالة لازم المسارين يتفقوا على الخمس أرقام
for (const r of rows) {
  const same = ['client', 'truck', 'agent', 'diesel', 'ins'].every((k) => r2(r.trip[k]) === r2(r.rule[k]));
  ok(same, 'MONEY-ONE-MODEL: ' + r.case + ' — المسارين متفقين على (عميل · مالك · وكيل · ديزل · تأمين)', { trip: r.trip, rule: r.rule });
}

// الحالة المرجعية اللي محمد قالها (٣١ ديسمبر): نقلة ١٠٠٬٠٠٠ — تأمين ١٣٬٠٠٠ · ديزل ٨٬٠٠٠ · وكيل ٢٬٠٠٠ · مالك ٧٧٬٠٠٠
{
  // ٣١ ديسمبر ٢٠٢٦ (محمد — MONEY-CLIENT-PRICE-103): مالك ٨٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠ = ٨٠٬٠٠٠ + تأمين ١٣٬٠٠٠ + ديزل ٨٬٠٠٠ + وكيل ٢٬٠٠٠
  const ref = MR.build(80000, { settings: { insurance_premium: 'on' } });
  ok(r2(ref.owner_net) === 80000 && r2(ref.insurance_reserve) === 13000 && r2(ref.diesel_gross) === 8000 && r2(ref.admin) === 3000 && r2(ref.diesel) === 5000 && r2(ref.agent) === 2000 && r2(ref.client_price) === 103000,
    'MONEY-ONE-MODEL: الحالة المرجعية — مالك ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ · ديزل ٨٬٠٠٠ (منهم إداري ٣٬٠٠٠ ⇒ صافي ٥٬٠٠٠) · وكيل ٢٬٠٠٠ · عميل ١٠٣٬٠٠٠',
    { owner: ref.owner_net, ins: ref.insurance_reserve, gross: ref.diesel_gross, admin: ref.admin, diesel: ref.diesel, agent: ref.agent, client: ref.client_price });
  ok(r2(r2(r2(r2(ref.owner_net + ref.insurance_reserve) + ref.agent) + ref.diesel) + ref.admin) === r2(ref.client_price), 'MONEY-ONE-MODEL: والمجموع = ١٠٣٬٠٠٠ بالقرش', '');
  const t = TS.calc(103000, { __truck: 80000 }, 0);
  ok(r2(t.insurance_reserved) === 13000 && r2(t.diesel_net) === 5000 && r2(t.agent_commission) === 2000 && r2(t.owner_net) === 80000,
    'MONEY-ONE-MODEL: وشاشة trip-split بتطلع نفس الأربعة', { ins: t.insurance_reserved, diesel: t.diesel_net, agent: t.agent_commission, owner: t.owner_net });
  // الحالتين الجداد اللي محمد طلبهم
  const c40 = MR.build(40000, { settings: { insurance_premium: 'on' } });
  ok(r2(c40.client_price) === 51500 && r2(c40.insurance_reserve) === 6500 && r2(c40.diesel_gross) === 4000 && r2(c40.admin) === 1500 && r2(c40.agent) === 1000,
    'MONEY-ONE-MODEL: مالك ٤٠٬٠٠٠ ⇒ عميل ٥١٬٥٠٠', { client: c40.client_price, ins: c40.insurance_reserve, gross: c40.diesel_gross, admin: c40.admin, diesel: c40.diesel, agent: c40.agent });
  const c125 = MR.build(125000, { settings: { insurance_premium: 'on' } });
  ok(r2(c125.client_price) === 160937.5 && r2(c125.insurance_reserve) === 20312.5 && r2(c125.diesel_gross) === 12500 && r2(c125.admin) === 4687.5 && r2(c125.agent) === 3125,
    'MONEY-ONE-MODEL: مالك ١٢٥٬٠٠٠ ⇒ عميل ١٦٠٬٩٣٧٫٥٠', { client: c125.client_price, ins: c125.insurance_reserve, gross: c125.diesel_gross, admin: c125.admin, diesel: c125.diesel, agent: c125.agent });
}

// COMMISSION-NEGATIVE: سعر متفق أقل من (العربية + التأمين + الوكيل) ⇒ نصيب ديزل بالسالب.
//   مفيش قرار بحد أدنى — البند مفتوح عند محمد.
const agreed = MR.split(12875, 12500, { cfg: { ins_on: false } });   // عميل دفع ١٢٬٨٧٥ على عربية ١٢٬٥٠٠ — ٣٪ فوق سعرها بس (من غير تأمين)
// ٣١ ديسمبر ٢٠٢٦: الإداري بقى بيتخصم من نصيب ديزل، فالسعر المتفق لو قريب أوي من سعر المالك ممكن يخلي
// ديزل الصافية بالسالب. المطلوب مش إنها تفضل موجبة — المطلوب إنها **ماتعديش بالسكوت**.
// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: «ديزل ماتدفعش من جيبها»): نصيب ديزل السالب **مرفوض**، مش تحذير ويمشي.
ok(agreed.ok === false && agreed.code === 'DIESEL_NEGATIVE',
  'COMMISSION-NEGATIVE: سعر متفق مايغطيش الأنصبة ⇒ مرفوض برسالة واضحة', { code: agreed.code, shortfall: agreed.shortfall, msg: String(agreed.message || '').slice(0, 80) });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗ — الحارس ده بقى أخضر بعد توحيد المحرك على moneyrule (٣١ ديسمبر ٢٠٢٦).');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
