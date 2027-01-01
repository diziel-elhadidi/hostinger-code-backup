'use strict';
// ============================================================================
// commission-negotiation-1228 — قرار محمد ٢٨ ديسمبر ٢٠٢٦ (عبر main):
//   [٢٨ ديسمبر ٢٠٢٦ — تحديث: قاعدة محمد بقت ٨٠/٢/١٨؛ الهامش الافتراضي ١٨٪ من سعر العميل مش ٧٪، والعربية بتاخد سعرها بالظبط.
//    الأرقام تحت اتحدّثت على القاعدة الجديدة.]
//   «٧٪ مخصوم من السعر اللي تم الاتفاق فيه مع العميل. ولو العميل بيتتفاوض مع المالك النسبة تزيد
//    تلقائيا بدون معرفة المالك.»
// القواعد اللي بيتحقق منها الملف:
//   ١) أساس العمولة = سعر العميل المتفق قبل الضريبة (مش سعر المورد).
//   ٢) العمولة بتتخصم من السعر المتفق، والسعر نفسه ما بيتغيّرش.
//   ٣) مفيش سعر متفق ⇒ gross-up: سعر العميل = (المورد + الإضافات + الإداري) ÷ (١ − النسبة).
//   ٤) التفاوض: مبلغ ديزل المطلق بيتجمّد وقت اتفاق السعر؛ لو السعر نزل، النسبة تزيد والمبلغ ما ينزلش،
//      والمالك بياخد سعر المورد بالظبط ومش بيشوف النسبة.
//
// ⚠️ ١ يناير ٢٠٢٧ — تحديث على `RULE-MONEY-MODEL-FINAL` (١ يناير ٢٠٢٧، ٣:٠٧ ص) وقرار main:
//   العمولة = **الباقي** على سعر النقل (سعر النقل − المورد − الوكيل − التأمين)، مش ١٨٪ × السعر.
//   مفيش نسبة بتحسبها ولا خطوة تفاوض — الإعدادات دي بقت ميتة. والباقي السالب ⇒ `commission_amt = null`
//   و`below_cost_loss` موجبة، عشان العمولة السالبة بتقلب وعاء الضريبة وحصة الشريك.
//   البند الوحيد اللي لسه أحمر هنا هو نصيب المالك (قرار ٣١ ديسمبر) — قديم على ba039f7 ومش من التحديث ده.
//
//   node test/commission-negotiation-1228.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (v) => Math.round((+v + Number.EPSILON) * 100) / 100;
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-neg-'));
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const CP = require(path.join(ROOT, 'clientprice'));
const TS = require(path.join(ROOT, 'tripsplit'));
const K = require(path.join(ROOT, 'compute'));

// ١) gross-up على مثال محمد بالحرف: مورد ٤٩٬٥٠٠ + إداري ٣٪ = ٥٠٬٩٨٥ ⇒ سعر العميل ٥٤٬٨٢٢٫٥٨ وعمولة ٣٬٨٣٧٫٥٨
const g = CP.buildPrice({ supplier_price: 49500 }, { operation: 'NEG-G', client: 'CL-G' });
ok(g.source === 'components', '١) مفيش سعر متفق ⇒ المسار components', g.source);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة ٨٠/٢/١٨): المقام = ١ − ١٨٪ هامش − ٢٪ وكيل = ٠٫٨٠ (الوكيل كان بيتخصم من العربية قبل التصحيح)
// ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL): النولون = سعر المورد ÷ ٠٫٨ = ٦١٬٨٧٥، والإداري ٣٪ سطر فوق السعر.
ok(r2(g.client_price) === 61875, '١) سعر العميل = ٤٩٬٥٠٠ ÷ ٠٫٨٠ = ٦١٬٨٧٥', g.client_price);
ok(r2(g.commission) === 3093.75, '١) العمولة = الباقي: ٦١٬٨٧٥ − ٤٩٬٥٠٠ − وكيل ١٬٢٣٧٫٥٠ − تأمين ٨٬٠٤٣٫٧٥ = ٣٬٠٩٣٫٧٥', g.commission);
ok(r2(g.admin) === 1856.25 && g.admin_included_in_price === false, '١) الإداري ٣٪ سطر فوق السعر (مش جوّه)', { a: g.admin, inc: g.admin_included_in_price });

// ٢) سعر متفق مسجّل: مقدّس، والعمولة بتتخصم منه
const a = CP.buildPrice({ supplier_price: 48000, agreed_price: 60000 }, { operation: 'NEG-A', client: 'CL-A' });
ok(a.source === 'agreed_offer', '٢) السعر المتفق مسجّل كـagreed_offer', a.source);
ok(r2(a.client_price) === 60000, '٢) سعر العميل = السعر المتفق ٦٠٬٠٠٠ بالحرف', a.client_price);
ok(r2(a.commission) === 3000, '٢) العمولة = الباقي ٣٬٠٠٠ (٦٠٬٠٠٠ − ٤٨٬٠٠٠ − ١٬٢٠٠ − ٧٬٨٠٠) — مخصومة من السعر مش مضافة عليه', a.commission);
ok(r2(a.owner_take) === 48000, '٢) المالك بياخد سعر المورد ٤٨٬٠٠٠ بالظبط', a.owner_take);

// ٣) قاعدة التفاوض: تجميد مبلغ ديزل وقت اتفاق السعر، والنسبة تزيد لو السعر نزل
const code = 'NEG-OP-1';
D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,agreed_price,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)')
  .run(code, 'جاري التنفيذ', '2026-12-28', 60000, 48000, 30, 'جنيه', 'جنيه', 'بالنقلة (مبلغ مقطوع)', 1, 60000, 0, 'لا', 'مقاول');
D.bump();
const fr = TS.freezeRates(code, { by: 'elhadidi' });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282514467): مفيش مبلغ عمولة متجمّد — «العمولة هتتغير مع تغيير السعر».
// اللي بيتجمّد هو النسب بس (admin/diesel/agent) زي ما كان.
ok(fr.ok && r2(fr.frozen.diesel_margin_pct) === 0.08 && fr.frozen.commission_target === undefined, '٣) اللي بيتجمّد هو النسب بس (هامش ٨٪ من الإعدادات) — مفيش مبلغ مطلق متجمّد', fr.frozen);
const c1 = K.computeAll().maps.ops.get(code);
ok(r2(c1.commission_amt) === 3000 && r2(c1.client_price) === 60000, '٣) قبل التفاوض: العمولة الباقي ٣٬٠٠٠ على سعر ٦٠٬٠٠٠', { c: c1.commission_amt, p: c1.client_price });
// العميل فاصل: السعر نزل لـ٥٥٬٠٠٠
D.db.prepare('UPDATE operations SET agreed_price=55000, c_rate=55000 WHERE code=?').run(code); D.bump();
const c2 = K.computeAll().maps.ops.get(code);
ok(r2(c2.client_price) === 55000, '٣) السعر الجديد للعميل ٥٥٬٠٠٠ زي ما اتفق', c2.client_price);
// ١ يناير ٢٠٢٧ (قرار main): الباقي السالب مش عمولة — null وخسارة موجبة في below_cost_loss.
ok(c2.commission_amt === null && r2(c2.below_cost_loss) === 1250, '٣) السعر نزل تحت التكلفة ⇒ العمولة null والخسارة ١٬٢٥٠', { c: c2.commission_amt, loss: c2.below_cost_loss });
ok(r2(c2.commission_pct_eff) === 0.08, '٣) النسبة (للعرض بس) ٨٪ من الإعدادات — مفيش خطوة تفاوض', c2.commission_pct_eff);
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 318119615 · 318126418 · 318142289 «ودي»): المالك بقى بياخد سعر العربية − ٢٠٪
//   (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through) — فالـ٤٨٬٠٠٠ بقت ٣٨٬٤٠٠. التوقع القديم اتغيّر بالقرار، الفحص نفسه فضل.
// ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL، ١ يناير ٢٠٢٧ ٣:٠٧ ص): **المالك = ٨٠٪ × النولون** — على ٥٥٬٠٠٠ ⇒ ٤٤٬٠٠٠.
//   الـ٣٨٬٤٠٠ القديم كان ٨٠٪ × ٤٨٬٠٠٠، والـ٤٨٬٠٠٠ نفسه ٨٠٪ من ٦٠٬٠٠٠ — نسبة على نسبة.
ok(r2(c2.truck_take) === 44000, '٣) المالك = ٨٠٪ × النولون ٥٥٬٠٠٠ = ٤٤٬٠٠٠', c2.truck_take);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282547953 «مافيش زيادة»): مفيش خطوة — ولو حد كتب الإعداد القديم في القاعدة
// ما بيأثرش على أي رقم، والنسبة تفضل ٧٪.
D.setSetting('commission_negotiation_step_pct', 0.05);
const c3 = CP.buildPrice({ supplier_price: 48000, hand_price: 55000, negotiated: true }, { operation: 'NEG-OP-2', client: 'CL-A' });
ok(c3.commission === null && r2(c3.below_cost_loss) === 1250 && r2(c3.commission_pct) === 0.08, '٣) ٥٥٬٠٠٠ تحت التكلفة ⇒ عمولة null وخسارة ١٬٢٥٠، و«خطوة التفاوض» إعداد ميت', { c: c3.commission, loss: c3.below_cost_loss, r: c3.commission_pct });
ok(r2(c3.client_price) === 55000, '٣) والسعر المتفق ما اتغيّرش (٥٥٬٠٠٠)', c3.client_price);
try { D.db.prepare("DELETE FROM settings WHERE k='commission_negotiation_step_pct'").run(); } catch (e) { }

// ٥) قرار محمد 282544898: «لو فاصل النسبة تفضل ثابتة افتراضيا» — الخطوة صفر افتراضي، والنسبة ٧٪،
//    والعمولة بتتحرك مع السعر. الفحص ده مقفول على الرقم اللي محمد قاله: ٣٬٨٥٠ على ٥٥٬٠٠٠.
const n5 = CP.buildPrice({ supplier_price: 48000, hand_price: 55000, negotiated: true }, { operation: 'NEG-OP-5', client: 'CL-A' });
ok(r2(n5.commission_pct) === 0.08 && n5.commission === null && r2(n5.below_cost_loss) === 1250, '٥) تفاوض بسعر أقل: عمولة null وخسارة ١٬٢٥٠ (مش نسبة على سعر تحت التكلفة)', { r: n5.commission_pct, c: n5.commission, loss: n5.below_cost_loss });
ok(r2(n5.client_price) === 55000 && r2(n5.owner_take) === 48000, '٥) والسعر ٥٥٬٠٠٠ والمالك ٤٨٬٠٠٠ زي ما هما', { p: n5.client_price, o: n5.owner_take });

// ٤) المالك مش بيشوف النسبة: كود كشف المالك/البوابة مابيقراش نسبة عمولة ديزل
const pd = fs.readFileSync(path.join(ROOT, 'partnerdesk.js'), 'utf8');
ok(!/diesel_margin_pct|commission_pct|settingsCommissionPct/.test(pd), '٤) كشف المالك مابيعرضش نسبة عمولة ديزل ولا زيادتها', null);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
