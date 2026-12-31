'use strict';
// ============================================================================
// test/MONEY-SINGLE-ENGINE.test.js (٣١ ديسمبر ٢٠٢٦ — أمر محمد: «شوفه بيتكرر فين وحله من جزره»)
//   الحارس: أي مسار بيحسب نصيب لازم يطلع **نفس** أرقام moneyrule — مفيش محرك تاني.
//   بيقيس كل نقطة دخول معروفة على نفس النقلة:
//     moneyrule.build · moneyrule.split · tripsplit.calc · pricelayer.splitPrice
//   والمرجعية الرقمية: نقلة ١٠٠٬٠٠٠ ⇒ تأمين ١٣٬٠٠٠ · ديزل ٨٬٠٠٠ · وكيل ٢٬٠٠٠ · المالك ٧٧٬٠٠٠.
//   node test/MONEY-SINGLE-ENGINE.test.js
// ============================================================================
const H = require('./_evharness').boot('money-single-engine');
const D = require('../db');
const MR = require('../moneyrule');
const TS = require('../tripsplit');
const PL = require('../pricelayer');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
try { D.setSetting('insurance_premium', 'on'); } catch (e) { }

// ١) المرجعية الرقمية اللي محمد قالها
// ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): مالك ٨٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠
const REF = MR.split(103000, 80000, { settings: { insurance_premium: 'on' } });
ok(r2(REF.insurance_reserve) === 13000, '١) تأمين ١٣٬٠٠٠ — مرة واحدة', REF.insurance_reserve);
ok(r2(REF.owner_net) === 80000, '١) العربية بسعرها المتفق ٨٠٬٠٠٠', REF.owner_net);
ok(r2(REF.agent) === 2000, '١) وكيل ٢٬٠٠٠ (٢٪ من سعر العربية) — من نصيب ديزل', REF.agent);
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): الإداري ٣٬٠٠٠ جوّه الـ٨٬٠٠٠ ⇒ ديزل الصافية ٥٬٠٠٠.
ok(r2(REF.diesel_gross) === 8000 && r2(REF.admin) === 3000 && r2(REF.diesel) === 5000, '١) ديزل ٨٬٠٠٠ منهم إداري ٣٬٠٠٠ ⇒ صافي ٥٬٠٠٠', { gross: REF.diesel_gross, admin: REF.admin, net: REF.diesel });
ok(r2(r2(r2(r2(REF.owner_net + REF.insurance_reserve) + REF.agent) + REF.diesel) + REF.admin) === r2(REF.client_price), '١) والمجموع = سعر العميل بالقرش', '');

// ٢) كل نقطة دخول لازم تطابق المرجع على نفس المدخلات
const paths = [
  ['moneyrule.split', () => { const s = MR.split(103000, 80000, { settings: { insurance_premium: 'on' } }); return { ins: s.insurance_reserve, diesel: s.diesel, agent: s.agent, owner: s.owner_net, client: s.client_price }; }],
  ['tripsplit.calc', () => { const c = TS.calc(103000, { __truck: 80000 }, 0); return { ins: c.insurance_reserved, diesel: c.diesel_net, agent: c.agent_commission, owner: c.truck_take, client: c.base - c.admin_fee }; }],
  ['pricelayer.splitPrice', () => { const p = PL.splitPrice(103000, 'single', 80000, 0); return { ins: p.insurance_reserved, diesel: p.dizel_take, agent: p.agent, owner: p.cost_budget, client: p.price }; }],
];
for (const [name, run] of paths) {
  let got = null;
  try { got = run(); } catch (e) { ok(false, '٢) ' + name + ' — بيرمي', e && e.message); continue; }
  ok(r2(got.ins) === 13000, '٢) ' + name + ': تأمين ١٣٬٠٠٠', got.ins);
  ok(r2(got.diesel) === 5000, '٢) ' + name + ': ديزل صافي ٥٬٠٠٠', got.diesel);
  ok(r2(got.agent) === 2000, '٢) ' + name + ': وكيل ٢٬٠٠٠', got.agent);
  ok(r2(got.owner) === 80000, '٢) ' + name + ': عربية ٨٠٬٠٠٠', got.owner);
}

// ٣) جرد: مين فيهم بيعتمد على moneyrule فعلاً (الحارس البنيوي)
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const usesMR = (f) => { try { return /require\('\.\/moneyrule'\)/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return false; } };
ok(usesMR('tripsplit.js'), '٣) tripsplit بيعتمد على moneyrule', '');
ok(usesMR('pricelayer.js'), '٣) pricelayer بيعتمد على moneyrule', '');
ok(usesMR('clientprice.js'), '٣) clientprice بيعتمد على moneyrule', '');

console.log('\n— ' + (checks - fails) + '/' + checks + ' فحص · فشل ' + fails);
process.exit(fails ? 1 : 0);
