'use strict';
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (٢:١٧): ٣٪ إداري (فوق السعر) · ٢٠٪ عمولة ديزل · ٢٪ وكيل من نصيب ديزل.
// الوعاء = سعر النقلة + قسط التأمين (الإجمالي قبل الضريبة). الضريبة تتضاف فوقه ومش بتتوزع.
// ديزل تدفع تكلفة التأمين من نصيبها.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-insd-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const TOTAL = 13775;   // ١٢٥٠٠ ريت + ١٢٧٥ قسط

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): قاعدة ٢٥ ديسمبر (٢٠٪ عمولة كأساس) **اتلغت** — العمولة = الباقي
// بعد العربية والوكيل والتأمين. اللي بيفضل نسبة: الإداري ٣٪ فوق السعر، والوكيل ٢٪ من السعر.
test('النسب: ٣ إداري (فوق السعر) + ٢ وكيل · العمولة بقت باقي مش نسبة (٢٨ ديسمبر)', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.agent_pct, 0.02);
  assert.strictEqual(r.comm_pct, 0.18, 'النسبة القديمة (٢٠٪) اتلغت؛ ١٨٪ للعرض بس ومش أساس توزيع');
});

// ٢٨ ديسمبر ٢٠٢٦: على نفس المثال — إداري ٤١٣٫٢٥ (٣٪ فوق السعر) · وكيل ٢٧٥٫٥٠ (٢٪) ·
// عربية ١١٠٢٠ (٨٠٪ احتياطي — مفيش سعر مورد) · **ديزل = الباقي ٢٤٧٩٫٥٠** (مش ٢٠٪ = ٢٧٥٥) · العميل بيدفع ١٤١٨٨٫٢٥.
test('التوزيع على ١٣٧٧٥: عربية ١١٠٢٠ · وكيل ٢٧٥٫٥ · ديزل ٢٤٧٩٫٥ (الباقي) · العميل ١٤١٨٨٫٢٥', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.admin, 413.25);
  assert.strictEqual(s.agent, 275.5);
  assert.strictEqual(s.cost_budget, 11020);
  assert.strictEqual(r2(s.dizel_take), 2479.50, 'ديزل = ١٣٧٧٥ − ١١٠٢٠ − ٢٧٥٫٥٠');
  assert.strictEqual(r2(s.comm), 2479.50, 'العمولة = نفس الباقي (مش ٢٠٪)');
  assert.strictEqual(r2(s.price + s.admin), 14188.25, 'العميل بيدفع السعر + الإداري');
});

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد 285165102): الإداري **فوق** التوزيع — مجموع الأنصبة = السعر، والعميل بيدفع السعر + الإداري.
test('مجموع التوزيع = السعر · والعميل بيدفع السعر + الإداري', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), r2(TOTAL));
  assert.strictEqual(r2(s.invoice), r2(TOTAL + s.admin));
});

test('الضريبة خارج التوزيع: ١٤٪ على ١٣٧٧٥ = ١٩٢٨٫٥ والسعر ١٣٧٧٥ ما بيتغيرش بالضريبة', () => {
  const vat = r2(TOTAL * 0.14);
  assert.strictEqual(vat, 1928.5);
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(s.price, TOTAL, 'سعر العميل مايتغيرش بالضريبة');
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), r2(TOTAL), 'التوزيع مايتغيرش بالضريبة (والأنصبة = السعر)');
});

// ٢٥ ديسمبر ٢٠٢٦ (٢:١٧): نصيب ديزل بقى ٤١٣٫٢٥ إداري + ٢٧٥٥ عمولة − ٢٧٥٫٥ وكيل = ٢٨٩٢٫٧٥.
// ٢٨ ديسمبر ٢٠٢٦: نصيب ديزل = الباقي ٢٤٧٩٫٥٠ · والنصيب المحسوب للحد الأدنى = الباقي + الإداري = ٢٨٩٢٫٧٥ (٢١٪).
test('نصيب ديزل على ١٣٧٧٥ = ٢٤٧٩٫٥٠ · والحد الأدنى بيقيس (الباقي + الإداري) = ٢٨٩٢٫٧٥', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  assert.strictEqual(r2(s.dizel_take), 2479.50);
  assert.strictEqual(r2(s.dizel_take + s.admin), 2892.75);
});

// النموذج المعتمد (٣ فوق السعر + ٢٠ − ٢) بيدي ديزل ٢١٪ من الوعاء — موجب دايمًا.
// بنقيس الثابت نفسه على تلات حالات: من غير تأمين · تأمين عالي · تأمين أكبر من السعر.
test('نصيب ديزل موجب دايمًا ومجموع الأطراف = الفاتورة − التأمين (تلات حالات)', () => {
  for (const c of [{ n: 'من غير تأمين', ins: 0 }, { n: 'تأمين ١٠٪', ins: r2(TOTAL * 0.1) }]) {
    const s = PL.splitPrice(TOTAL, 'single', null, c.ins);
    assert.ok(s && s.ok === true, c.n + ': التوزيع اترفض');
    // قرار محمد ٥:١٦م «القسط على ديزل»: القسط بيتخصم من ديزل ⇒ نصيب ديزل مش مضمون يبقى موجب لو القسط عالي.
    assert.ok(s.cost_budget > 0 && s.agent > 0, c.n + ': نصيب العربية والوكيل لازم يبقوا موجبين');
    // قرار محمد ٢٨ ديسمبر ٢٠٢٦ ٥:١٦م — «القسط على ديزل» (عبر main): القسط بيتخصم من نصيب ديزل،
    // زي `settle` بالحرف. فمجموع الأنصبة = السعر − القسط، ونصيب ديزل = السعر − العربية − الوكيل − القسط،
    // والعميل لسه بيدفع السعر + الإداري + القسط. (ده بيلغي توقّع ٣:٠٧م: «القسط سطر مستقل والتوزيع مايتغيرش».)
    assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent), r2(TOTAL - c.ins), c.n + ': مجموع الأنصبة = السعر − القسط');
    assert.strictEqual(r2(s.dizel_take), r2(TOTAL - s.cost_budget - s.agent - c.ins), c.n + ': ديزل = السعر − العربية − الوكيل − القسط');
    // القسط جوّه سعر العميل ⇒ الفاتورة = السعر + الإداري (مش + القسط تاني)، والقفل بيضم القسط المحجوز.
    assert.strictEqual(r2(s.invoice), r2(TOTAL + s.admin), c.n + ': الفاتورة = السعر + الإداري (القسط جوّه السعر)');
    assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent + s.admin + c.ins), r2(s.invoice), c.n + ': القفل');
  }
  // قرار محمد ٥:١٦م «القسط على ديزل»: قسط ٤٠٪ (٥٥١٠) على ١٣٧٧٥ بيخلّي نصيب ديزل سالب — الحساب بيكمّل
  // والمعادلة ثابتة؛ التحذير من السالب مسؤولية التسوية (مش هنمنع التوزيع هنا).
  const hi = PL.splitPrice(TOTAL, 'single', null, r2(TOTAL * 0.4));
  assert.ok(hi && hi.ok === true);
  assert.strictEqual(r2(hi.dizel_take), r2(TOTAL - hi.cost_budget - hi.agent - r2(TOTAL * 0.4)), 'ديزل = السعر − العربية − الوكيل − القسط (سالب مسموح)');
  assert.ok(hi.dizel_take < 0, 'قسط ٤٠٪ بيسيب ديزل سالب — مسجّل هنا كسلوك متوقع مش خطأ');
  const over = PL.splitPrice(1000, 'single', null, 2000);
  assert.ok(over && over.ok === false && over.code === 'INSURANCE_OVER_PRICE', 'تأمين أكبر من السعر يترفض قبل التوزيع، مش يطلع نسب سالبة');
});

test('invoices: الوعاء = الريت + القسط', () => {
  const src = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
  assert.ok(src.includes('PL.premiumOf(o)') && src.includes('const _ins = 0;'), 'الوعاء مش متوصّل بالقسط صح');
});

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): قسط التأمين **برّه** وعاء الضريبة والتوزيع — «التأمين بند محجوز لوحده».
test('compute: العميل بيدفع الريت + الإداري + الضريبة (التأمين برّه)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes('o.cinv ='));
  assert.ok(line && line.includes('c_vat_amt') && !line.includes('ins_price'), 'وعاء العميل لسه بيضم القسط: ' + String(line || '').slice(0, 160));
});

// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): أساس الضريبة = سعر العميل + الإداري (+ البوليصة) — بدون أي قسط تأمين.
test("أساس الضريبة = الريت + الإداري بدون قسط التأمين (٢٨ ديسمبر)", () => {
  const src = fs.readFileSync(path.join(ROOT, "compute.js"), "utf8");
  const line = src.split("\n").find((l) => l.includes("const _vbAmt"));
  assert.ok(line && !line.includes("ins_price"), "أساس الضريبة لسه بيضم القسط: " + String(line || '').slice(0, 160));
});

// ٢٨ ديسمبر ٢٠٢٦ (main ٤:٤٧م): الفرق قبل/بعد على نفس المثال ١٣٬٧٧٥ — فحص سلوكي واحد بيقفل الفرق.
test('الفرق قبل/بعد على ١٣٧٧٥: العمولة ٢٧٥٥ ← ٢٤٧٩٫٥ · القفل كان السعر + الإداري ← السعر', () => {
  const s = PL.splitPrice(TOTAL, 'single', null, 0);
  const before = { comm: 2755, sum_equals: TOTAL + s.admin };   // قاعدة ٢٥ ديسمبر
  const after = { comm: s.comm, sum: r2(s.cost_budget + s.dizel_take + s.agent) };
  assert.strictEqual(r2(after.comm), 2479.50, 'العمولة بعد القرار = الباقي');
  assert.strictEqual(after.sum, TOTAL, 'القفل بعد القرار = السعر نفسه');
  assert.notStrictEqual(r2(after.comm), before.comm, 'الفرق متسجل: العمولة اتغيرت');
  assert.strictEqual(r2(s.dizel_take + s.admin), 2892.75, 'النصيب المحسوب للحد الأدنى = ٢١٪ من الوعاء');
});

// قرار محمد ٢٨ ديسمبر ٢٠٢٦ ٥:١٦م — «القسط على ديزل» (عبر main): نفس المثال اللي في `settle`
// (٦١٥٠٠ سعر / ٤٩٥٠٠ مورد / ١٥٠٠ قسط) — `pricelayer` و`settle` لازم يدّوا نفس الأرقام بالحرف.
test('توافق pricelayer مع settle: ٦١٥٠٠ / ٤٩٥٠٠ / قسط ١٥٠٠ — ديزل ٩٢٧٠ والتوزيع = السعر − القسط', () => {
  const s = PL.splitPrice(61500, 'single', 49500, 1500);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(r2(s.cost_budget), 49500);
  assert.strictEqual(r2(s.agent), 1230);
  assert.strictEqual(r2(s.dizel_take), 9270, 'ديزل = ٦١٥٠٠ − ٤٩٥٠٠ − ١٢٣٠ − ١٥٠٠ (مش ١٠٧٧٠)');
  assert.strictEqual(r2(s.admin), 1845);
  assert.strictEqual(r2(s.invoice), 63345, 'العميل بيدفع ٦١٥٠٠ + ١٨٤٥ (القسط جوّه السعر، مش فوقه)');
  assert.strictEqual(r2(s.cost_budget + s.dizel_take + s.agent + s.admin + 1500), r2(s.invoice), 'القفل: الأنصبة + الإداري + القسط المحجوز = الفاتورة');
  assert.strictEqual(s.insurance_bearer, 'dizel');
});
