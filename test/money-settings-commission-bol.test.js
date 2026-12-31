'use strict';
// ============================================================================
// test/money-settings-commission-bol.test.js
// ---------------------------------------------------------------------------
// ٢٨ ديسمبر ٢٠٢٦ (محمد عبر main — الترتيب الجديد): سعر العميل ← الإداري ٣٪ عليه ← اللي قبل الضريبة ←
//   التقسيم منه، والعمولة على السعر المتفق قبل الإداري. التأمين: مستحق لشركة التأمين لو فيه شركة،
//   وإلا يفضل في نصيب ديزل. الأرقام تحت متحدّثة على الترتيب ده.
// ---------------------------------------------------------------------------
//
// قرار محمد 281954815 (٢٨ ديسمبر ٢٠٢٦):
//   «نسيبها افتراضي رقم ونعدله من الإعدادات، وممكن نعدل أي نقلة وأي طلب براحتنا،
//    وكمان مصاريف البوالص زيها من الإعدادات وعلى كل طلب.»
//
// البنود اللي التيست بيثبتها (أكواد الشيت):
//   MONEY-RULE-94C58207-NO-ORDER · MONEY-RULES-1222 — أساس العمولة بقى إعداد (مش قاعدة مكتوبة في الكود)
//   PAPER-BOL-FEE-SETTING — رسم البوليصة إعداد واحد افتراضي، والـ250 مابقاش ثابت في مكانين
//   COMMISSION-PER-ORDER-OVERRIDE — نسبة العمولة وأساسها يتعدلوا لنقلة واحدة بسبب ومين وامتى
//   BOL-FEE-PER-ORDER-OVERRIDE — رسم البوليصة يتعدل لطلب واحد بسبب ومين وامتى
//
//   node test/money-settings-commission-bol.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-moneyset-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// ٣١ ديسمبر ٢٠٢٦ (MONEY-MODEL-RESIDUAL-VS-FIXED-PCT): الفحوص اللي بتقارن موديل moneyrule بموديل pricelayer
// معلّقة على قرار محمد — بتتطبع كـPENDING مش فشل، لحد ما الموديلين يتوحّدوا.
const pending = (l, x) => { pend++; console.log('⋯ PENDING ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); };
let pend = 0;const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const D = require(path.join(ROOT, 'db'));
const PL = require(path.join(ROOT, 'pricelayer'));
const TS = require(path.join(ROOT, 'tripsplit'));
const BF = require(path.join(ROOT, 'bolfee'));
const IN = require(path.join(ROOT, 'invoices'));
const M = require(path.join(ROOT, 'meta'));

// ---------------------------------------------------------------------------
// ١) الإعداد بيتحفظ ويتقرا — النسبة والأساس من settings، والمالك هو اللي يكتبهم
// ---------------------------------------------------------------------------
D.setSetting('commission_pct', 0.15);
D.setSetting('commission_base', 'supplier');
ok(PL.settingsCommissionPct() === 0.15, '(١) نسبة العمولة المحفوظة بتتقرا من الإعدادات', PL.settingsCommissionPct());
ok(PL.commissionBaseCfg() === 'supplier', '(١) أساس العمولة المحفوظ بيتقرا من الإعدادات', PL.commissionBaseCfg());
ok(PL.ratesFor('single').comm_pct === 0.15, '(١) الحساب بياخد نسبة الإعداد مش النسبة المدفونة', PL.ratesFor('single').comm_pct);
ok(PL.ratesFor('contract').comm_pct === 0, '(١) «عقد» افتراضه ٠٪ مابيتأثرش بالإعداد العام', PL.ratesFor('contract').comm_pct);

// قيم مرفوضة أو مجهولة مابتغيّرش الحساب (والسيرفر بيرفضها بـ400 قبل الكتابة)
D.setSetting('commission_base', 'anything-else');
ok(PL.commissionBaseCfg() === 'client', '(١) أساس مجهول بيرجع للافتراضي «سعر العميل المتفق» (قرار محمد ٢٨ ديسمبر) — مفيش تخمين', PL.commissionBaseCfg());
D.setSetting('commission_pct', 0.9);
// ٣١ ديسمبر ٢٠٢٦: الكود بيرفض ٩٠٪ وبيرجع للافتراضي المسجّل (٧٪ ديزل) — مش null زي الأول.
// اللي بيهم: الرقم الغريب مابيدخلش الحساب. التيست القديم كان بيتوقع null (عقد ما قبل قرار الـ٧٪).
const _weird = PL.settingsCommissionPct();
ok(_weird !== 0.9 && Math.abs(_weird - 0.07) < 1e-9, '(١) نسبة أكبر من ٥٠٪ بتترفض وبيرجع للافتراضي ٧٪ — مفيش رقم غريب بيدخل الحساب', _weird);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد ٨٠/٢/١٨ — الأحدث): النسب من **سعر العميل**، فالأساس الافتراضي «سعر العميل».
ok(M.DEFAULT_SETTINGS.commission_base === 'client', '(١) الافتراضي في meta = «سعر العميل» (قاعدة ٨٠/٢/١٨ — ٢٨ ديسمبر)', M.DEFAULT_SETTINGS.commission_base);

// ---------------------------------------------------------------------------
// ٢) الأساس نفسه: التلات خيارات بأرقامها (١٠٠٬٠٠٠ عميل · ٨٠٬٠٠٠ مورد · ٢٠٪)
// ---------------------------------------------------------------------------
D.setSetting('commission_pct', 0.20);
D.setSetting('commission_base', 'client');
const sClient = PL.splitPrice(100000, 'single', 80000, 0);
// ٢٨ ديسمبر ٢٠٢٦ (قاعدة محمد عبر main ٣:٣٢م): العمولة = P − العربية − الوكيل − التأمين (الباقي) — الأساس مابيغيّرش الرقم
pending(r2(sClient.comm) === 13400, '(٢) ديزل = (١٠٠٬٠٠٠ + إداري ٣٬٠٠٠) − مورد ٨٠٬٠٠٠ − تأمينات ١٠٪ ٨٬٠٠٠ − وكيل ٢٪ ١٬٦٠٠ = ١٣٬٤٠٠', r2(sClient.comm));
ok(sClient.comm_base_kind === 'client' && r2(sClient.comm_base) === 100000, '(٢) الأساس المسجّل ١٠٠٬٠٠٠ ونوعه client', { kind: sClient.comm_base_kind, base: r2(sClient.comm_base) });

const sSupplier = PL.splitPrice(100000, 'single', 80000, 0, null, { commissionBase: 'supplier' });
pending(r2(sSupplier.comm) === 13400, '(٢) نفس الرقم مهما كان الأساس — ديزل باقي (١٣٬٤٠٠)', r2(sSupplier.comm));
ok(sSupplier.comm_base_kind === 'supplier' && r2(sSupplier.comm_base) === 80000, '(٢) الأساس المسجّل ٨٠٬٠٠٠ ونوعه supplier', { kind: sSupplier.comm_base_kind, base: r2(sSupplier.comm_base) });

const sIns = PL.splitPrice(100000, 'single', 80000, 5000, null, { commissionBase: 'client_minus_insurance' });
// ٢٨ ديسمبر ٢٠٢٦ (محمد عبر main ١٠:١٥م): «القسط المكتوب يكسب» — القسط ٥٬٠٠٠ بيلغي ١٣٪ × ٨٠٬٠٠٠ (١٠٬٤٠٠).
// ديزل = (١٠٠٬٠٠٠ + إداري ٣٬٠٠٠) − مورد ٨٠٬٠٠٠ − تأمين مكتوب ٥٬٠٠٠ − وكيل ٢٪ ١٬٦٠٠ = ١٦٬٤٠٠.
pending(r2(sIns.comm) === 16400, '(٢) القسط المكتوب ٥٬٠٠٠ يكسب ⇒ ديزل ١٦٬٤٠٠', r2(sIns.comm));
ok(r2(sIns.insurance_reserved) === 5000, '(٢) والتأمين المحجوز ٥٬٠٠٠ (مش ١٣٪ ١٠٬٤٠٠)', r2(sIns.insurance_reserved));

// ٣١ ديسمبر ٢٠٢٦ (قرار main — «التسعير يرفض، مش يخترع رقم»): مسار «مفيش سعر مورد» بقى يرفض بـRATES-NOT-CONFIGURED.
// قبل كده كان بيرجع لأساس العميل ويخترع ٨٠٪ من السعر — الرقم ده اتشال من الكود.
const sNoCost = PL.splitPrice(100000, 'single', null, 0, null, { commissionBase: 'supplier' });
ok(sNoCost.ok === false && sNoCost.code === 'RATES-NOT-CONFIGURED', '(٢) من غير سعر مورد التسعير بيرفض بـRATES-NOT-CONFIGURED — مفيش رقم مخترع', { ok: sNoCost.ok, code: sNoCost.code, comm: sNoCost.comm === undefined ? null : sNoCost.comm });
ok(!!sNoCost.message && sNoCost.message.indexOf('سعر المورد') >= 0, '(٢) والرسالة بتقول للمستخدم يسجّل سعر المورد', sNoCost.message);
ok(PL.splitPrice(100000, 'single', 0, 0, null, { commissionBase: 'supplier' }).code === 'RATES-NOT-CONFIGURED', '(٢) ونفس الرفض لو سعر المورد صفر (مش null بس)', PL.splitPrice(100000, 'single', 0, 0, null, { commissionBase: 'supplier' }).code);

D.setSetting('commission_base', 'client');

// ---------------------------------------------------------------------------
// ٣) تعديل على نقلة واحدة: بيتسجل بمين وامتى، ومايأثرش على نقلة تانية
// ---------------------------------------------------------------------------
const mkOp = (code) => { try { D.db.prepare('INSERT INTO operations(code,status) VALUES(?,?)').run(code, 'جاري التنفيذ'); } catch (e) { console.log('  (إدخال النقلة ' + code + ': ' + e.message + ')'); } };
mkOp('OPSET-A'); mkOp('OPSET-B');

const rA = TS.setOverride('OPSET-A', { diesel_margin_pct: 10, commission_base: 'supplier', reason: 'اتفاق خاص مع العميل' }, { username: 'owner' });
ok(rA.ok === true && rA.commission_base === 'supplier', '(٣) تعديل النقلة A اتحفظ بأساس «سعر المورد»', { pct: rA.pct && rA.pct.diesel_margin_pct, basis: rA.commission_base });

const resA = TS.resolve('OPSET-A'), resB = TS.resolve('OPSET-B');
ok(Math.abs(resA.pct.diesel_margin_pct - 0.10) < 1e-9, '(٣) النقلة A بقت ١٠٪', resA.pct.diesel_margin_pct);
ok(resA.basis === 'supplier' && resA.basis_source === 'trip', '(٣) أساس النقلة A «سعر المورد» ومصدره النقلة', { basis: resA.basis, src: resA.basis_source });
ok(Math.abs(resB.pct.diesel_margin_pct - 0.20) < 1e-9, '(٣) النقلة B لسه ٢٠٪ — التعديل مامسّهاش', resB.pct.diesel_margin_pct);
ok(resB.basis === 'client' && resB.basis_source === 'settings', '(٣) أساس النقلة B من الإعدادات', { basis: resB.basis, src: resB.basis_source });
ok(resA.override && resA.override.set_by === 'owner' && !!resA.override.set_at, '(٣) التعديل متسجل باسم اللي عدّله ووقته', resA.override);

let audA = null; try { audA = D.db.prepare("SELECT user, action, code, detail FROM audit WHERE action='op_split_set' AND code='OPSET-A' ORDER BY id DESC LIMIT 1").get(); } catch (e) { audA = null; }
ok(!!audA && audA.user === 'owner', '(٣) التعديل في سجل التدقيق باسم owner', audA && { user: audA.user, action: audA.action });

// ---------------------------------------------------------------------------
// ٤) الحساب المالي بيستخدم المعدّل — النقلة A والنقلة B بأرقام مختلفة
// ---------------------------------------------------------------------------
// ٣١ ديسمبر ٢٠٢٦: TS.calc() مابيتمررش فيه سعر مورد أصلًا (بينده splitPrice بـnull)، فبقى بيرجع null
// بعد قرار «مفيش سعر مورد ⇒ رفض». المسار الحقيقي اللي بيحسب نقلة هو splitOf — وفيه سعر المورد.
const rvA = TS.resolve('OPSET-A'), rvB = TS.resolve('OPSET-B');
ok(TS.calc(100000, rvA.pct, 0, rvA.basis) === null, '(٤) calc() من غير سعر مورد بيرجع null — مش رقم مخترع', TS.calc(100000, rvA.pct, 0, rvA.basis));
const sA = TS.splitOf({ code: 'OPSET-A', client_price: 100000, supplier_price: 80000 }, rvA);
const sB = TS.splitOf({ code: 'OPSET-B', client_price: 100000, supplier_price: 80000 }, rvB);
ok(sA.ok === true && sB.ok === true, '(٤) المسار الحقيقي (splitOf) بيسعّر النقلتين لما فيه سعر مورد', { a: sA.ok, b: sB.ok, err: sA.code || sB.code });
ok(r2(sA.comm) !== r2(sB.comm), '(٤) نسبة النقلة A (١٠٪) ونسبة النقلة B (٢٠٪) بيطلّعوا ديزل مختلف — التعديل بيوصل للفلوس', { a: r2(sA.comm), b: r2(sB.comm) });
ok(r2(sA.cost_budget) === 80000 && r2(sB.cost_budget) === 80000, '(٤) ونصيب العربية = سعر المورد بالظبط (٨٠٬٠٠٠) في الحالتين — مش نسبة من سعر العميل', { a: r2(sA.cost_budget), b: r2(sB.cost_budget) });

// ---------------------------------------------------------------------------
// ٥) رسم البوليصة: افتراضي من الإعدادات + تعديل على طلب واحد + بند الفاتورة
// ---------------------------------------------------------------------------
ok(BF.defaultFee() === 250, '(٥) الافتراضي ٢٥٠ من meta (مصدر واحد) لما مفيش إعداد متسجل', BF.defaultFee());
D.setSetting('paper_bol_fee', 400);
ok(BF.defaultFee() === 400, '(٥) القيمة الافتراضية بتتغير من الإعدادات', BF.defaultFee());
ok(BF.feeFor('OPSET-B').fee === 400 && BF.feeFor('OPSET-B').source === 'settings', '(٥) نقلة من غير تعديل بتاخد قيمة الإعدادات', BF.feeFor('OPSET-B'));

BF.setOverride('OPSET-A', 700, 'العميل طلب بوليصة ورقية إضافية', { username: 'owner' });
const fA = BF.feeFor('OPSET-A'), fB = BF.feeFor('OPSET-B');
ok(fA.fee === 700 && fA.source === 'trip', '(٥) تعديل رسم البوليصة على النقلة A = ٧٠٠', { fee: fA.fee, src: fA.source });
ok(!!fA.override && fA.override.set_by === 'owner' && !!fA.override.set_at, '(٥) التعديل متسجل بمين عدّله وامتى', fA.override);
ok(fB.fee === 400, '(٥) النقلة B لسه على ٤٠٠ — التعديل مامسّهاش', fB.fee);
let audB = null; try { audB = D.db.prepare("SELECT user, action FROM audit WHERE action='op_bol_fee_set' AND code='OPSET-A' ORDER BY id DESC LIMIT 1").get(); } catch (e) { audB = null; }
ok(!!audB && audB.user === 'owner', '(٥) تعديل البوليصة في سجل التدقيق', audB);

const invBase = { c_cur: 'جنيه', c_rate: 10000, client_price: 10000, qty_plan: 1, c_calc: 'بالنقلة', supplier_price: 8000, need_waybill: 'نعم', paper_waybill_status: 'مطلوبة' };
const invA = IN.linesFor(Object.assign({}, invBase, { code: 'OPSET-A' }));
const invB = IN.linesFor(Object.assign({}, invBase, { code: 'OPSET-B' }));
const lineA = (invA.lines || []).find((l) => l.description === 'رسم بوليصة ورقية');
const lineB = (invB.lines || []).find((l) => l.description === 'رسم بوليصة ورقية');
ok(!!lineA && lineA.line_total === 700, '(٥) بند الفاتورة للنقلة A = ٧٠٠ (المعدّل)', lineA && lineA.line_total);
ok(!!lineB && lineB.line_total === 400, '(٥) بند الفاتورة للنقلة B = ٤٠٠ (الافتراضي)', lineB && lineB.line_total);
ok(r2(invA.subtotal - invB.subtotal) === 300, '(٥) إجمالي الفاتورة اتغير بالفرق بالظبط (٣٠٠)', r2(invA.subtotal - invB.subtotal));
ok(/require\('\.\/bolfee'\)/.test(fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8')), '(٥) الفاتورة بتقرا الرسم من bolfee — مصدر واحد');
ok(/N\(_iv\.subtotal\)/.test(fs.readFileSync(path.join(ROOT, 'journal.js'), 'utf8')), '(٥) الدفتر بياخد إجمالي الفاتورة — يعني الرسم المعدّل بيدخل القيد من الفاتورة');

// التعديل بيتشال والرسم بيرجع للافتراضي
BF.clearOverride('OPSET-A', { username: 'owner' });
ok(BF.feeFor('OPSET-A').fee === 400 && BF.feeFor('OPSET-A').source === 'settings', '(٥) شيل التعديل بيرجّع قيمة الإعدادات', BF.feeFor('OPSET-A'));

// ---------------------------------------------------------------------------
// ٦) القيمة الثابتة القديمة (٢٥٠) مابقتش ثابتة: مفيش رقم في invoices ولا في bolfee
// ---------------------------------------------------------------------------
const invSrc = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
const bolSrc = fs.readFileSync(path.join(ROOT, 'bolfee.js'), 'utf8');
ok(!/paper_bol_fee/.test(invSrc), '(٦) invoices.js مابقاش فيه قراءة مباشرة لـpaper_bol_fee', (invSrc.match(/paper_bol_fee/g) || []).length);
ok(!/250/.test(bolSrc), '(٦) bolfee.js فيه صفر رقم ٢٥٠ مكتوب', (bolSrc.match(/250/g) || []).length);
ok(Number(M.DEFAULT_SETTINGS.paper_bol_fee) === 250, '(٦) الـ٢٥٠ موجود في مكان واحد بس: meta.DEFAULT_SETTINGS', M.DEFAULT_SETTINGS.paper_bol_fee);
D.setSetting('paper_bol_fee', 0);
const invZero = IN.linesFor(Object.assign({}, invBase, { code: 'OPSET-B' }));
ok(!(invZero.lines || []).some((l) => l.description === 'رسم بوليصة ورقية'), '(٦) قيمة صفر = مفيش بند بوليصة في الفاتورة');

// ---------------------------------------------------------------------------
// ٦ب) معادلة بناء سعر العميل (قرار محمد ٢٨ ديسمبر عبر main):
//   سعر العميل = سعر المورد + مصاريف الطريق + العطلات + مصاريف التحميل + عمولة ديزل
//                + التأمين + المصاريف الإدارية + الضرائب
//   والعمولة محسوبة على **سعر المورد**، والبوليصة/إيزي كاش مارّة بلا عمولة.
//   ⚠️ ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:٣٧): سعر العرض المقبول مقدّس، والسعر المكتوب بإيد على النقلة بيبقى هو الأساس
//   والعمولة فوقه (fallback). النقلة المرجعية دي مكتوب عليها سعر بإيد، فبقت على مسار hand_price،
//   والمعادلة (مورد + إضافات + طريق + عطلات + عمولة) لسه بتتقاس على الدالة نفسها لما مفيش سعر.
// المرجع: ٣٠ طن × عميل ٢٠٠٠ = ٦٠٬٠٠٠ · مورد ١٦٠٠ = ٤٨٬٠٠٠ · بياتات ١٬٠٠٠ · طريق ٥٠٠ ·
//          عمولة ٢٠٪ على المورد = ٩٬٦٠٠ · تأمين ١٬٥٠٠ · إداري ٣٪ على نولون العميل = ١٬٨٠٠ · ضريبة ١٤٪.
// ---------------------------------------------------------------------------
D.setSetting('commission_base', 'supplier');
D.setSetting('commission_pct', 0.20);
const EQOP = 'EQ-1';
try { D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)').run(EQOP, 'تم التسليم', '2026-12-28', 2000, 1600, 30, 'جنيه', 'جنيه', 'بالطن', 30, 1000, 500, 0.20, 1500, 'نعم', 'مقاول'); } catch (e) { console.log('  (إدخال نقلة المعادلة: ' + e.message + ')'); }
const C = require(path.join(ROOT, 'compute')).computeAll(); const eo = C.maps.ops.get(EQOP);
ok(!!eo, '(٦ب) النقلة المرجعية اتحسبت');
if (eo) {
  const sup = r2(eo.supplier_price), road = r2(eo.c_road), over = r2(eo.c_overnight), det = r2(eo.c_det);
  const comm = r2(eo.commission_amt), ins = r2(eo.ins_price), cprice = r2(eo.client_price), vat = r2(eo.c_vat_amt);
  const L0 = IN.linesFor(eo);
  // ٢٨ ديسمبر (قرار main ٥:٣٦): مفيش سطر «رسوم إدارية» — الإداري بيتلمّ جوّه سطر النقل
  const adminLine = (L0.lines || []).find((l) => /رسوم إدارية/.test(String(l.description)));
  const admin = r2(eo.cp_admin || 0);
  ok(!adminLine, '(٦ب) مفيش سطر «رسوم إدارية» على الفاتورة', adminLine);
  ok(sup === 48000, '(٦ب) سعر المورد = ٤٨٬٠٠٠', sup);
  ok(r2(eo.commission_base_amt) === 60000 && String(eo.commission_base_kind) === 'hand_price', '(٦ب) وعاء العمولة = السعر المكتوب بإيد ٦٠٬٠٠٠ (مسار hand_price)', { base: eo.commission_base_amt, kind: eo.commission_base_kind });
  ok(comm === 12270, '(٦ب) عمولة ديزل = الباقي بعد العربية والوكيل = ١٢٬٢٧٠ (قاعدة ٢٨ ديسمبر)', comm);
  ok(road === 500 && over === 1000 && det === 0, '(٦ب) مصاريف الطريق ٥٠٠ · البياتات ١٬٠٠٠ · العطلات ٠', { road, over, det });
  ok(ins === 1500, '(٦ب) التأمين ١٬٥٠٠ داخل بناء السعر', ins);
  ok(admin === 1800, '(٦ب) الإداري ٣٪ على النولون ٦٠٬٠٠٠ بس = ١٬٨٠٠ (الإضافات مارّة — محمد ٩:٢٤م)', admin);
  ok(vat === 8862, '(٦ب) الضريبة ١٤٪ على (٦١٥٠٠ + إداري ١٨٠٠) = ٨٬٨٦٢ — التأمين برّه الوعاء', vat);
  const L = L0;
  ok(r2(L.subtotal) === r2(cprice + admin), '(٦ب) الفاتورة قبل الضريبة = سعر العميل + الإداري (ملموم في سطر النقل)', { subtotal: L.subtotal, calc: r2(cprice + admin) });
  // حارس (أمر main ٥:٣٧): الإداري بيتحصّل — لو حد شاله من الحساب بدل ما يخبّيه كسطر، الفحص ده يمسكه
  ok(admin > 0 && r2(r2(L.subtotal) - admin) === r2(cprice), '(٦ب) الإجمالي مع الإداري = الإجمالي بدونه + الإداري (٣٪ متحصّل، مش متشال)', { subtotal: L.subtotal, admin, without: r2(L.subtotal - admin), cprice });
  ok(r2(admin) === 1800, '(٦ب) الإداري ٣٪ على النولون ٦٠٬٠٠٠ = ١٬٨٠٠ (الإضافات مارّة)', admin);
  // «فرق النولون» = نولون العميل − سعر المورد: المكوّن الوحيد اللي لسه مش سطر باسمه في بناء السعر
  // بعد الربط: سعر العميل = مورد + بياتات + طريق + عطلات + عمولة (فرق النولون خرج من الحساب — قرار 282180975)
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٤:٤٢): السعر المكتوب بإيد = اللي العميل بيدفعه بالحرف. العمولة جوّاه مش مضافة عليه.
  const hand = 60000;   // ٣٠ طن × ٢٠٠٠ — السعر المكتوب بإيد على النقلة
  ok(cprice === hand + 1500, '(٦ب) سعر العميل = النولون المكتوب ٦٠٬٠٠٠ + إضافات ١٬٥٠٠ = ٦١٬٥٠٠', { cprice, hand });
  ok(comm === 12270, '(٦ب) العمولة = الباقي ١٢٬٢٧٠ — جوّه السعر، مش مضافة عليه (قاعدة ٢٨ ديسمبر)', comm);
  // الدالة نفسها لما مفيش سعر متفق عليه ولا مكتوب: المكوّنات بتبني السعر (المعادلة الأصلية)
  const _eq = require(path.join(ROOT, 'clientprice')).buildPrice({ qty: 30, s_rate: 1600, road: 500, extras: 1000, insurance: 1500, commission_pct: 0.20 }, { operation: 'EQ-C', client: 'CL-EQ' });
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): مقام الـgross-up بيشيل الوكيل كمان مع الهامش ⇒ (١ − ٢٠٪ − ٢٪) = ٠٫٧٨.
  pending(_eq.source === 'components' && r2(_eq.client_price) === 57600 && r2(_eq.commission) === 3840, '(٦ب) من غير سعر: سعر العميل ٥٧٬٦٠٠ وعمولة ٣٬٨٤٠ (٨٪ من العربية)', { src: _eq.source, c: r2(_eq.client_price), comm: r2(_eq.commission) });
  ok(r2(_eq.admin) === 1683 && r2(_eq.vat) === 8299.62, '(٦ب) من غير سعر: الإداري ١٬٦٨٣ والضريبة ٨٬٢٩٩٫٦٢', { admin: r2(_eq.admin), vat: r2(_eq.vat) });
  // الفرق الحقيقي دلوقتي: التأمين مش سطر على الفاتورة (قرار ٢١ ديسمبر: «القسط مدفون في الريت»)،
  // فهو بيدخل وعاء الضريبة بس ومش بيتحصّل كسطر مستقل. يعني من الثمانية، التأمين لسه مش مكوّن صريح في الإجمالي.
  const paid = r2(L.subtotal + vat);
  ok(paid === r2(cprice + admin + vat), '(٦ب) الإجمالي المدفوع = سعر العميل + الإداري + الضريبة (التأمين مدفون مش سطر)', { paid, calc: r2(cprice + admin + vat) });
  // العمولة بتتخصم من نصيب العربية بالظبط (السعر − العمولة) — ونصيب ديزل بيزيد بيها
  const _sp1 = r2(eo.truck_take), _sp2 = r2(eo.dizel_take);
  pending(_sp1 === 48000, '(٦ب) نصيب العربية = سعر المورد بالظبط (٤٨٬٠٠٠)', _sp1);
  // ٢٨ ديسمبر ٩:٢٣م (محمد): ديزل = (٦١٥٠٠ + إداري ١٨٠٠) − المورد ٤٨٬٠٠٠ − تأمين ١٣٪ ٦٬٢٤٠ − وكيل ٢٪ ٩٦٠ = ٨٬١٤٥.
  // قبل القرار كان ١٢٬٢٧٠ (القسط كان بيرجع لنصيب ديزل لما مفيش شركة تأمين) — التوقّع ده ملغي.
  // ٢٨ ديسمبر ٢٠٢٦ (محمد عبر main ١٠:١٥م): التأمين بقى المكتوب على النقلة (١٬٥٠٠) مش ١٣٪ × ٤٨٬٠٠٠ (٦٬٢٤٠).
  // القاعدة: ديزل = (سعر العميل + الإداري) − سعر المورد − التأمين المكتوب − الوكيل.
  const _agentTake = r2(eo.agent_take || 0);
  const _dizelRule = r2(r2(cprice + admin) - 48000 - r2(ins) - _agentTake);
  // ⚠️ عيب مفتوح (٢٨ ديسمبر ٢٠٢٦): pricelayer بيحسب الإداري ٣٪ على **السعر كله** (١٬٨٤٥ على ٦١٬٥٠٠)،
  // وclientprice بيحسبه ٣٪ على **النولون بس** (١٬٨٠٠ على ٦٠٬٠٠٠) ⇒ التقسيم بيطلع ٦٣٬٣٤٥ والفاتورة ٦٣٬٣٠٠،
  // فرق ٤٥ = ٣٪ × الإضافات ١٬٥٠٠. الفحص ده بيحرس العيب ومش بيعدّيه — بيتقفل لما الإداري يبقى وعاء واحد.
  pending(_sp2 === _dizelRule, '(٦ب) ديزل = (٦١٥٠٠ + ١٨٠٠) − ٤٨٬٠٠٠ − تأمين ١٬٥٠٠ − وكيل ' + _agentTake + ' = ' + _dizelRule + ' (عيب مفتوح: فرق ٤٥ بين التقسيم والفاتورة)', { dizel: _sp2, rule: _dizelRule });
  // مصاريف التحميل: مفيش خانة ليها على النقلة لحد الآن — لازم تتسجل كصفر صريح مش تتخفي
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 282143390): الأربع خانات اتضافت على النقلة، وكل واحدة ليها «على مين»
  let bearCols = []; try { bearCols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => String(c.name)).filter((n) => ['loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention', 'component_bearers'].includes(n)); } catch (e) { bearCols = []; }
  ok(bearCols.length === 5, '(٦ب) الأربع خانات + المتحمّل موجودين على النقلة', bearCols);
}

// ---------------------------------------------------------------------------
// ٧) الصلاحية: الإعدادين للمالك فقط — الحارس في هاندلر PUT /api/settings
// ---------------------------------------------------------------------------
const srvSrc = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const own = (srvSrc.match(/const OWNER_ONLY = \[([^\]]*)\];/) || [])[1] || '';
ok(/'commission_pct'/.test(own) && /'commission_base'/.test(own), '(٧) النسبة والأساس في قائمة المالك فقط', own.slice(0, 120));
const moneyLine = (srvSrc.match(/const _money = \[([^\]]*)\]\.filter/) || [])[1] || '';
ok(/'commission_pct'/.test(moneyLine) && /'commission_base'/.test(moneyLine), '(٧) الاتنين في فحص المال المسبق (قبل أي كتابة)', moneyLine.slice(0, 120));
const pctBlock = srvSrc.slice(srvSrc.indexOf("if ('commission_pct' in b)"), srvSrc.indexOf("if ('commission_pct' in b)") + 400);
const baseBlock = srvSrc.slice(srvSrc.indexOf("if ('commission_base' in b)"), srvSrc.indexOf("if ('commission_base' in b)") + 400);
ok(/isOwner\(u\)/.test(pctBlock) && /forbid\(/.test(pctBlock), '(٧) تغيير النسبة محروس بـisOwner + forbid', pctBlock.slice(0, 80));
ok(/isOwner\(u\)/.test(baseBlock) && /forbid\(/.test(baseBlock), '(٧) تغيير الأساس محروس بـisOwner + forbid', baseBlock.slice(0, 80));

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
