// UJ-SETTLE-SINGLE-SOURCE — نموذج ٣١ ديسمبر ٢٠٢٦ (قرار محمد المنشور 1476f38209): المالك بياخد سعر العربية − ٢٠٪
//   (٧٪ عمولة ديزل + ١٣٪ تأمين محجوز على المالك)، والوكيل ٢٪ من سعر المورد، والإداري ٣٪ فوق سعر العميل.
//   DEF-048: دالة واحدة `settle` تحسب التوزيع كله — مفيش معادلة تانية جواها، القسمة من pricelayer.splitPrice.
//   المرجع ٦١٥٠٠/٤٩٥٠٠: عربية (مالك) ٣٩٬٦٠٠ · تأمين ٦٬٤٣٥ · وكيل ٩٩٠ · إداري ١٬٨٤٥ · ديزل ١٦٬٣٢٠
//   · قبل الضريبة ٦٣٬٣٤٥ · ضريبة ١٤٪ = ٨٬٨٦٨٫٣٠ · إجمالي ٧٢٬٢١٣٫٣٠.
const H = require('./_evharness').boot('ujv-settle-single-source');
const D = H.D, S = require('../settle'), PL = require('../pricelayer'), assert = require('assert');
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const ok = H.ok;
const P = 61500, SUP = 49500;

H.ins('parties', { code: 'CL-S1', name: 'عميل التسوية', type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', approval: 'معتمد', phone: '+20100077' });
H.ins('offers', { code: 'OF-S1', client: 'CL-S1', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, price: P, trucks_needed: 1, pay_terms: 'كاش', currency: 'EGP' });
H.ins('operations', { code: 'OP-S1', offer: 'OF-S1', client: 'CL-S1', supplier: 'SP-1', status: 'تم التسليم', approval: 'معتمد', c_rate: P, qty: 1, s_rate: SUP, calc: 'مقطوع', c_vat: 'نعم' });
if (D.bump) D.bump();

// ١) المرجع على نموذج ٣١ ديسمبر
const a = S.settle('OP-S1', { by: 'tester' });
ok(r2(a.price) === P, 'السعر ٦١٥٠٠ — الفعلي ' + a.price);
ok(r2(a.truck) === 39600, 'العربية/المالك ٣٩٬٦٠٠ (٨٠٪ من ٤٩٬٥٠٠) — الفعلي ' + a.truck);
ok(r2(a.insurance_reserved) === 6435, 'التأمين المحجوز ٦٬٤٣٥ (١٣٪ من سعر المورد) — الفعلي ' + a.insurance_reserved);
ok(r2(a.agent) === 990, 'الوكيل ٩٩٠ (٢٪ من سعر المورد) — الفعلي ' + a.agent);
ok(r2(a.admin) === 1845, 'الإداري ١٬٨٤٥ (٣٪ فوق سعر العميل) — الفعلي ' + a.admin);
ok(r2(a.diesel) === 16320, 'ديزل ١٦٬٣٢٠ — الفعلي ' + a.diesel);
ok(r2(a.subtotal) === 63345, 'قبل الضريبة ٦٣٬٣٤٥ — الفعلي ' + a.subtotal);
ok(r2(a.vat) === 8868.30, 'الضريبة ٨٬٨٦٨٫٣٠ — الفعلي ' + a.vat);
ok(r2(a.total) === 72213.30, 'الإجمالي ٧٢٬٢١٣٫٣٠ — الفعلي ' + a.total);
ok(a.warnings.length === 0, 'المرجع: مفيش تحذير — الفعلي ' + JSON.stringify(a.warnings.map((w) => w.code)));

// ٢) مصدر واحد: كل رقم في settle = نفس الرقم من pricelayer.splitPrice (ده قلب DEF-048)
const sp = PL.splitPrice(P, 'single', SUP, 0);
ok(r2(a.truck) === r2(sp.cost_budget), 'العربية = cost_budget من المحرك — الفعلي ' + a.truck + ' / ' + sp.cost_budget);
ok(r2(a.insurance_reserved) === r2(sp.insurance_reserved), 'التأمين = insurance_reserved — الفعلي ' + a.insurance_reserved + ' / ' + sp.insurance_reserved);
ok(r2(a.agent) === r2(sp.agent), 'الوكيل = agent — الفعلي ' + a.agent + ' / ' + sp.agent);
ok(r2(a.admin) === r2(sp.admin), 'الإداري = admin — الفعلي ' + a.admin + ' / ' + sp.admin);
ok(r2(a.diesel) === r2(sp.dizel_take), 'ديزل = dizel_take — الفعلي ' + a.diesel + ' / ' + sp.dizel_take);
ok(r2(a.subtotal) === r2(sp.invoice), 'قبل الضريبة = invoice — الفعلي ' + a.subtotal + ' / ' + sp.invoice);

// ٣) القفل: أنصبة المالك (صافي + تأمين) + الوكيل + ديزل = سعر العميل + الإداري
ok(r2(r2(a.truck) + r2(a.insurance_reserved) + r2(a.agent) + r2(a.diesel)) === r2(P + a.admin), 'مجموع الأنصبة = ' + r2(P + a.admin) + ' — الفعلي ' + r2(r2(a.truck) + r2(a.insurance_reserved) + r2(a.agent) + r2(a.diesel)));
ok(a.check === true, 'قفل الدالة check = true — الفعلي ' + a.check);
ok(r2(a.subtotal + a.vat) === r2(a.total), 'قبل الضريبة + الضريبة = الإجمالي');

// ٤) وضع الوعاء «عمولة»: الضريبة على نصيب ديزل
const b = S.settle('OP-S1', { vatBaseMode: 'commission', by: 'tester' });
ok(r2(b.vat_base) === 16320, 'وعاء «عمولة» = نصيب ديزل ١٦٬٣٢٠ — الفعلي ' + b.vat_base);
ok(r2(b.vat) === 2284.80, 'الضريبة ٢٬٢٨٤٫٨٠ — الفعلي ' + b.vat);
ok(r2(b.total) === 65629.80, 'الإجمالي ٦٥٬٦٢٩٫٨٠ — الفعلي ' + b.total);
ok(r2(b.subtotal) === 63345, 'قبل الضريبة نفسه في الحالتين — الفعلي ' + b.subtotal);

// ٥) البوليصة الورقية: بند مستقل ٢٥٠ لما العميل يطلبها بس
require('../bolfee').setOverride('OP-S1', 250, 'العميل طلب البوليصة الورقية', { username: 'tester' }); if (D.bump) D.bump();
const c1 = S.settle('OP-S1', { by: 'tester' });
ok(r2(c1.paper_bol_fee) === 250, 'البوليصة ٢٥٠ — الفعلي ' + c1.paper_bol_fee);
ok(r2(c1.subtotal) === 63595, 'قبل الضريبة ٦٣٬٥٩٥ — الفعلي ' + c1.subtotal);
ok(r2(c1.total) === 72498.30, 'الإجمالي ٧٢٬٤٩٨٫٣٠ — الفعلي ' + c1.total);
require('../bolfee').clearOverride('OP-S1', { username: 'tester' });

// ٦) تحذير الحد الأدنى: نصيب ديزل (الباقي + الإداري) < ٨٪ × سعر العميل — تحذير مش منع
D.db.prepare("UPDATE operations SET s_rate=64000 WHERE code='OP-S1'").run(); if (D.bump) D.bump();
const d = S.settle('OP-S1', { by: 'tester' });
const w = (d.warnings || []).find((x) => x.code === 'DIESEL_BELOW_MIN');
ok(!!w, 'تحذير DIESEL_BELOW_MIN ظاهر — الفعلي ' + JSON.stringify((d.warnings || []).map((x) => x.code)));
ok(w && r2(w.dizel_take) === 4390, 'نصيب ديزل في التحذير ٤٬٣٩٠ — الفعلي ' + (w && w.dizel_take));
ok(w && r2(w.min_amount) === 4920, 'الحد الأدنى ٤٬٩٢٠ (٨٪ × ٦١٥٠٠) — الفعلي ' + (w && w.min_amount));
ok(r2(d.truck) === 51200 && r2(d.diesel) === 2545, 'التوزيع نفسه: مالك ٥١٬٢٠٠ · ديزل ٢٬٥٤٥ — الفعلي ' + d.truck + ' / ' + d.diesel);
ok(d.check === true, 'القفل سليم حتى مع التحذير — الفعلي ' + d.check);

console.log('UJ-SETTLE-SINGLE-SOURCE 31DEC ' + JSON.stringify({
  ref: { truck: r2(a.truck), ins: r2(a.insurance_reserved), agent: r2(a.agent), admin: r2(a.admin), diesel: r2(a.diesel), subtotal: r2(a.subtotal), vat: r2(a.vat), total: r2(a.total), check: a.check },
  same_as_pricelayer: r2(a.diesel) === r2(sp.dizel_take) && r2(a.truck) === r2(sp.cost_budget),
  min_diesel: { supplier: 64000, share: w && w.dizel_take, min: w && w.min_amount }
}));
H.done();
