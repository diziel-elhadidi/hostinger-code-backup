// UJ-SETTLE-SINGLE-SOURCE — مصدر واحد للقسمة: settle بياخد الأرقام من pricelayer.splitPrice نفسها.
//   التوقعات **مكتوبة من النموذج الموثّق** (سجل التغيير والقرارات صف ٤٤ + قرار ٣١ ديسمبر: التأمين على المالك):
//     عربية = سعر المورد − تأمين محجوز (١٣٪ × سعر المورد) · وكيل = ٢٪ × سعر المورد ·
//     ديزل = (P + الإداري) − سعر المورد − الوكيل · الإداري = ٣٪ × P فوق السعر · العميل = P + الإداري + ضريبة.
//   المرجع ٦١٥٠٠/٤٩٥٠٠ ⇒ عربية ٤٣٠٦٥ · وكيل ٩٩٠ · تأمين ٦٤٣٥ · ديزل ١٢٨٥٥ · إداري ١٨٤٥ · قبل الضريبة ٦٣٣٤٥ · إجمالي ٧٢٢١٣٫٣٠.
const H = require('./_evharness').boot('ujv-settle-single-source');
const D = H.D, S = require('../settle'), assert = require('assert');
const r2 = (x) => Math.round(x * 100) / 100;

const P = 61500, SUP = 49500;
const ADMIN_PCT = 0.03, INS_PCT = 0.13, AGENT_PCT = 0.02;
const ADMIN = r2(P * ADMIN_PCT);
const INS = r2(SUP * INS_PCT);
const AGENT = r2(SUP * AGENT_PCT);
const TRUCK = SUP;                       // ميزانية المالك = سعر المورد (التأمين محجوز جوه)
const DIESEL = r2(P + ADMIN - SUP - AGENT);
const SUBTOTAL = r2(P + ADMIN);
const VAT_RATE = +((D.getSettings() || {}).vat_rate) || 0.14;
const VAT = r2(SUBTOTAL * VAT_RATE);
const MIN_DIESEL = r2(P * 0.08);

H.ins('parties', { code: 'CL-S1', name: 'عميل التسوية', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100077' });
H.ins('offers', { code: 'OF-S1', client: 'CL-S1', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: P, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-S1', offer: 'OF-S1', client: 'CL-S1', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: P, qty: 1, s_rate: SUP, calc: 'مقطوع', c_vat: 'نعم' });
if (D.bump) D.bump();

// ١) المرجع — نفس أرقام pricelayer.splitPrice بالحرف (مصدر واحد)
const a = S.settle('OP-S1', { by: 'tester' });
const PL = require('../pricelayer');
const sp = PL.splitPrice(P, 'single', SUP, 0, null, { operation: 'OP-S1' });
assert.strictEqual(r2(a.price), P, 'السعر ٦١٥٠٠');
assert.strictEqual(r2(a.truck), TRUCK, 'ميزانية العربية = سعر المورد ٤٩٥٠٠ — الفعلي ' + a.truck);
assert.strictEqual(r2(a.truck - a.insurance_reserved), 43065, 'صافي المالك بعد التأمين ٤٣٠٦٥ — الفعلي ' + (a.truck - a.insurance_reserved));
assert.strictEqual(r2(a.agent), AGENT, 'الوكيل = ٢٪ × سعر المورد = ٩٩٠ — الفعلي ' + a.agent);
assert.strictEqual(r2(a.insurance_reserved), INS, 'التأمين المحجوز = ١٣٪ × سعر المورد = ٦٤٣٥ — الفعلي ' + a.insurance_reserved);
assert.strictEqual(r2(a.admin), ADMIN, 'الإداري = ٣٪ × P = ١٨٤٥ — الفعلي ' + a.admin);
assert.strictEqual(r2(a.diesel), DIESEL, 'ديزل = (P + الإداري) − سعر المورد − الوكيل = ١٢٨٥٥ — الفعلي ' + a.diesel);
assert.strictEqual(r2(a.subtotal), SUBTOTAL, 'قبل الضريبة = P + الإداري = ٦٣٣٤٥ (التأمين مش على العميل) — الفعلي ' + a.subtotal);
assert.strictEqual(r2(a.vat), VAT, 'الضريبة = ١٤٪ × ٦٣٣٤٥ = ' + VAT + ' — الفعلي ' + a.vat);
assert.strictEqual(r2(a.total), r2(SUBTOTAL + VAT), 'الإجمالي ٧٢٢١٣٫٣٠ — الفعلي ' + a.total);
assert.strictEqual(a.check, true, 'القفل: عربية + وكيل + ديزل = P + الإداري (التأمين محجوز جوه العربية) والفاتورة = قبل الضريبة + ضريبة');
// المصدر واحد فعلًا: نفس أرقام splitPrice بالحرف
assert.strictEqual(r2(a.truck), r2(sp.cost_budget), 'العربية نفس رقم splitPrice');
assert.strictEqual(r2(a.agent), r2(sp.agent), 'الوكيل نفس رقم splitPrice');
assert.strictEqual(r2(a.diesel), r2(sp.dizel_take), 'ديزل نفس رقم splitPrice');
assert.strictEqual(r2(a.insurance_reserved), r2(sp.insurance_reserved), 'التأمين نفس رقم splitPrice');
assert.deepStrictEqual(a.warnings, [], 'المرجع: مفيش تحذير (' + r2(DIESEL + ADMIN) + ' > الحد ' + MIN_DIESEL + ')');

// ٢) الوعاء «عمولة»: الضريبة على نصيب ديزل
const b = S.settle('OP-S1', { vatBaseMode: 'commission', by: 'tester' });
assert.strictEqual(r2(b.vat_base), DIESEL, 'وعاء «عمولة» = نصيب ديزل ' + DIESEL + ' — الفعلي ' + b.vat_base);
assert.strictEqual(r2(b.vat), r2(DIESEL * VAT_RATE), 'الضريبة = ١٤٪ × ديزل — الفعلي ' + b.vat);
assert.strictEqual(r2(b.total), r2(SUBTOTAL + r2(DIESEL * VAT_RATE)), 'الإجمالي — الفعلي ' + b.total);
assert.strictEqual(r2(b.subtotal), SUBTOTAL, 'قبل الضريبة نفسه في الحالتين');

// ٣) البوليصة الورقية: بند مستقل ٢٥٠ لما العميل يطلبها بس
const c0 = S.settle('OP-S1', { by: 'tester' });
assert.strictEqual(r2(c0.paper_bol_fee), 0, 'مش طالبها ⇒ ٠');
require('../bolfee').setOverride('OP-S1', 250, 'العميل طلب البوليصة الورقية', { username: 'tester' }); if (D.bump) D.bump();
const c1 = S.settle('OP-S1', { by: 'tester' });
assert.strictEqual(r2(c1.paper_bol_fee), 250, 'طالبها ⇒ ٢٥٠ — الفعلي ' + c1.paper_bol_fee);
assert.strictEqual(r2(c1.subtotal), r2(SUBTOTAL + 250), 'قبل الضريبة ٦٣٣٤٥ + ٢٥٠ — الفعلي ' + c1.subtotal);

// ٤) تحذير الحد الأدنى: سعر مورد عالي ⇒ (ديزل + الإداري) < ٨٪ × P
require('../bolfee').clearOverride('OP-S1', { username: 'tester' });
const SUP_HI = 60000;
D.db.prepare("UPDATE operations SET s_rate=" + SUP_HI + " WHERE code='OP-S1'").run(); if (D.bump) D.bump();
const d = S.settle('OP-S1', { by: 'owner_test' });
const DIESEL_HI = r2(P + ADMIN - SUP_HI - r2(SUP_HI * AGENT_PCT));
assert.strictEqual(r2(d.diesel), DIESEL_HI, 'ديزل على مورد ٦٠٠٠٠ = ' + DIESEL_HI + ' — الفعلي ' + d.diesel);
assert.ok(r2(DIESEL_HI + ADMIN) < MIN_DIESEL, 'النصيب (' + r2(DIESEL_HI + ADMIN) + ') أقل من الحد ' + MIN_DIESEL);
assert.strictEqual(d.warnings.length, 1, 'تحذير واحد — الفعلي ' + d.warnings.length);
assert.strictEqual(d.warnings[0].code, 'DIESEL_BELOW_MIN', 'كود التحذير');
assert.strictEqual(d.check, true, 'الطلب بيكمل — مفيش منع');
console.log('UJ-SETTLE-SINGLE-SOURCE PASS ' + JSON.stringify({ ref: { truck: TRUCK, agent: AGENT, ins: INS, admin: ADMIN, diesel: DIESEL, subtotal: SUBTOTAL, vat: VAT, total: r2(SUBTOTAL + VAT) }, same_as_pricelayer: true, min_diesel: { supplier: SUP_HI, diesel: DIESEL_HI } }));
H.done(null, { pass: 21 });
