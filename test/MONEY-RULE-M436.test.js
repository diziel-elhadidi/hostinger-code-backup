'use strict';
// ============================================================================
// MONEY-RULE-M436 — قفل قرار محمد ١ يناير ٢٠٢٧ (M-436 عبر main) بأرقامه بالحرف:
//   سعر عربية ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ ⇒ العميل يدفع ١٠٣٬٠٠٠ · وكيل ١٬٦٠٠ · ديزل ٨٬٤٠٠.
//   القاعدة: الوكيل = ٢٪ × سعر المالك · التأمين ١٣٪ × B · ديزل ٨٪ × B + فرق الوكيل ·
//   المالك = T − ديزل − تأمين − وكيل · الإداري ٣٪ × B سطر تفصيل جوّه الـ٨٪ (مش فوق T).
//   node test/MONEY-RULE-M436.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-m436-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const MR = require(path.join(ROOT, 'moneyrule'));
const cfg = { owner: 0.80, admin: 0.03, diesel: 0.08, agent: 0.02, ins_reserve: 0.13, ins_mode: 'percent', vat: 0.14 };
const S = {};

// ---- ١) أرقام محمد بالحرف من سعر المالك ----
const b = MR.build(100000, { cfg, settings: S, hasAgent: true });
ok(b.ok && r2(b.client_price) === 103000, '١) العميل يدفع ١٠٣٬٠٠٠ (B ١٠٠٬٠٠٠ + إداري ٣٬٠٠٠)', b.client_price);
ok(r2(b.owner) === 80000, '١) المالك ٨٠٬٠٠٠', b.owner);
ok(r2(b.insurance_reserve) === 13000, '١) التأمين ١٣٬٠٠٠ (١٣٪ × B)', b.insurance_reserve);
ok(r2(b.agent) === 1600, '١) الوكيل ١٬٦٠٠ (٢٪ × سعر المالك)', b.agent);
ok(r2(b.diesel) === 8400, '١) ديزل ٨٬٤٠٠ (٨٪ × B + فرق الوكيل)', b.diesel);
ok(r2(b.admin) === 3000 && r2(b.commission_net) === 5400, '١) الإداري ٣٬٠٠٠ سطر تفصيل جوّه الـ٨٪ · صافي ديزل ٥٬٤٠٠', { a: b.admin, n: b.commission_net });
ok(r2(r2(r2(b.owner + b.insurance_reserve) + b.diesel) + b.agent) === 103000, '١) المجموع بيقفل على ١٠٣٬٠٠٠ بالقرش');
ok(r2(b.pre_vat) === 103000, '١) «قبل الضريبة» = ١٠٣٬٠٠٠ — مفيش أي حاجة فوقها', b.pre_vat);

// ---- ٢) نفس الأرقام من مسار التقسيم (سعر متفق عليه) ----
const s = MR.split(103000, 100000, { cfg, settings: S, hasAgent: true, adminBase: 100000 });
ok(s.ok && r2(s.owner) === 80000 && r2(s.insurance_reserve) === 13000 && r2(s.agent) === 1600 && r2(s.diesel) === 8400,
  '٢) split بيدي نفس الأرقام (مالك ٨٠٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ١٬٦٠٠ · ديزل ٨٬٤٠٠)', { o: s.owner, i: s.insurance_reserve, a: s.agent, d: s.diesel });
ok(r2(s.pre_vat) === 103000, '٢) وقبل الضريبة ١٠٣٬٠٠٠ زي build', s.pre_vat);

// ---- ٣) المسارين متطابقين ----
ok(r2(b.client_price) === r2(s.client_price) && r2(b.owner) === r2(s.owner) && r2(b.insurance_reserve) === r2(s.insurance_reserve)
  && r2(b.agent) === r2(s.agent) && r2(b.diesel) === r2(s.diesel) && r2(b.admin) === r2(s.admin) && r2(b.commission_net) === r2(s.commission_net),
  '٣) build وsplit متطابقين بالقرش على نفس النقلة');

// ---- ٤) الفصال: ديزل بتفضل بنسبتها والمالك بياخد الفرق ----
const d = MR.split(98000, 100000, { cfg, settings: S, hasAgent: true, adminBase: 100000 });
ok(d.ok === true, '٤) نقلة مفصولة لـ٩٨٬٠٠٠ بتعدّي', d.code || d.ok);
ok(r2(d.diesel) === 8000, '٤) ديزل نزلت بنسبتها من الخصم: ٨٬٤٠٠ − ٨٪ × ٥٬٠٠٠ = ٨٬٠٠٠', d.diesel);
ok(r2(d.insurance_reserve) === 13000 && r2(d.agent) === 1600, '٤) التأمين والوكيل زي ما هما', { i: d.insurance_reserve, a: d.agent });
ok(r2(d.owner) === 75400, '٤) المالك نزل من ٨٠٬٠٠٠ لـ٧٥٬٤٠٠ — هو اللي اتحمّل باقي الخصم (٤٬٦٠٠)', d.owner);
ok(r2(r2(r2(d.owner + d.insurance_reserve) + d.diesel) + d.agent) === 98000, '٤) المجموع لسه بيقفل على المدفوع ٩٨٬٠٠٠');

// ---- ٥) تحت التكلفة: نصيب المالك سالب ⇒ رفض مكتوب ----
const neg = MR.split(15000, 100000, { cfg, settings: S, hasAgent: true, adminBase: 100000 });
ok(neg.ok === false && neg.code === 'OWNER_NEGATIVE', '٥) الرفض الوحيد OWNER_NEGATIVE لما نصيب المالك يطلع سالب', neg.code);
ok(!!(neg.message && neg.message.indexOf('تحت التكلفة') >= 0), '٥) والرسالة بتقول إنه اتفاق تحت التكلفة', neg.message);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
