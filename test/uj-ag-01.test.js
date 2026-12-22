'use strict';
// UJ-AG-01 — عمود «منه أقساط» في تقرير التقادم (سيرفر + شاشة).
const path = require('node:path'), os = require('node:os'), fs = require('node:fs');
let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const DIR = path.join(os.homedir(), '.dz-test-ag01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db'), K = require('../compute'), INST = require('../installments');

t('التقرير بيرجّع رقم الأقساط لكل عميل وإجمالي', () => {
  INST.ensure();
  const today = K.computeAll().today;
  const past = new Date(Date.parse(today + 'T00:00:00Z') - 10 * 864e5).toISOString().slice(0, 10);
  D.db.prepare("INSERT INTO parties(code,name,type,status,is_test) VALUES('AG-C1','عميل تقسيط','عميل مباشر','نشط','0.0')").run();
  D.db.prepare("INSERT INTO installment_plans(code,customer,status,cash_amount) VALUES('IP-AG1','AG-C1','active',10000)").run();
  D.db.prepare("INSERT INTO installment_schedule(plan,seq,due_date,amount,status) VALUES('IP-AG1',1,?,2000,'مستحق')").run(past);
  D.bump();   // computeAll متكاش على إصدار القاعدة
  const d = K.aging();
  const row = (d.rows || []).find(r => r.code === 'AG-C1');
  ok(row, 'العميل مش في التقرير');
  ok(Number(row.installments) === 2000, 'الأقساط مش محسوبة: ' + row.installments);
  ok(Number(row.installments_count) === 1, 'عدد الأقساط');
  ok(Number((d.totals || {}).installments) >= 2000, 'الإجمالي مش بيجمع الأقساط');
});

t('صف بإجمالي فواتير صفر وأقساط بس بيظهر (مش بيتخفي)', () => {
  const d = K.aging();
  const row = (d.rows || []).find(r => r.code === 'AG-C1');
  ok(row && Number(row.total) === 0 && Number(row.installments) > 0, 'الصف اتخفي أو الإجمالي مش صفر');
});

t('الشاشة فيها العمود والتلميح والإجمالي', () => {
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/\['inst', 'منه أقساط'\]/.test(app), 'العمود مش في الجدول');
  ok(/أقساط متأخرة من خطط التقسيط/.test(app), 'التلميح مش موجود');
  ok(/منه أقساط \(متأخرة\)/.test(app), 'الإجمالي مش في الكروت');
  ok(/k === 'inst' \? \(r\.installments/.test(app), 'التصدير مش بيطلع الأقساط');
});
console.log('\nuj-ag-01: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
