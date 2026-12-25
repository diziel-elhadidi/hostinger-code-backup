'use strict';
// قرار محمد ٢١ ديسمبر: فاتورة مورد واحدة للوكيل = نصيب العربية + الوكيل، وضريبتها مدخلات على إجمالي الفاتورة.
// تحديث ٢٥ ديسمبر (قرار 250146681): عمولة الوكيل بقت من نصيب ديزل، فخرجت من أساس فاتورة المورد.
// الأساس بقى نصيب العربية بس: ١٣٬٧٧٥ − ٦٨٨٫٧٥ (٥٪) = ١٣٬٠٨٦٫٢٥ بدل ١٣٬٣٦١٫٧٥.
// صافي الالتزام = ضريبة المخرجات − ضريبة المدخلات. ضريبة قسط التأمين سطر منفصل غير محسوب.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-tax-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME = path.join(DIR, 'home'); fs.mkdirSync(HOME, { recursive: true });
process.env.NODE_ENV = 'test'; process.env.DATA_DIR = DIR; process.env.HOME = HOME;
process.env.TMPDIR = BASE; process.env.BOOTFP_STORE = path.join(HOME, '.dz-security', 'bootfp.json');
const PL = require('../pricelayer');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

test('الأرقام: مورد ١٣٠٨٦٫٢٥ + ضريبة ١٨٣٢٫٠٨ = ١٤٩١٨٫٣٣ · مخرجات ١٩٢٨٫٥ · صافي ٩٦٫٤٢', () => {
  const s = PL.splitPrice(13775, 'single', null, 0);
  const base = r2(s.cost_budget);                      // نصيب العربية بس — الوكيل من نصيب ديزل
  assert.strictEqual(base, 13086.25);
  const inVat = r2(base * 0.14);
  assert.strictEqual(inVat, 1832.08);
  assert.strictEqual(r2(base + inVat), 14918.33);
  const outVat = r2(13775 * 0.14);
  assert.strictEqual(outVat, 1928.5);
  assert.strictEqual(r2(outVat - inVat), 96.42);
});

test('ضريبة المدخلات تُحسب فقط لو فاتورة المورد مؤكدة بضريبة (s_vat=نعم)', () => {
  const src0 = fs.readFileSync(path.join(ROOT, "compute.js"), "utf8");
  assert.ok(src0.includes("String(o.s_vat || '') === 'نعم'"), "المدخلات لازم تكون مشروطة بتأكيد ضريبة المورد");
  const srcM = fs.readFileSync(path.join(ROOT, "meta.js"), "utf8");
  assert.ok(/F\('s_vat'/.test(srcM), "مفيش خانة تأكيد ضريبة فاتورة المورد");
});

test('compute بيحسب أساس فاتورة المورد وضريبتها على النقلة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  assert.ok(src.includes('o.s_inv_base') && src.includes('o.s_vat_amt'), 'compute مش بيحسب ضريبة المدخلات');
  assert.ok(src.includes('o.s_inv_base = round2(_sp.cost_budget)') && !src.includes('_sp.cost_budget + _sp.agent'), 'الأساس لازم يكون نصيب العربية بس (الوكيل خرج ٢٥ ديسمبر)');
});

test('tax.js بيطلع مدخلات وصافي التزام، والتأمين سطر منفصل مش محسوب', () => {
  const src = fs.readFileSync(path.join(ROOT, 'tax.js'), 'utf8');
  assert.ok(src.includes('input_vat') && src.includes('net_due'), 'tax.js مش بيطلع المدخلات/الصافي');
  assert.ok(src.includes('ins_vat_counted: false'), 'ضريبة التأمين لازم تبقى غير محسوبة صريحة');
});

test('شاشة الضريبة بتعرض المدخلات والصافي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  assert.ok(src.includes('ضريبة المدخلات (فواتير الموردين)'), 'كارت المدخلات مش موجود');
  assert.ok(src.includes('صافي الالتزام = مخرجات − مدخلات'), 'كارت الصافي مش موجود');
  assert.ok(src.includes('ضريبة قسط التأمين (منفصلة'), 'سطر التأمين المنفصل مش موجود');
});

test('سجل الطرف فيه رقم ضريبي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
  assert.ok(/F\('tax_no','الرقم الضريبي'/.test(src), 'مفيش حقل الرقم الضريبي على الأطراف');
});
