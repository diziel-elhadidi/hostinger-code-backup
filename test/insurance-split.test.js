'use strict';
// قرار محمد ٢١ ديسمبر — الشكل النهائي:
//   العميل بيشوف سعر رحلة واحد (الريت). القسط مدفون جوه الريت وبيتخصم منه قبل التوزيع.
//   الوعاء = الريت − القسط → ٨٧/٨/٥ عليه. والتأمين على ديزل (تشتريه ١١٠٠ وتبيعه ١٢٧٥ جوّه الريت).
//   لو الريت أقل من القسط → رفض واضح.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });
const DIR = fs.mkdtempSync(path.join(BASE, 'dz-test-insc-'));
fs.writeFileSync(path.join(DIR, '.drill'), '1');
const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = DIR;
process.env.HOME = HOME_DIR;
process.env.TMPDIR = BASE;
process.env.BOOTFP_STORE = path.join(HOME_DIR, '.dz-security', 'bootfp.json');

const PL = require('../pricelayer');
const INV = require('../invoices');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

test('ريت ١٣٧٧٥ وقسط ١٢٧٥ → الوعاء ١٢٥٠٠ والتوزيع ١٠٨٧٥/٦٢٥/١٠٠٠', () => {
  const s = PL.splitPrice(13775, 'single', null, 1275);
  assert.strictEqual(s.ok, true);
  assert.strictEqual(s.insurance, 1275);
  assert.strictEqual(s.base, 12500);
  assert.strictEqual(s.admin, 375);
  assert.strictEqual(s.comm, 625);
  assert.strictEqual(r2(s.admin + s.comm), 1000);   // ديزل ٨٪
  assert.strictEqual(s.agent, 625);                  // وكيل ٥٪
  assert.strictEqual(s.cost_budget, 10875);          // العربية ٨٧٪
  assert.strictEqual(r2(s.admin + s.comm + 175), 1175);  // + هامش التأمين (١٢٧٥−١١٠٠)
});

test('فاتورة العميل سطر واحد بس — مفيش سطر تأمين منفصل', () => {
  const o = { c_rate: 13775, client_price: 13775, qty_plan: 1, ins_price: 1275, ins_company: 'مصر للتأمين', declared_value: 850000, c_cur: 'جنيه' };
  const r = INV.linesFor(o);
  const ins = (r.lines || []).filter((l) => String(l.description).includes('تأمين'));
  assert.strictEqual(ins.length, 0, 'لسه فيه سطر تأمين على فاتورة العميل');
  const nawlon = r.lines.find((l) => l.description === 'نولون النقل');
  assert.strictEqual(nawlon.line_total, 13775, 'الريت لازم يفضل زي ما المستخدم كتبه');
  const adminAmt = r2(13775 * PL.adminPct());
  assert.strictEqual(r.subtotal, r2(13775 + adminAmt));
});

test('الريت أقل من القسط = رفض واضح', () => {
  const g = PL.insuranceGuard({ ins_price: 1275, ins_cost: 1100 }, 1000);
  assert.strictEqual(g.ok, false);
  assert.strictEqual(g.code, 'INSURANCE_OVER_PRICE');
  const s = PL.splitPrice(1000, 'single', null, 1275);
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.code, 'INSURANCE_OVER_PRICE');
});

test('بدون قسط: الوعاء = الريت، ومفيش خصم', () => {
  const s = PL.splitPrice(12500, 'single', null, 0);
  assert.strictEqual(s.base, 12500);
  assert.strictEqual(s.cost_budget, 10875);
  assert.strictEqual(PL.premiumOf({}), 0);
});

test('compute.js: cinv مابيضيفش ins_price (القسط مدفون)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  const line = src.split('\n').find((l) => l.includes('o.cinv ='));
  assert.ok(line && !line.includes('ins_price'), 'cinv رجع يضيف القسط على الفاتورة');
});

test('invoices.js: التوزيع بيتاخد بالقسط (الوعاء = الريت − القسط)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'invoices.js'), 'utf8');
  assert.ok(src.includes('PL.premiumOf(o)'), 'invoices.js مش موصّل بقسط التأمين');
});

test('تنبيه القسط بيظهر بالأرقام على توزيع النقلة', () => {
  const TS = require('../tripsplit');
  const r = TS.linesFor('OP-TEST-1', 13775, 1275);
  assert.ok(r.warn && r.warn.includes('1275') && r.warn.includes('12500'), 'نص التنبيه ناقص: ' + r.warn);
  const r0 = TS.linesFor('OP-TEST-1', 13775, 0);
  assert.strictEqual(r0.warn, '', 'مفيش تنبيه لما مفيش قسط');
});

test('خانة الريت فيها تنبيه دائم إن القسط بيتخصم قبل التوزيع', () => {
  const src = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
  const m = src.match(/F\('c_rate','نولون العميل للوحدة'[\s\S]{0,400}?hint:'([^']+)'/);
  assert.ok(m, 'مفيش hint على خانة الريت');
  assert.ok(m[1].includes('قسط تأمين') && m[1].includes('قبل التوزيع'), 'التنبيه مش واضح: ' + m[1]);
});
