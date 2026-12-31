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
const MR = require(path.join(ROOT, 'moneyrule'));

// ١) gross-up على مثال محمد بالحرف: مورد ٤٩٬٥٠٠ + إداري ٣٪ = ٥٠٬٩٨٥ ⇒ سعر العميل ٥٤٬٨٢٢٫٥٨ وعمولة ٣٬٨٣٧٫٥٨
const g = CP.buildPrice({ supplier_price: 49500 }, { operation: 'NEG-G', client: 'CL-G' });
ok(g.source === 'components', '١) مفيش سعر متفق ⇒ المسار components', g.source);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة ٨٠/٢/١٨): المقام = ١ − ١٨٪ هامش − ٢٪ وكيل = ٠٫٨٠ (الوكيل كان بيتخصم من العربية قبل التصحيح)
// ٢٩ ديسمبر ٢٠٢٦ (moneyrule): من غير سعر متفق، سعر العميل = سعر العربية × (١ + ٢٠٪) — مش gross-up بالهامش.
// ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): سعر العميل من الموديل — المالك + تأمين + ديزل + وكيل على الأساس B.
//   (الزيادة ٢٠٪ اتلغت بقرار محمد.) المرجع هو moneyrule.build على نفس المالك ونفس الإعدادات.
const _exp = MR.build(49500, { settings: D.getSettings() });
ok(r2(g.client_price) === r2(_exp.client_price), '١) سعر العميل من الموديل ١٠٣ (مالك ٤٩٬٥٠٠ ⇒ ' + _exp.client_price + ')', g.client_price);
// العمولة = الباقي بعد العربية والوكيل والتأمين المحجوز — والنسب من الإعدادات (٧٪ ديزل + ٢٪ وكيل + ١٣٪ تأمين).
ok(r2(g.commission) === r2(g.money_rule.diesel) && r2(g.money_rule.agent) === r2(_exp.agent), '١) العمولة = نصيب ديزل من الموديل، والوكيل ٢٪ من الأساس B', { c: g.commission, a: g.money_rule && g.money_rule.agent, want_agent: _exp.agent });
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322895746): الإداري ٣٪ من الأساس، جوّه نصيب ديزل — مش فوق سعر العميل.
ok(r2(g.admin) === r2(_exp.admin) && r2(g.invoice_before_vat) === r2(g.client_price), '١) الإداري ٣٪ من الأساس جوّه نصيب ديزل ⇒ قبل الضريبة = سعر العميل', { a: g.admin, want: _exp.admin, t: g.invoice_before_vat, client: g.client_price });

// ٢) سعر متفق مسجّل: مقدّس، والعمولة بتتخصم منه
const a = CP.buildPrice({ supplier_price: 48000, agreed_price: 60000 }, { operation: 'NEG-A', client: 'CL-A' });
ok(a.source === 'agreed_offer', '٢) السعر المتفق مسجّل كـagreed_offer', a.source);
ok(r2(a.client_price) === 60000, '٢) سعر العميل = السعر المتفق ٦٠٬٠٠٠ بالحرف', a.client_price);
ok(r2(a.commission) === 10800, '٢) العمولة ١٨٪ × ٦٠٬٠٠٠ = ١٠٬٨٠٠ — مخصومة من السعر مش مضافة عليه', a.commission);
ok(r2(a.owner_take) === 48000, '٢) المالك بياخد سعر المورد ٤٨٬٠٠٠ بالظبط', a.owner_take);

// ٣) قاعدة التفاوض: تجميد مبلغ ديزل وقت اتفاق السعر، والنسبة تزيد لو السعر نزل
const code = 'NEG-OP-1';
D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,agreed_price,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)')
  .run(code, 'جاري التنفيذ', '2026-12-28', 60000, 48000, 30, 'جنيه', 'جنيه', 'بالنقلة (مبلغ مقطوع)', 1, 60000, 0, 'لا', 'مقاول');
D.bump();
const fr = TS.freezeRates(code, { by: 'elhadidi' });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282514467): مفيش مبلغ عمولة متجمّد — «العمولة هتتغير مع تغيير السعر».
// اللي بيتجمّد هو النسب بس (admin/diesel/agent) زي ما كان.
ok(fr.ok && r2(fr.frozen.diesel_margin_pct) === 0.07 && fr.frozen.commission_target === undefined, '٣) اللي بيتجمّد هو النسبة بس (٧٪ ديزل) — مفيش مبلغ مطلق متجمّد', fr.frozen);
const c1 = K.computeAll().maps.ops.get(code);
ok(r2(c1.commission_amt) === 10800 && r2(c1.client_price) === 60000, '٣) قبل التفاوض: عمولة ١٠٬٨٠٠ على سعر ٦٠٬٠٠٠', { c: c1.commission_amt, p: c1.client_price });
// العميل فاصل: السعر نزل لـ٥٥٬٠٠٠
D.db.prepare('UPDATE operations SET agreed_price=55000, c_rate=55000 WHERE code=?').run(code); D.bump();
const c2 = K.computeAll().maps.ops.get(code);
ok(r2(c2.client_price) === 55000, '٣) السعر الجديد للعميل ٥٥٬٠٠٠ زي ما اتفق', c2.client_price);
// العمولة = السعر − سعر العربية − الوكيل (٢٪ من السعر): ٥٥٬٠٠٠ − ٤٨٬٠٠٠ − ١٬١٠٠ = ٥٬٩٠٠
ok(r2(c2.commission_amt) === r2(55000 - 48000 - 55000 * 0.02), '٣) العمولة نزلت مع السعر: ٥٥٬٠٠٠ − ٤٨٬٠٠٠ − ١٬١٠٠ = ٥٬٩٠٠', c2.commission_amt);
ok(r2(c2.commission_pct_eff) === 0.07, '٣) نسبة ديزل ٧٪ (الإعداد) والخطوة صفر', c2.commission_pct_eff);
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 318119615 · 318126418 · 318142289 «ودي»): المالك بقى بياخد سعر العربية − ٢٠٪
//   (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through) — فالـ٤٨٬٠٠٠ بقت ٣٨٬٤٠٠. التوقع القديم اتغيّر بالقرار، الفحص نفسه فضل.
// ٣١ ديسمبر ٢٠٢٦ (MONEY-CLIENT-PRICE-103): سعر المالك المسجّل = اللي بياخده بالظبط — خصم الـ٢٠٪ من سعر المورد اتلغى.
ok(r2(c2.truck_take) === 48000, '٣) المالك بياخد سعره المسجّل ٤٨٬٠٠٠ (موديل ١٠٣)', c2.truck_take);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282547953 «مافيش زيادة»): مفيش خطوة — ولو حد كتب الإعداد القديم في القاعدة
// ما بيأثرش على أي رقم، والنسبة تفضل ٧٪.
D.setSetting('commission_negotiation_step_pct', 0.05);
const c3 = CP.buildPrice({ supplier_price: 48000, hand_price: 55000, negotiated: true }, { operation: 'NEG-OP-2', client: 'CL-A' });
ok(r2(c3.commission) === r2(55000 - 48000 - 55000 * 0.02) && r2(c3.commission_pct) === 0.07, '٣) مفيش زيادة: النسبة ٧٪ والعمولة ٥٬٩٠٠ حتى لو الإعداد القديم مكتوب', { c: c3.commission, r: c3.commission_pct });
ok(r2(c3.client_price) === 55000, '٣) والسعر المتفق ما اتغيّرش (٥٥٬٠٠٠)', c3.client_price);
try { D.db.prepare("DELETE FROM settings WHERE k='commission_negotiation_step_pct'").run(); } catch (e) { }

// ٥) قرار محمد 282544898: «لو فاصل النسبة تفضل ثابتة افتراضيا» — الخطوة صفر افتراضي، والنسبة ٧٪،
//    والعمولة بتتحرك مع السعر. الفحص ده مقفول على الرقم اللي محمد قاله: ٣٬٨٥٠ على ٥٥٬٠٠٠.
const n5 = CP.buildPrice({ supplier_price: 48000, hand_price: 55000, negotiated: true }, { operation: 'NEG-OP-5', client: 'CL-A' });
ok(r2(n5.commission_pct) === 0.07 && r2(n5.commission) === r2(55000 - 48000 - 55000 * 0.02), '٥) تفاوض بسعر أقل ⇒ النسبة ٧٪ والعمولة ٥٬٩٠٠ على ٥٥٬٠٠٠', { r: n5.commission_pct, c: n5.commission });
ok(r2(n5.client_price) === 55000 && r2(n5.owner_take) === 48000, '٥) والسعر ٥٥٬٠٠٠ والمالك ٤٨٬٠٠٠ زي ما هما', { p: n5.client_price, o: n5.owner_take });

// ٤) المالك مش بيشوف النسبة: كود كشف المالك/البوابة مابيقراش نسبة عمولة ديزل
const pd = fs.readFileSync(path.join(ROOT, 'partnerdesk.js'), 'utf8');
ok(!/diesel_margin_pct|commission_pct|settingsCommissionPct/.test(pd), '٤) كشف المالك مابيعرضش نسبة عمولة ديزل ولا زيادتها', null);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
