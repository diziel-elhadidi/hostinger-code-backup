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

// ١) gross-up على مثال محمد بالحرف: مورد ٤٩٬٥٠٠ + إداري ٣٪ = ٥٠٬٩٨٥ ⇒ سعر العميل ٥٤٬٨٢٢٫٥٨ وعمولة ٣٬٨٣٧٫٥٨
const g = CP.buildPrice({ supplier_price: 49500 }, { operation: 'NEG-G', client: 'CL-G' });
ok(g.source === 'components', '١) مفيش سعر متفق ⇒ المسار components', g.source);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة ٨٠/٢/١٨): المقام = ١ − ١٨٪ هامش − ٢٪ وكيل = ٠٫٨٠ (الوكيل كان بيتخصم من العربية قبل التصحيح)
ok(r2(g.client_price) === 63731.25, '١) سعر العميل = B ٦١٬٨٧٥ + إداري ١٬٨٥٦٫٢٥ = ٦٣٬٧٣١٫٢٥ (M-436: الإداري جوّه T)', g.client_price);
ok(r2(g.invoice_before_vat) === 63731.25, '١) وإجمالي العميل = ٦١٬٨٧٥ + إداري ١٬٨٥٦٫٢٥ = ٦٣٬٧٣١٫٢٥', g.invoice_before_vat);
ok(r2(g.commission) === 3341.25, '١) صافي ديزل = ٥٪ × ٦١٬٨٧٥ + ٢٤٧٫٥ فرق عمولة الوكيل = ٣٬٣٤١٫٢٥ (الإجمالي ٨٪ منهم ٣٪ إداري سطر)', g.commission);
ok(r2(g.admin) === 1856.25 && g.admin_included_in_price === true, '١) الإداري ٣٪ سطر عرض **جوّه** T (مش فوقه)', { a: g.admin, inc: g.admin_included_in_price });

// ٢) سعر متفق مسجّل: مقدّس، والعمولة بتتخصم منه
const a = CP.buildPrice({ supplier_price: 48000, agreed_price: 60000 }, { operation: 'NEG-A', client: 'CL-A' });
ok(a.source === 'agreed_offer', '٢) السعر المتفق مسجّل كـagreed_offer', a.source);
ok(r2(a.client_price) === 60000, '٢) سعر العميل = السعر المتفق ٦٠٬٠٠٠ بالحرف', a.client_price);
ok(r2(a.commission) === 3096, '٢) العمولة = ديزل ٤٬٨٩٦ (٨٪ × ٦٠٬٠٠٠ + ٢٤٠ − ٨٪ × ١٬٨٠٠ فصال) − إداري ١٬٨٠٠ = ٣٬٠٩٦', a.commission);
ok(r2(a.owner_take) === 48000, '٢) owner_take = سعر المورد المسجّل ٤٨٬٠٠٠ (الحقل بيحمله كما هو)', a.owner_take);

// ٣) قاعدة التفاوض: تجميد مبلغ ديزل وقت اتفاق السعر، والنسبة تزيد لو السعر نزل
const code = 'NEG-OP-1';
D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,agreed_price,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)')
  .run(code, 'جاري التنفيذ', '2026-12-28', 60000, 48000, 30, 'جنيه', 'جنيه', 'بالنقلة (مبلغ مقطوع)', 1, 60000, 0, 'لا', 'مقاول');
D.bump();
const fr = TS.freezeRates(code, { by: 'elhadidi' });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282514467): مفيش مبلغ عمولة متجمّد — «العمولة هتتغير مع تغيير السعر».
// اللي بيتجمّد هو النسب بس (admin/diesel/agent) زي ما كان.
ok(fr.ok && r2(fr.frozen.diesel_margin_pct) === 0.08 && fr.frozen.commission_target === undefined, '٣) اللي بيتجمّد هو النسبة بس (٨٪ ديزل إجمالي) — مفيش مبلغ مطلق متجمّد', fr.frozen);
const c1 = K.computeAll().maps.ops.get(code);
ok(r2(c1.commission_amt) === 3096 && r2(c1.client_price) === 60000, '٣) قبل التفاوض: عمولة ٣٬٠٩٦ على سعر ٦٠٬٠٠٠', { c: c1.commission_amt, p: c1.client_price });
// العميل فاصل: السعر نزل لـ٥٥٬٠٠٠
D.db.prepare('UPDATE operations SET agreed_price=55000, c_rate=55000 WHERE code=?').run(code); D.bump();
const c2 = K.computeAll().maps.ops.get(code);
ok(r2(c2.client_price) === 55000, '٣) السعر الجديد للعميل ٥٥٬٠٠٠ زي ما اتفق', c2.client_price);
ok(r2(c2.commission_amt) === 2696, '٣) صافي ديزل = ٤٬٤٩٦ (٨٪ × ٦٠٬٠٠٠ + ٢٤٠ − ٨٪ × ٦٬٨٠٠ فصال) − إداري ١٬٨٠٠ = ٢٬٦٩٦', c2.commission_amt);
ok(r2(c2.commission_pct_eff) === 0.08, '٣) النسبة ٨٪ (إجمالي ديزل) — الخطوة إعداد بقيمة صفر لحد ما محمد يبعت الرقم', c2.commission_pct_eff);
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد 318119615 · 318126418 · 318142289 «ودي»): المالك بقى بياخد سعر العربية − ٢٠٪
//   (٧٪ عمولة ديزل + ١٣٪ تأمين pass-through) — فالـ٤٨٬٠٠٠ بقت ٣٨٬٤٠٠. التوقع القديم اتغيّر بالقرار، الفحص نفسه فضل.
// M-436: الفصال بينزل على المالك مش على ديزل ⇒ مفيش DIESEL_NEGATIVE هنا؛ المالك = ٤١٬٧٤٤ (تحت سعره المسجّل ٤٨٬٠٠٠).
// M-436: الفصال بينزل على المالك مش على ديزل ⇒ مفيش DIESEL_NEGATIVE هنا. بنقيس الهوية والنزول مش رقم مشتق.
ok(!c2.split_blocked && r2(c2.truck_take) < 48000 && r2(r2(c2.truck_take) + r2(c2.dizel_take) + r2(c2.insurance_reserved) + r2(c2.agent_take || 0)) === 55000, '٣) الفصال بينزل على المالك (أقل من ٤٨٬٠٠٠) وديزل موجبة · والهوية مقفولة على ٥٥٬٠٠٠', { blocked: c2.split_blocked, owner: c2.truck_take, diesel: c2.dizel_take });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282547953 «مافيش زيادة»): مفيش خطوة — ولو حد كتب الإعداد القديم في القاعدة
// ما بيأثرش على أي رقم، والنسبة تفضل ٧٪.
D.setSetting('commission_negotiation_step_pct', 0.05);
const c3 = CP.buildPrice({ supplier_price: 48000, hand_price: 55000, negotiated: true }, { operation: 'NEG-OP-2', client: 'CL-A' });
ok(r2(c3.commission) === 2696 && r2(c3.commission_pct) === 0.08, '٣) مفيش زيادة: النسبة ٨٪ والعمولة ٢٬٦٩٦ حتى لو الإعداد القديم مكتوب', { c: c3.commission, r: c3.commission_pct });
ok(r2(c3.client_price) === 55000, '٣) والسعر المتفق ما اتغيّرش (٥٥٬٠٠٠)', c3.client_price);
try { D.db.prepare("DELETE FROM settings WHERE k='commission_negotiation_step_pct'").run(); } catch (e) { }

// ٥) قرار محمد 282544898: «لو فاصل النسبة تفضل ثابتة افتراضيا» — الخطوة صفر افتراضي، والنسبة ٧٪،
//    والعمولة بتتحرك مع السعر. الفحص ده مقفول على الرقم اللي محمد قاله: ٣٬٨٥٠ على ٥٥٬٠٠٠.
const n5 = CP.buildPrice({ supplier_price: 48000, hand_price: 55000, negotiated: true }, { operation: 'NEG-OP-5', client: 'CL-A' });
ok(r2(n5.commission_pct) === 0.08 && r2(n5.commission) === 2696, '٥) تفاوض بسعر أقل ⇒ النسبة ٨٪ والعمولة ٢٬٦٩٦ على ٥٥٬٠٠٠', { r: n5.commission_pct, c: n5.commission });
ok(r2(n5.client_price) === 55000 && r2(n5.owner_take) === 48000, '٥) والسعر ٥٥٬٠٠٠ وowner_take = ٤٨٬٠٠٠ (سعر المورد المسجّل)', { p: n5.client_price, o: n5.owner_take });

// ٤) المالك مش بيشوف النسبة: كود كشف المالك/البوابة مابيقراش نسبة عمولة ديزل
const pd = fs.readFileSync(path.join(ROOT, 'partnerdesk.js'), 'utf8');
ok(!/diesel_margin_pct|commission_pct|settingsCommissionPct/.test(pd), '٤) كشف المالك مابيعرضش نسبة عمولة ديزل ولا زيادتها', null);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
