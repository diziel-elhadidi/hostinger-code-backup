'use strict';
// ============================================================================
// MONEY-PAID-BASE-0101 — قفل قاعدة (أ): قرار محمد ١ يناير ٢٠٢٧ عبر main
//   «العميل يفاصل مع المالك أو الوكيل أو المسؤول منهم احنا ملناش علاقه احنا ناخد نسبتنا علي المدفوع»
//   ⇒ ديزل ٨٪ × المدفوع · الوكيل ٢٪ × المدفوع · التأمين ١٣٪ × المدفوع · المالك = الباقي.
//   الخصم بينزل على المالك، وديزل مستحيل تطلع سالبة (نسبة من موجب).
//   مفيش رفض DIESEL_NEGATIVE — الرفض الوحيد OWNER_NEGATIVE برسالة مكتوبة.
//   node test/MONEY-PAID-BASE-0101.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-paidbase-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const MR = require(path.join(ROOT, 'moneyrule'));
const cfg = { owner: 0.80, admin: 0.03, diesel: 0.08, agent: 0.02, ins_reserve: 0.13, ins_mode: 'percent', vat: 0.14 };
const S = {};
const sp = (T, P, extra) => MR.split(T, P, Object.assign({ cfg, settings: S, hasAgent: true }, extra || {}));
const bd = (P, extra) => MR.build(P, Object.assign({ cfg, settings: S, hasAgent: true }, extra || {}));

// ---- ١) الأساس: النسب على المدفوع، والمالك بياخد سعره كامل لما مفيش فصال ----
const b = bd(8000);
ok(b.ok && r2(b.client_price) === 10389.61, '١) gross-up: مالك ٨٬٠٠٠ ⇒ العميل يدفع ١٠٬٣٨٩٫٦١ (÷ ٠٫٧٧)', b.client_price);
ok(r2(b.insurance_reserve) === 1350.65, '١) التأمين ١٣٪ × المدفوع = ١٬٣٥٠٫٦٥', b.insurance_reserve);
ok(r2(b.diesel) === 831.17 && r2(b.commission_net) === 519.48, '١) ديزل: إجمالي ٨٣١٫١٧ · صافي ٥١٩٫٤٨ بعد الإداري ٣١١٫٦٩', { gross: b.diesel, net: b.commission_net, admin: b.admin });
ok(r2(b.agent) === 207.79, '١) الوكيل ٢٪ × المدفوع = ٢٠٧٫٧٩', b.agent);
ok(r2(b.owner) === 8000 && b.closes === true, '١) المالك ٨٬٠٠٠ والمجموع بيقفل على المدفوع', { o: b.owner, closes: b.closes });

// ---- ٢) المسارين: build وsplit بيدّوا نفس الأرقام ----
const s = sp(b.client_price, 8000);
ok(r2(s.owner) === r2(b.owner) && r2(s.insurance_reserve) === r2(b.insurance_reserve) && r2(s.commission_net) === r2(b.commission_net) && r2(s.agent) === r2(b.agent) && r2(s.admin) === r2(b.admin),
  '٢) build وsplit متطابقين بالقرش على نفس النقلة', { build: [b.owner, b.insurance_reserve, b.commission_net, b.agent, b.admin], split: [s.owner, s.insurance_reserve, s.commission_net, s.agent, s.admin] });

// ---- ٣) الفصال: ديزل بتاخد نسبتها من المدفوع، والمالك هو اللي بينزل ----
const d = sp(9500, 8000);
ok(d.ok === true, '٣) نقلة مفصولة لـ٩٬٥٠٠ بتعدّي (مفيش رفض DIESEL_NEGATIVE)', d.code || d.ok);
ok(r2(d.diesel) === 760 && r2(d.commission_net) === 475, '٣) ديزل نسبتها من المدفوع: ٨٪ × ٩٬٥٠٠ = ٧٦٠ (صافي ٤٧٥)', { gross: d.diesel, net: d.commission_net });
ok(r2(d.insurance_reserve) === 1235 && r2(d.agent) === 190, '٣) تأمين ١٬٢٣٥ ووكيل ١٩٠ (نسب من المدفوع)', { ins: d.insurance_reserve, ag: d.agent });
ok(r2(d.owner) === 7315, '٣) المالك نزل من ٨٬٠٠٠ لـ٧٬٣١٥ — هو اللي اتحمّل الخصم', d.owner);
ok(r2(r2(r2(d.owner + d.insurance_reserve) + d.diesel) + d.agent) === r2(9500), '٣) المجموع لسه بيقفل على ٩٬٥٠٠');

// ---- ٤) ديزل مستحيل تطلع سالبة ----
const tiny = sp(1000, 8000);
ok(tiny.ok === true && tiny.commission_net > 0, '٤) نقلة صغيرة جدًا: ديزل لسه موجبة (نسبة من موجب)', { ok: tiny.ok, net: tiny.commission_net });

// ---- ٥) الرفض الوحيد: نصيب المالك سالب ----
// التأمين بنسبة مستحيل يخلي المالك سالب (مجموع النسب ٢٣٪) — الحالة الوحيدة اللي بتخليه سالب
// هي قسط تأمين **ثابت** أكبر من المدفوع نفسه. دي «أقل من التكلفة» بمعنى إن المدفوع مايغطيش التأمين.
const neg = sp(1000, 8000, { cfg: Object.assign({}, cfg, { ins_mode: 'fixed', ins_fixed: 1500 }) });
ok(neg.ok === false && neg.code === 'OWNER_NEGATIVE', '٥) الرفض بقى OWNER_NEGATIVE مش DIESEL_NEGATIVE', neg.code);
ok(!!(neg.message && neg.message.indexOf('تحت التكلفة') >= 0), '٥) والرسالة بتقول إن الاتفاق أقل من التكلفة', neg.message);

// ---- ٦) مفيش رفض DIESEL_NEGATIVE في الكود ----
const src = fs.readFileSync(path.join(ROOT, 'moneyrule.js'), 'utf8');
ok(!/code:\s*'DIESEL_NEGATIVE'/.test(src), '٦) رفض DIESEL_NEGATIVE اتشال من المحرك');
ok(/code:\s*'OWNER_NEGATIVE'/.test(src), '٦) والرفض الجديد OWNER_NEGATIVE موجود');

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
