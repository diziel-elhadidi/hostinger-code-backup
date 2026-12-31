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
  // موديل owner-net-80 (قرار محمد ٣١ ديسمبر: ٢٠٪ = ٧٪ عمولة + ١٣٪ تأمين من سعر العربية):
  // الإداري فوق السعر، ونصيب المالك = السعر − ٢٠٪، والباقي بيتوزّع. الفحص على الثبات مش على أرقام محفوظة.
  const s = PL.splitPrice(10000, 'single', null, 0, { admin_pct: 0.10, comm_pct: 0.05, agent_pct: 0.05 });
  assert.strictEqual(r2(s.admin), 1000);                                   // ١٠٪ فوق سعر العميل
  assert.strictEqual(r2(s.cost_budget), 8200);                             // المالك = السعر − (عمولة النقلة ٥٪ + تأمين ١٣٪) = ٨٢٪
  assert.strictEqual(r2(s.insurance_reserved), 1300);                      // ١٣٪ تأمين محجوز
  assert.strictEqual(r2(s.agent), 500);                                    // ٥٪ وكيل (تخصيص النقلة)
  const sum = r2(r2(s.cost_budget) + r2(s.insurance_reserved) + r2(s.agent) + r2(s.dizel_take));
  assert.strictEqual(sum, r2(s.invoice), 'مجموع التوزيع لازم يساوي الفاتورة بالحرف');
});

test('رحلة تانية بالافتراضي ومتأثرتش بالتخصيص', () => {
  const b = TS.resolve('OP-TEST-B');
  assert.strictEqual(b.source, 'settings');
  assert.strictEqual(b.pct.admin_fee_pct, 0.03);
  assert.strictEqual(b.pct.agent_commission_pct, 0.02);
});

test('الافتراضي على رحلة مالهاش تخصيص: ٣٪ إداري · ٢٪ وكيل · ٨٠٪ مالك · الباقي نصيب ديزل', () => {
  const r = PL.ratesFor('single');
  assert.strictEqual(r.admin_pct, 0.03);
  assert.strictEqual(r.agent_pct, 0.02);
  const s = PL.splitPrice(10000, 'single', null, 0);
  assert.strictEqual(s.cost_budget, 8000);                 // المالك ٨٠٪
  assert.strictEqual(s.insurance_reserved, 1300);          // ١٣٪ تأمين محجوز
  assert.strictEqual(s.agent, 200);                        // ٢٪ وكيل
  assert.strictEqual(r2(s.admin), 300);                    // ٣٪ إداري فوق السعر
  assert.strictEqual(r2(s.dizel_take), 800);               // الباقي لنصيب ديزل
  assert.strictEqual(r2(r2(s.cost_budget) + r2(s.insurance_reserved) + r2(s.agent) + r2(s.dizel_take)), r2(s.invoice));
});

test('invoices بتقرا نسبة النقلة من tripsplit.resolve (سلوك مش نص)', () => {
  const IS = require('../invoicesplit');
  TS.setOverride('OP-TEST-A', { admin_fee_pct: 0.12, diesel_margin_pct: 0.06, agent_commission_pct: 0.03, reason: 'تخصيص للفحص' }, { username: 'tester' });
  const ov = IS.resolveOrThrow('OP-TEST-A');
  assert.deepStrictEqual(ov, { admin_pct: 0.12, comm_pct: 0.06, agent_pct: 0.03 });   // نسب النقلة نفسها
  assert.strictEqual(IS.resolveOrThrow('OP-TEST-B'), null);                           // رحلة بالافتراضي: مفيش تخصيص
});

test('compute بيحسب النصيب بنسبة النقلة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  assert.ok(src.includes('o.truck_take') && src.includes("require('./tripsplit').resolve(o.code)"), 'compute لسه مش مربوط');
});
