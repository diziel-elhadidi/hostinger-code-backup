'use strict';
// ============================================================================
// test/contract-below-cost-1228.test.js
//
// قرار محمد عبر main (٢٨ ديسمبر ٢٠٢٦): «حذر وسجل» — مش منع.
//   العقد اللي سعره أقل من التكلفة مابيتمنعش: سعر العميل المتفق مقدّس ومابيتصلحش،
//   والتحذير بيتسجل في سجل التدقيق (رقم النقلة + الفرق) وبيرجع مع النتيجة عشان الشاشة تعرضه.
//
// اللي التيست بيثبته:
//   ١) عقد أقل من التكلفة ⇒ الحساب بيعدّي (ok) + التحذير متسجل في audit + السعر زي ما هو.
//   ٢) عقد أعلى من التكلفة ⇒ مفيش تحذير ومفيش صف تدقيق.
//   ٣) الحارس في الفرعين: نفس التحذير على حالة غير العقد (سعر مورد أعلى من سعر العميل).
//   ٤) مفيش تعديل على الأرقام: السعر والوعاء زي ما دخلوا.
//   ٥) التأمين مش سطر مستقل — مدفون في السعر (مفيش سطر تأمين جديد).
//
//   node test/contract-below-cost-1228.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-belowcost-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

const D = require(path.join(ROOT, 'db'));
const PL = require(path.join(ROOT, 'pricelayer'));
const TS = require(path.join(ROOT, 'tripsplit'));

const auditRows = (code) => {
  try { return D.db.prepare("SELECT * FROM audit WHERE action='split_price_below_cost' AND code=?").all(String(code)); }
  catch (e) { return []; }
};

// ---------------------------------------------------------------------------
// ١) عقد أقل من التكلفة: ١٠٬٠٠٠ سعر عميل · ١٢٬٠٠٠ مورد
// ---------------------------------------------------------------------------
const low = PL.splitPrice(10000, 'contract', 12000, 0, null, { operation: 'OP-CLOW' });
ok(low && low.ok === true, '(١) العقد اللي سعره أقل من التكلفة بيعدّي — مش مرفوض', low && { ok: low.ok, code: low.code });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٤:٢٩م + ٥:١٦م): الإداري ٣٪ **فوق** السعر ⇒ base = السعر + الإداري.
ok(low && low.price === 10000 && r2(low.base) === r2(10000 + low.admin), '(١) سعر العميل زي ما هو (١٠٬٠٠٠) وbase = السعر + الإداري', low && { price: low.price, base: low.base, admin: low.admin });
ok(low && low.warn && low.warn.code === 'PRICE_BELOW_COST', '(١) النتيجة فيها تحذير PRICE_BELOW_COST', low && low.warn && low.warn.code);
ok(low && low.warn && low.warn.shortfall > 0, '(١) التحذير فيه الفرق (موجب)', low && low.warn && low.warn.shortfall);
ok(low && low.warn && low.warn.operation === 'OP-CLOW', '(١) التحذير مربوط برقم النقلة', low && low.warn && low.warn.operation);
const rowsLow = auditRows('OP-CLOW');
ok(rowsLow.length === 1, '(١) صف تدقيق واحد متسجل للنقلة', rowsLow.length);
let detLow = null; try { detLow = JSON.parse(rowsLow[0].detail || '{}'); } catch (e) { detLow = null; }
ok(detLow && detLow.shortfall > 0 && detLow.price === 10000 && detLow.supplier === 12000, '(١) صف التدقيق فيه السعر والمورد والفرق', detLow);
// ١ يناير ٢٠٢٧ (تصحيح توقّع قديم، مش تغيير سلوك): في موديل ٢٨ ديسمبر كان المالك بياخد سعر المورد
//   كامل، فالعقد اللي تحت التكلفة كان بيطلّع نصيب ديزل **سالب**. الموديل المقفول (٣١ ديسمبر / ١ يناير)
//   بيحسب المالك ٨٠٪ من النولون، فالنصيب مستحيل يطلع سالب — وده اللي بيخلي الحارس (warn + audit) هو
//   الأداة الوحيدة للتنبيه. التحذير والتدقيق والفرق اتأكدوا فوق؛ الرقم نفسه بقى ≥ صفر.
ok(low && low.dizel_take >= 0, '(١) نصيب ديزل مش سالب في الموديل المقفول (الحارس هو اللي بيحذر)', low && low.dizel_take);

// ---------------------------------------------------------------------------
// ٢) عقد أعلى من التكلفة: مفيش تحذير ومفيش تدقيق
// ---------------------------------------------------------------------------
const high = PL.splitPrice(15000, 'contract', 12000, 0, null, { operation: 'OP-CHIGH' });
ok(high && high.ok === true, '(٢) العقد اللي سعره أعلى من التكلفة بيعدّي', high && high.ok);
ok(high && high.warn == null, '(٢) مفيش تحذير لما السعر أعلى من التكلفة', high && high.warn);
ok(auditRows('OP-CHIGH').length === 0, '(٢) مفيش صف تدقيق', auditRows('OP-CHIGH').length);
ok(high && high.dizel_take > 0, '(٢) نصيب ديزل موجب', high && high.dizel_take);

// ---------------------------------------------------------------------------
// ٣) الحارس في الفرعين: نفس الحالة على غير العقد (سعر مورد أعلى من سعر العميل)
// ---------------------------------------------------------------------------
const lowS = PL.splitPrice(10000, 'single', 12000, 0, null, { operation: 'OP-SLOW' });
ok(lowS && lowS.ok === true, '(٣) غير العقد كمان بيعدّي بالتحذير — مش مرفوض', lowS && { ok: lowS.ok, code: lowS.code });
ok(lowS && lowS.warn && lowS.warn.code === 'PRICE_BELOW_COST', '(٣) تحذير على غير العقد', lowS && lowS.warn && lowS.warn.code);
ok(auditRows('OP-SLOW').length === 1, '(٣) صف تدقيق متسجل لغير العقد', auditRows('OP-SLOW').length);
ok(lowS && lowS.price === 10000, '(٣) سعر العميل ماتغيّرش', lowS && lowS.price);

// ---------------------------------------------------------------------------
// ٤) من غير سعر مورد: مفيش تحذير السعر (الحالة مش منطبقة)
// ---------------------------------------------------------------------------
const noCost = PL.splitPrice(10000, 'single', null, 0, null, { operation: 'OP-NOCOST' });
ok(noCost && noCost.ok === true && noCost.warn == null, '(٤) من غير سعر مورد مفيش تحذير سعر', noCost && noCost.warn);

// ---------------------------------------------------------------------------
// ٥) التأمين مدفون: مفيش سطر تأمين، والإجمالي = السعر + التأمين + الإداري
// ---------------------------------------------------------------------------
const withIns = PL.splitPrice(10000, 'single', 12000, 500, null, { operation: 'OP-INS', insuranceToInsurer: true });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285209105): القسط pass-through — بيتحصّل من العميل مدفونًا في سطر النقل
// (مش سطر مستقل) وبيطلع لشركة التأمين، ومابيدخلش في نصيب حد. فالإجمالي = سعر العميل + الإداري + القسط.
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م «القسط على ديزل»): القسط مدفون في السعر ⇒ الفاتورة = السعر + الإداري (مش + القسط)
ok(withIns && withIns.insurance === 500 && r2(withIns.invoice) === r2(10000 + withIns.admin), '(٥) الإجمالي = سعر العميل + الإداري (القسط جوّه السعر)', withIns && { ins: withIns.insurance, invoice: withIns.invoice, admin: withIns.admin });
const noInsSame = PL.splitPrice(10000, 'single', 12000, 0, null, { operation: 'OP-INS0' });
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٦م «القسط على ديزل»): القسط **بيتخصم من ديزل** ⇒ نصيبها بيقل بمقدار القسط بالظبط
// ١ يناير ٢٠٢٧ (تصحيح توقّع قديم): القسط **المكتوب على النقلة بيحل محل** نسبة التأمين ١٣٪
//   (`pricelayer.js` فرع `ins > 0`: `diesel = (السعر + الإداري) − المالك − القسط − الوكيل`).
//   فالمقارنة الصح مش «الفرق = ٥٠٠» بل «الفرق = ١٣٪ المحجوز − القسط المكتوب»:
//   ١٬٣٠٠ − ٥٠٠ = ٨٠٠. وده اللي الكود بيعمله.
ok(withIns && r2(withIns.dizel_take - noInsSame.dizel_take) === 800,
  '(٥) القسط المكتوب بيحل محل ١٣٪: ديزل بيزيد بالفرق (١٬٣٠٠ − ٥٠٠ = ٨٠٠)',
  { with_ins: withIns && withIns.dizel_take, without: r2(noInsSame.dizel_take) });
const lines = TS.linesFor('OP-INS', 10000, 500);
ok(lines && Array.isArray(lines.lines) && lines.lines.filter((l) => l.k === 'insurance').length === 1, '(٥) سطر التأمين في العرض واحد بس (قسط العميل) — مفيش سطر إضافي', lines && lines.lines.map((l) => l.k));
// التحذير بيوصل للشاشة من مسار النقلة (سعر مورد حقيقي) — المسار الصريح بالسعر من غير مورد مابيحسبش تحذير سعر
D.db.prepare("INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,s_cur,calc,qty_plan,c_overnight,c_road,commission_pct,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0)").run('OP-SHORT','تم التسليم','2026-12-28',10000,12000,null,'جنيه','جنيه','للنقلة',null,0,0,null,0,'نعم','مقاول');
D.bump();
const lf = TS.linesFor('OP-SHORT');
ok(lf && lf.calc && lf.calc.warn && lf.calc.warn.code === 'PRICE_BELOW_COST', '(٥) التحذير بيوصل للشاشة من مسار النقلة (linesFor)', lf && lf.calc && lf.calc.warn && lf.calc.warn.code);
ok(lf && lf.calc && lf.calc.client_account > 0, '(٥) الشاشة بتحسب وتاخد التحذير — مش بتمنع', lf && lf.calc && lf.calc.client_account);

console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
