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

// ست حالات: سعر عربية لوحده · مع قسط مكتوب · الأرقام المرجعية · وسعر متفق قريب من سعر العربية
const CASES = [
  { name: 'عربية ١٠٬٠٠٠ بدون قسط', truck: 10000, ins: 0 },
  { name: 'عربية ١٢٬٥٠٠ + قسط مكتوب ١٬٢٧٥', truck: 12500, ins: 1275 },
  { name: 'عربية ١٢٬٥٠٠ بدون قسط', truck: 12500, ins: 0 },
  { name: 'عربية ٤٨٬٠٠٠ بدون قسط', truck: 48000, ins: 0 },
  { name: 'رقم محمد المرجعي ١٦٬٤٠٠', truck: 16400, ins: 0 },
];

const rows = [];
for (const c of CASES) {
  // نفس المدخلات للمسارين: سعر العربية P (+ قسط مكتوب لو موجود) — وكل مسار يطلّع سعر العميل بنفسه.
  const t = TS.calc(c.truck, { insurance: c.ins });
  const s = MR.build(c.truck, c.ins > 0 ? { cfg: { ins_mode: 'fixed', ins_fixed: c.ins } } : {});
  rows.push({
    case: c.name,
    trip: { client: r2(t.client_account), truck: r2(t.truck_take), agent: r2(t.agent_commission), diesel: r2(t.diesel_net), ins: r2(t.insurance) },
    rule: { client: r2(s.client_price), truck: r2(s.truck), agent: r2(s.agent), diesel: r2(s.diesel), ins: r2(s.insurance_reserve) },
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
  ok(same, 'MONEY-ONE-MODEL: ' + r.case + ' — المسارين متفقين على (عميل · عربية · وكيل · ديزل · تأمين)', { trip: r.trip, rule: r.rule });
}

// COMMISSION-NEGATIVE: سعر متفق أقل من (العربية + التأمين + الوكيل) ⇒ نصيب ديزل بالسالب.
//   مفيش قرار بحد أدنى — البند مفتوح عند محمد.
const agreed = MR.split(12875, 12500);   // عميل دفع ١٢٬٨٧٥ على عربية ١٢٬٥٠٠ — ٣٪ فوق سعرها بس
ok(r2(agreed.diesel) >= 0, 'COMMISSION-NEGATIVE: نصيب ديزل مش بالسالب لما السعر المتفق قريب من سعر العربية', { diesel: agreed.diesel, client: agreed.client_price, truck: agreed.truck });

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗ — الحارس ده أحمر بقصد لحد توحيد المحرك (بند ما بعد الإطلاق).');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
