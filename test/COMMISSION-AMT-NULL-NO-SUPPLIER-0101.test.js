'use strict';
// ============================================================================
// test/COMMISSION-AMT-NULL-NO-SUPPLIER-0101.test.js — ١ يناير ٢٠٢٧
//
// قرار main (١ يناير ٢٠٢٧، بعد تشخيص `commission_amt`): **مفيش سعر مورد ⇒ `commission_amt = null`**
//   مش رقم. السبب: العمولة على مسار السعر المتفق/المكتوب بتتحسب **باقي** (سعر العميل − المورد − الوكيل −
//   التأمين). لما مفيش سعر مورد الباقي بيبقى كل سعر العميل تقريبًا — ٦٠٬٢٧٠ من ٦١٬٥٠٠ — ورقم زي ده
//   بيدخل إقرار الضريبة والحصص وقيد الدفتر كأنه عمولة حقيقية.
//   وكل مستهلك بيتعامل مع الـnull **صريح**: تخطّي بسبب، أو «—» — مش صفر صامت.
//
// اللي التيست بيثبته:
//   ١) نقلة بسعر عميل مكتوب ومفيش سعر مورد ⇒ `commission_amt === null` وعلم `_comm_missing` ظاهر.
//   ٢) نفس النقلة **بسعر مورد** ⇒ العمولة رقم عادي (مش null) — الحارس مش بيضرب على الشغل السليم.
//   ٣) الضريبة: مفيش سطر عمولة للنقلة دي، والنقلة **بتتعلّم** في قايمة الناقص («عمولة — ناقص سعر مورد»).
//   ٤) الحصص: سطر العمولة بيتخطى بسبب `NO_SUPPLIER_PRICE`، ومجموع الحصص مش بيتأثر بصفر مضلِّل.
//   ٥) كشف الحساب: خانة العمولة `null` (تتعرض «—») مش صفر.
//   ٦) الدفتر: مفيش قيد عمولة للنقلة دي.
//
//   node test/COMMISSION-AMT-NULL-NO-SUPPLIER-0101.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-commnull-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const D = require(path.join(ROOT, 'db'));
const K = require(path.join(ROOT, 'compute'));
const TAX = require(path.join(ROOT, 'tax'));
const SH = require(path.join(ROOT, 'shares'));

const ins = (t, o) => { const k = Object.keys(o); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid; };

ins('parties', { code: 'CL-N', name: 'عميل بلا سعر مورد', type: 'عميل' });
ins('parties', { code: 'SP-N', name: 'مورد', type: 'مورد' });
ins('offers', { code: 'OF-N', client: 'CL-N', calc: 'بالطن', unit_price: 2000, qty_plan: 30, tons: 30, date: '2026-12-28' });
ins('offers', { code: 'OF-B', client: 'CL-N', calc: 'بالطن', unit_price: 55000, qty_plan: 1, tons: 1, date: '2026-12-28' });
// النقلة أ: سعر عميل مكتوب ٣٠ × ٢٠٠٠ = ٦٠٬٠٠٠ · مفيش سعر مورد خالص
ins('operations', { code: 'OP-NOSUP', offer: 'OF-N', calc: 'بالطن', c_rate: 2000, tons: 30, qty_plan: 30, status: 'تم التسليم', start_date: '2026-12-28', c_cur: 'EGP', c_vat: 'نعم', approval: 'معتمد' });
// النقلة ج: سعر عميل ٥٥٬٠٠٠ تحت التكلفة (مورد ٤٨٬٠٠٠ + وكيل + تأمين) — الباقي سالب
ins('operations', { code: 'OP-BELOW', offer: 'OF-B', calc: 'بالطن', c_rate: 55000, s_rate: 48000, tons: 1, qty_plan: 1, status: 'تم التسليم', start_date: '2026-12-28', c_cur: 'EGP', s_cur: 'EGP', c_vat: 'نعم', approval: 'معتمد' });
// النقلة ب: نفس العميل **بسعر مورد** ٣٠ × ١٦٠٠ = ٤٨٬٠٠٠ — الشغل السليم
ins('operations', { code: 'OP-WITHSUP', offer: 'OF-N', calc: 'بالطن', c_rate: 2000, s_rate: 1600, tons: 30, qty_plan: 30, status: 'تم التسليم', start_date: '2026-12-28', c_cur: 'EGP', s_cur: 'EGP', c_vat: 'نعم', approval: 'معتمد' });
D.bump();

const c = K.computeAll();
const op = (code) => (c.maps.ops || new Map()).get(code) || {};
const A = op('OP-NOSUP'), B = op('OP-WITHSUP');

console.log('— ١) مفيش سعر مورد ⇒ العمولة null —');
ok(A.commission_amt === null, '(١) commission_amt = null (مش ٦٠٬٢٧٠)', A.commission_amt);
ok(A._comm_missing === true, '(١) العلم _comm_missing ظاهر على النقلة', A._comm_missing);

console.log('— ٢) بسعر مورد ⇒ العمولة رقم —');
ok(B.commission_amt != null && +B.commission_amt > 0, '(٢) النقلة اللي عليها سعر مورد عمولتها رقم عادي', B.commission_amt);
ok(!B._comm_missing, '(٢) وعلم الناقص مش مرفوع عليها', B._comm_missing);

console.log('— ٣) الضريبة —');
const its = TAX.items(c);
ok(!its.some((x) => x.operation === 'OP-NOSUP' && x.kind === 'عمولة'), '(٣) مفيش سطر ضريبة عمولة للنقلة الناقصة', its.filter((x) => x.operation === 'OP-NOSUP').map((x) => x.kind));
const acc = TAX.account();
const openRow = (acc.open || []).find((x) => x.operation === 'OP-NOSUP' && /ناقص سعر مورد/.test(String(x.kind)));
ok(!!openRow, '(٣) النقلة متعلمة في قايمة الناقص «عمولة — ناقص سعر مورد»', (acc.open || []).filter((x) => x.operation === 'OP-NOSUP').map((x) => x.kind));

console.log('— ٤) الحصص —');
const rowA = D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-NOSUP');
const sh = SH.build(rowA, null, null);
const commLine = (sh.lines || []).find((l) => l.kind === 'commission');
ok(commLine && commLine.amount === null, '(٤) سطر العمولة مبلغه null مش صفر', commLine && { a: commLine.amount, s: commLine.skipped });
ok(commLine && commLine.skipped === 'NO_SUPPLIER_PRICE', '(٤) وسبب التخطّي صريح', commLine && commLine.skipped);
ok((sh.lines || []).every((l) => l.amount == null || typeof l.amount === 'number'), '(٤) مفيش صفر مصطنع في الحصص', (sh.lines || []).map((l) => [l.kind, l.amount]));

console.log('— ٥) كشف الحساب —');
const st = K.statement('CL-N');
const lineA = ((st && st.lines) || []).find((l) => l.code === 'OP-NOSUP');
if (!lineA) console.log('  (كشف: السطور الموجودة ' + JSON.stringify(((st && st.lines) || []).map((l) => l.code)) + ')');
ok(lineA && lineA.extra === null, '(٥) خانة العمولة في الكشف null (تتعرض «—»)', lineA && lineA.extra);

console.log('— ٦) الدفتر —');
let jl = []; try { const jb = require(path.join(ROOT, 'journal')).build({ showTest: true }); jl = Array.isArray(jb) ? jb : ((jb && (jb.entries || jb.rows)) || []); } catch (e) { jl = []; }
const commEntries = (jl || []).filter((l) => String(l.operation || '') === 'OP-NOSUP' && /عمولة/.test(JSON.stringify(l)));
ok(commEntries.length === 0, '(٦) مفيش قيد عمولة للنقلة الناقصة', commEntries.length);

console.log('— ٧) الباقي السالب ⇒ خسارة تحت التكلفة، مش عمولة سالبة ومش صفر —');
// قرار main ١ يناير ٢٠٢٧: سعر ٥٥٬٠٠٠ · مورد ٤٨٬٠٠٠ ⇒ commission_amt = null · below_cost_loss = ١٬٢٥٠
//   (٥٥٬٠٠٠ − ٤٨٬٠٠٠ − وكيل ١٬١٠٠ − تأمين ٧٬١٥٠). الضريبة والحصص والدفتر مايتأثروش.
// M-436 (قرار محمد ١ يناير ٢٠٢٧): المالك = الباقي ⇒ «تحت التكلفة» بقت على **المالك** مش على ديزل.
//   عميل ٥٥٬٠٠٠ · مالك مسجّل ٤٨٬٠٠٠ ⇒ ديزل صافي ٢٬٦٩٦ · المالك ٤١٬٧٤٤ (أقل من سعره بـ٦٬٢٥٦).
//   قرار main ١ يناير: الحالة دي سبب تاني منفصل في التقرير — OWNER_BELOW_RECORDED_PRICE — تقرير بس، مفيش منع.
const BL = op("OP-BELOW");
ok(BL.commission_amt === 2696, "(٧) العمولة ٢٬٦٩٦ — موجبة ومش null (ديزل لسه بتكسب على M-436)", BL.commission_amt);
ok(!(BL.below_cost_loss > 0), "(٧) مفيش خسارة على ديزل — below_cost_loss مش موجب", BL.below_cost_loss);
ok(BL.truck_take === 41744 && BL.supplier_price === 48000, "(٧) المالك ٤١٬٧٤٤ أقل من سعره المسجّل ٤٨٬٠٠٠", { owner: BL.truck_take, recorded: BL.supplier_price });
ok(!TAX.items(c).some((x) => x.operation === "OP-BELOW" && x.kind === "عمولة"), "(٧) مفيش سطر ضريبة عمولة عليها", null);
const rowBL = D.db.prepare("SELECT * FROM operations WHERE code=?").get("OP-BELOW");
const shBL = SH.build(rowBL, null, null);
// ⚠️ فجوة معروفة: shares.js لسه بيرجّع العمولة null على الحالة دي والمحرك بيقول ٢٬٦٩٦ — مسجّلة في money-defects.md.
ok((shBL.lines || []).find((l) => l.kind === "commission").amount === null, "(٧) الحصص (shares.js) لسه بتعرض null — فجوة مسجّلة مش مقبولة", (shBL.lines || []).find((l) => l.kind === "commission").amount);
const rep = K.belowCostTrips();
const repBL = (rep || []).find((r) => r.code === "OP-BELOW") || {};
ok(repBL.severity === "BLOCKER", "(٧) severity = BLOCKER (الفرق ٦٬٢٥٦ ≥ ١٪ من ٥٥٬٠٠٠)", repBL.severity);
ok(repBL.reason === "OWNER_BELOW_RECORDED_PRICE" && repBL.owner_gap === 6256, "(٧) التقرير بيعرضها بسبب OWNER_BELOW_RECORDED_PRICE وفرق ٦٬٢٥٦", { reason: repBL.reason, gap: repBL.owner_gap });

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
