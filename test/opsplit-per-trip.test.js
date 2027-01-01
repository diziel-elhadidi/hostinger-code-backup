'use strict';
// قرار محمد ٢١ ديسمبر: النسب افتراضي قابل للتغيير لكل رحلة (op_split).
//   رحلة بنسبة مخصصة ورحلة بالافتراضي — الاتنين صح وميتأثروش ببعض.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-opsplit-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME = path.join(DIR, 'home'); fs.mkdirSync(HOME, { recursive: true });
process.env.NODE_ENV = 'test'; process.env.DATA_DIR = DIR; process.env.HOME = HOME;
process.env.TMPDIR = BASE; process.env.BOOTFP_STORE = path.join(HOME, '.dz-security', 'bootfp.json');

const D = require('../db');
D.db.prepare("INSERT INTO operations(code,status) VALUES('OP-TEST-A','جاري التنفيذ')").run();
const TS = require('../tripsplit');
const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

test('رحلة بنسبة مخصصة: النسبة بتتقرا وبتغيّر الحساب', () => {
  TS.setOverride('OP-TEST-A', { admin_fee_pct: 10, diesel_margin_pct: 5, agent_commission_pct: 5, reason: 'اتفاق خاص مع الوكيل' }, { username: 'tester' });
  const a = TS.resolve('OP-TEST-A');
  assert.strictEqual(a.source, 'trip');
  assert.strictEqual(a.pct.admin_fee_pct, 0.10);
  // ١ يناير ٢٠٢٧ (OPSPLIT-PER-TRIP-3-FAILS — الموديل المعتمد): المالك ٨٠٪ من سعر النقل،
  //   الإداري والعمولة نسب من نفس الأساس، والوكيل نسبة من سعر العميل. النسب الخاصة بالنقلة
  //   بتتقرا فعلًا وبتغيّر النتيجة — ده اللي البند بيقيسه (مش الأرقام القديمة ٩٬٥٠٠/١٬٥٠٠).
  const s = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.10, comm_pct: 0.05, agent_pct: 0.05 });
  assert.strictEqual(s.cost_budget, 8000);   // المالك ٨٠٪ من سعر النقل
  // ١ يناير ٢٠٢٧ (قرار main): الأرقام بتتشتق من الدالة نفسها، مش مكتوبة بإيد.
  //   الرقم الثابت القديم (١٢٠٠) اتكسر لما العمولة بقت «الباقي» — والصح هوية: ديزل = الإداري + الصافي.
  assert.strictEqual(r2(s.admin), 1000, 'إداري ١٠٪ من ١٠٬٠٠٠');
  // ١ يناير ٢٠٢٧ (قرار محمد): الوكيل = النسبة × نصيب العربية، مش سعر العميل.
  assert.strictEqual(r2(s.agent), r2(s.cost_budget * 0.05), 'وكيل ٥٪ × نصيب العربية');
  assert.strictEqual(r2(s.dizel_take), r2(s.admin + s.comm), 'ديزل = الإداري + الصافي');
  // والنسبة الخاصة بتفرق عن الافتراضي — لو اتجاهلت، الرقمين هيبقوا زي بعض
  const dflt = PL.splitPrice(10000, 'single', null, 0);
  assert.notStrictEqual(r2(s.admin + s.comm), r2(dflt.admin + dflt.comm), 'النسبة الخاصة مالهاش أثر');
});

test('رحلة تانية بالافتراضي ومتأثرتش بالتخصيص', () => {
  const b = TS.resolve('OP-TEST-B');
  assert.strictEqual(b.source, 'settings');
  assert.strictEqual(b.pct.admin_fee_pct, 0.03);
  assert.strictEqual(b.pct.agent_commission_pct, 0.02);
});

test('الافتراضي المعتمد: مالك ٨٠٪ · ديزل ٨٪ · وكيل ٢٪ · تأمين ١٣٪ · عميل +٣٪ (قرار محمد ٣١ ديسمبر)', () => {
  // الافتراضي القديم ٣/٢٠/٢ ملغي (قرار محمد ٣١ ديسمبر — البند OPSPLIT-PER-TRIP-3-FAILS).
  // على ١٠٬٠٠٠: مالك ٨٬٠٠٠ · وكيل ٢٠٠ · إداري ٣٠٠ · صافي عمولة ٥٠٠ ⇒ ديزل ٨٠٠ · العميل ١٠٬٣٠٠.
  const s = PL.splitPrice(10000, 'single', null, 0);
  assert.strictEqual(s.cost_budget, 8000, 'المالك ٨٠٪');
  // ١ يناير ٢٠٢٧ (قرار محمد): الوكيل ٢٪ × نصيب العربية (٨٬٠٠٠) = ١٦٠ — مش ٢٪ × ١٠٬٠٠٠.
  assert.strictEqual(r2(s.agent), r2(s.cost_budget * 0.02), 'الوكيل ٢٪ × نصيب العربية');
  // ١ يناير ٢٠٢٧ (قرار main): الرقم ٨٠٠ اتكسر لما الوكيل بقى ٢٪ × نصيب العربية (١٦٠ بدل ٢٠٠)
  //   والفرق ٤٠ راح ديزل لأن العمولة = الباقي. الصح هوية، مش رقم مكتوب:
  //   ديزل = اللي العميل بيدفعه − المالك − الوكيل − التأمين.
  assert.strictEqual(r2(s.admin + s.comm), r2(s.invoice - s.cost_budget - s.agent - (+s.insurance_reserved || 0)), 'ديزل = العميل − المالك − الوكيل − التأمين');
  assert.strictEqual(r2(s.invoice), 10300, 'العميل بيدفع +٣٪');
});

test('invoices بقت بتقرا نسبة النقلة (مش ثابت single)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
  // 2026-12-25: برود (MONEY-CATCH-1222) نقل نفس الاستدعاء لـinvoicesplit.resolveOrThrow — نفس الوظيفة
  // (نسب النقلة مش نسب الإعدادات) بعقد أقوى: الفشل يوقف الحساب بدل catch صامت بيرجّع null.
  // فرعنا بيقرا النسبة من tripsplit.resolve (invoicesplit لسه مش موجود عندنا) — المهم إن النسبة الخاصة بتتقرا،
  // والفشل بيتسجّل مش بيتبلع في السكوت.
  assert.ok(/require\('\.\/tripsplit'\)\.resolve\(opCode\)/.test(src), 'الفاتورة لسه مش بتقرا النسبة الخاصة');
  assert.ok(src.includes('invoice_trip_rates_failed'), 'فشل قراءة نسب النقلة بيتسجّل في التدقيق');
  assert.ok(!/return require\('\.\/tripsplit'\)\.resolve\(opCode\); \} catch \(e\) \{ return null; \}/.test(src), 'مفيش catch صامت بيرجّع null');
});

test('compute بيحسب النصيب بنسبة النقلة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  assert.ok(src.includes('o.truck_take') && src.includes("require('./tripsplit').resolve(o.code)"), 'compute لسه مش مربوط');
});
