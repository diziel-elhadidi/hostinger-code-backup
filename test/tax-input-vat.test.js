'use strict';
// قرار محمد ٢١ ديسمبر: فاتورة مورد واحدة للوكيل = نصيب العربية + الوكيل، وضريبتها مدخلات على إجمالي الفاتورة.
// صافي الالتزام = ضريبة المخرجات − ضريبة المدخلات. ضريبة قسط التأمين سطر منفصل غير محسوب.
// ٢٢ ديسمبر ٢٠٢٦ (قرار محمد 220855224 — عبر main): الافتراضي بقى إداري ٣٪ · عمولة ٥٪ · وكيل ٣٪
//   (كان ١٢٪ من كوميت f4e7eb7c). الأرقام تحت اتحدّثت على القرار الجديد، والحساب نفسه ما اتغيّرش:
//   13,775 → إداري 413.25 · عمولة 688.75 · وكيل 413.25 · نصيب العربية 12,259.75
//   أساس فاتورة المورد = 12,259.75 + 413.25 = 12,673 · ضريبة مدخلات 14٪ = 1,774.22 · مخرجات 1,928.50 · صافي 154.28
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

test('الأرقام: مورد ١٢٦٧٣ + ضريبة ١٧٧٤٫٢٢ = ١٤٤٤٧٫٢٢ · مخرجات ١٩٢٨٫٥ · صافي ١٥٤٫٢٨', () => {
  const s = PL.splitPrice(13775, 'single', null, 0);
  const base = r2(s.cost_budget + s.agent);            // نصيب العربية + الوكيل
  assert.strictEqual(base, 12673);
  const inVat = r2(base * 0.14);
  assert.strictEqual(inVat, 1774.22);                  // ١٢٦٧٣ × ١٤٪ = ١٧٧٤٫٢٢
  assert.strictEqual(r2(base + inVat), 14447.22);
  const outVat = r2(13775 * 0.14);
  assert.strictEqual(outVat, 1928.5);
  assert.strictEqual(r2(outVat - inVat), 154.28);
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
  assert.ok(src.includes('_sp.cost_budget + _sp.agent'), 'الأساس لازم يكون نصيب العربية + الوكيل');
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
