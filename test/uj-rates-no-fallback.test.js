'use strict';
// ============================================================================
// UJ-RATES-NO-FALLBACK — ممنوع افتراضي صامت في نسب الفلوس
//   ٢٢ ديسمبر ٢٠٢٦ (قرار محمد 220855224 + قاعدته الجديدة — عبر main):
//   النسب تُقرأ من الإعدادات المخزَّنة بس. لو ناقصة أو غير مقبولة → خطأ RATES_MISSING
//   باسم الإعداد الناقص، مش رقم افتراضي محدش شايفه.
//   والـlegacy fallback (sales_layer.admin_pct) اتشال خالص.
//   البذرة (ensureRatesSeeded) بتكتب قراره مرة واحدة في الإعدادات بسجل تدقيق:
//     single/consolidated: إداري ٣٪ · عمولة ٥٪ · وكيل ٣٪
//   node test/uj-rates-no-fallback.test.js
// ============================================================================
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-rates-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const D = require('../db');
const PL = require('../pricelayer');

const rawPricing = () => JSON.parse(D.db.prepare("SELECT v FROM settings WHERE k='pricing'").get().v);
const savePricing = (o) => D.setSetting('pricing', o, 'system');

test('١) البذرة كتبت النسب في الإعدادات المخزَّنة (مش في الكود)', () => {
  const p = rawPricing();
  assert.ok(p && p.sales_layer && p.sales_layer.cases && p.sales_layer.cases.single, 'cases.single موجود في الصف المخزَّن');
  const c = p.sales_layer.cases.single;
  assert.strictEqual(c.admin_pct, 0.03, 'إداري ٣٪ (قرار محمد 220855224)');
  assert.strictEqual(c.comm_pct, 0.05);
  assert.strictEqual(c.agent_pct, 0.03);
});

test('٢) ratesFor بيقرا من الإعدادات ويقول source=settings', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.source, 'settings');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.comm_pct, 0.05);
  assert.strictEqual(r.agent_pct, 0.03);
});

test('٣) تغيير الإعداد بيغيّر الحساب فورًا — الكود مش مصدر الرقم', () => {
  const p = rawPricing();
  p.sales_layer.cases.single.admin_pct = 0.10;
  savePricing(p);
  try {
    const s = PL.splitPrice(10000, 'single', 8000, 0);
    assert.strictEqual(s.admin, 1000, '١٠٪ من الإعدادات مش ٣٪ من الكود');
  } finally {
    const q = rawPricing(); q.sales_layer.cases.single.admin_pct = 0.03; savePricing(q);
  }
});

test('٤) مفيش نسب محفوظة → خطأ باسم الإعداد، مفيش افتراضي', () => {
  const p = rawPricing();
  delete p.sales_layer.cases;
  savePricing(p);
  let err = null;
  try { PL.ratesFor('single'); } catch (e) { err = e; }
  assert.ok(err, 'لازم يرمي');
  assert.strictEqual(err.code, 'RATES_MISSING');
  assert.ok(/pricing\.sales_layer\.cases/.test(err.message), 'الرسالة فيها اسم الإعداد: ' + err.message);
});

test('٥) الـlegacy fallback (sales_layer.admin_pct) اتشال — مش بيرجع 0.12', () => {
  const p = rawPricing();
  delete p.sales_layer.cases;
  p.sales_layer.admin_pct = 0.12;   // المفتاح القديم اللي كان بيعمل override صامت
  savePricing(p);
  let err = null;
  try { PL.ratesFor('single'); } catch (e) { err = e; }
  assert.ok(err && err.code === 'RATES_MISSING', 'المفتاح القديم مايتعاملش كافتراضي');
});

test('٦) قيمة غير مقبولة (٦٠٪) → خطأ، مش حساب برقم غريب', () => {
  const p = rawPricing();
  p.sales_layer.cases = { single: { admin_pct: 0.6, comm_pct: 0.05, agent_pct: 0.03 } };
  savePricing(p);
  let err = null;
  try { PL.ratesFor('single'); } catch (e) { err = e; }
  assert.ok(err && err.code === 'RATES_MISSING', 'الرفض بيشمل القيمة الغلط');
  assert.ok(/admin_pct/.test(err.message), 'الرسالة بتسمّي الحقل: ' + err.message);
});

test('٧) بعد ما نرجّع قراره، الحساب يرجع صح', () => {
  const p = rawPricing();
  p.sales_layer.cases = { single: { admin_pct: 0.03, comm_pct: 0.05, agent_pct: 0.03 }, consolidated: { admin_pct: 0.03, comm_pct: 0.05, agent_pct: 0.03 }, contract: { admin_pct: 0, comm_pct: 0, agent_pct: 0.02 } };
  savePricing(p);
  const s = PL.splitPrice(10000, 'single', 8000, 0);
  assert.strictEqual(s.admin, 300);
  assert.strictEqual(s.cost_budget, 8900);
});
