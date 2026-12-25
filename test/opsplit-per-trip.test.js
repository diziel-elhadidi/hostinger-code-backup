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
  const s = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.10, comm_pct: 0.05, agent_pct: 0.05 });
  assert.strictEqual(s.cost_budget, 9500);   // السعر − العمولة (الإداري فوق السعر، والوكيل من نصيب ديزل)
  assert.strictEqual(r2(s.admin + s.comm), 1500);
  assert.strictEqual(s.agent, 500);
});

test('رحلة تانية بالافتراضي ومتأثرتش بالتخصيص', () => {
  const b = TS.resolve('OP-TEST-B');
  assert.strictEqual(b.source, 'settings');
  assert.strictEqual(b.pct.admin_fee_pct, 0.03);
  assert.strictEqual(b.pct.agent_commission_pct, 0.02);
});

test('الافتراضي ٣/٢٠/٢ على رحلة مالهاش تخصيص (قرار ٢٥ ديسمبر ٢:١٧)', () => {
  const s = PL.splitPrice(10000, 'single', null, 0);
  assert.strictEqual(s.cost_budget, 8000);
  assert.strictEqual(s.agent, 200);
  assert.strictEqual(r2(s.admin + s.comm), 2300);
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
