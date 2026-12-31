// UJ-SPLIT-80-2-18 — قسمة السعر على النموذج الموثّق (سجل التغيير والقرارات صف ٤٤، ٣١ ديسمبر ٢٠٢٦).
// التوقعات هنا مش مأخوذة من مخرجات الكود — مكتوبة من المعادلات الموثّقة في pricelayer.js:560-660:
//   الفرع (أ) سعر مورد مسجّل: عربية = سعر المورد · إداري = admin_pct × P فوق السعر ·
//     تأمين محجوز = insurance_pct × سعر المورد (أو القسط المكتوب لو أكبر) · وكيل = agent_pct × سعر المورد ·
//     ديزل = (P + الإداري) − عربية − تأمين − وكيل.
//   الفرع (ب) من غير سعر مورد: عربية = (P − commission_pct×P) − تأمين · تأمين = insurance_pct × P ·
//     وكيل = agent_pct × P · ديزل = (P + الإداري) − (P − commission_pct×P) − وكيل.
//   الهوية الحاكمة في الفرعين: عربية + تأمين + وكيل + ديزل = P + الإداري.
// قرار محمد ٣١ ديسمبر ٢٠٢٦: عمولة الوكيل ٢٪ من سعر المورد (مش قيمة الشحنة).
const H = require('./_evharness').boot('ujsplit-model');
const D = H.D, PL = require('../pricelayer');
const assert = require('assert');
const PRICE = 61500, SUPPLIER = 49500;
const r2 = (x) => Math.round(x * 100) / 100;
const ADMIN_PCT = 0.03, INS_PCT = 0.13, AGENT_PCT = 0.02, COMM_PCT = 0.07;
const ADMIN = r2(PRICE * ADMIN_PCT);

// ===== الفرع (أ): سعر مورد مسجّل =====
const a = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-A' });
assert.strictEqual(r2(a.cost_budget), SUPPLIER, 'الفرع (أ): ميزانية العربية = سعر المورد ٤٩٥٠٠ بالظبط — الفعلي ' + a.cost_budget);
assert.strictEqual(r2(a.admin), ADMIN, 'الإداري = ٣٪ × ٦١٥٠٠ = ١٨٤٥ فوق السعر — الفعلي ' + a.admin);
assert.strictEqual(r2(a.insurance_reserved), r2(SUPPLIER * INS_PCT), 'التأمين المحجوز = ١٣٪ × سعر المورد ٤٩٥٠٠ = ٦٤٣٥ — الفعلي ' + a.insurance_reserved);
assert.strictEqual(r2(a.agent), r2(SUPPLIER * AGENT_PCT), 'الوكيل = ٢٪ × سعر المورد ٤٩٥٠٠ = ٩٩٠ (قرار ٣١ ديسمبر) — الفعلي ' + a.agent);
const aDizel = r2(PRICE + ADMIN - SUPPLIER - r2(SUPPLIER * AGENT_PCT));
assert.strictEqual(r2(a.dizel_take), aDizel, 'ديزل = (٦١٥٠٠ + ١٨٤٥) − ٤٩٥٠٠ − ٩٩٠ = ' + aDizel + ' (التأمين مش على ديزل) — الفعلي ' + a.dizel_take);
assert.strictEqual(r2(a.cost_budget - a.insurance_reserved + a.insurance_reserved + a.agent + a.dizel_take), r2(PRICE + ADMIN), 'الهوية: (عربية − تأمين) + تأمين + وكيل + ديزل = ٦٣٣٤٥ = السعر + الإداري');
assert.strictEqual(r2(a.cost_budget - a.insurance_reserved), 43065, 'صافي المالك بعد التأمين = ٤٣٠٦٥ — الفعلي ' + (a.cost_budget - a.insurance_reserved));

// ===== الفرع (أ) والقسط المكتوب يكسب على النسبة =====
const PREM = 1500;
const ai = PL.splitPrice(PRICE, 'single', SUPPLIER, PREM, null, { operation: 'OP-AI', insuranceToInsurer: true });
assert.strictEqual(r2(ai.insurance_reserved), PREM, 'القسط المكتوب ١٥٠٠ يكسب على ١٣٪ — الفعلي ' + ai.insurance_reserved);
assert.strictEqual(r2(ai.dizel_take), r2(PRICE + ADMIN - SUPPLIER - r2(SUPPLIER * AGENT_PCT)), 'ديزل مش بيتأثر بالقسط = ١٢٨٥٥ — الفعلي ' + ai.dizel_take);
assert.strictEqual(r2(ai.cost_budget), SUPPLIER, 'ميزانية العربية ثابتة ٤٩٥٠٠ حتى مع قسط — الفعلي ' + ai.cost_budget);
assert.strictEqual(r2(ai.cost_budget + ai.agent + ai.dizel_take), r2(PRICE + ADMIN), 'الهوية ماشية مع القسط المكتوب: عربية + وكيل + ديزل = السعر + الإداري');

// ===== الفرع (ب): من غير سعر مورد =====
const b = PL.splitPrice(PRICE, 'single', null, 0, null, { operation: 'OP-B' });
const bOwnerBase = r2(PRICE - PRICE * COMM_PCT);
const bIns = r2(PRICE * INS_PCT);
const bAgent = r2(PRICE * AGENT_PCT);
assert.strictEqual(r2(b.cost_budget), r2(bOwnerBase - bIns), 'الفرع (ب): العربية = (٦١٥٠٠ − ٧٪) − تأمين ٧٩٩٥ = ٤٩٢٠٠ — الفعلي ' + b.cost_budget);
assert.strictEqual(r2(b.insurance_reserved), bIns, 'تأمين الفرع (ب) = ١٣٪ × سعر العميل = ٧٩٩٥ — الفعلي ' + b.insurance_reserved);
assert.strictEqual(r2(b.agent), bAgent, 'وكيل الفرع (ب) = ٢٪ × سعر العميل = ١٢٣٠ (مفيش سعر مورد) — الفعلي ' + b.agent);
assert.strictEqual(r2(b.dizel_take), r2(PRICE + ADMIN - bOwnerBase - bAgent), 'ديزل = ٦٣٣٤٥ − ٥٧١٩٥ − ١٢٣٠ = ٤٩٢٠ — الفعلي ' + b.dizel_take);
assert.strictEqual(r2(b.cost_budget + b.insurance_reserved + b.agent + b.dizel_take), r2(PRICE + ADMIN), 'الهوية ماشية في الفرع (ب) كمان = ٦٣٣٤٥');

// ===== الإعدادات بتحرك النسب فعلاً =====
D.setSetting('admin_fee_pct', 0.04); D.bump();
const a2 = PL.splitPrice(PRICE, 'single', SUPPLIER, 0, null, { operation: 'OP-A2' });
assert.strictEqual(r2(a2.admin), r2(PRICE * 0.04), 'تغيير admin_fee_pct لـ٤٪ بيمشي على الفرع (أ) = ٢٤٦٠ — الفعلي ' + a2.admin);
D.setSetting('admin_fee_pct', 0.03); D.bump();
console.log('UJ-SPLIT-80-2-18 PASS ' + JSON.stringify({ a: { owner: r2(a.cost_budget), ins: r2(a.insurance_reserved), agent: r2(a.agent), dizel: r2(a.dizel_take), admin: r2(a.admin) }, b: { owner: r2(b.cost_budget), ins: r2(b.insurance_reserved), agent: r2(b.agent), dizel: r2(b.dizel_take) } }));
H.done(null, { pass: 14 });
