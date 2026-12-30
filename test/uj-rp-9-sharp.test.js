'use strict';
// test/uj-rp-9-sharp.test.js — UJ-RP-9: تقرير شهري مجمّع
// لوحة المبيعات بتجمع النقلات المنفّذة لكل موظف مبيعات: عدد، إيراد، هامش، عملاء، ونصيب من الإجمالي
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-rp9-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const K = require(path.join(ROOT, 'kpi'));
try { K.ensure(); } catch (e) { }
const DELIV = (K.cfg().delivered_statuses || ['تم التسليم'])[0];
stub('compute', { computeAll: () => ({ R: { operations: [
  { code: 'SLS6-1', status: DELIV, sales_emp_name: 'موظف أ', client_name: 'عميل أ', agreed_price: 5000, samt: 4000, delivery_date: '2026-11-10', start_date: '2026-11-10', margin: 1000 },
  { code: 'SLS6-2', status: DELIV, sales_emp_name: 'موظف أ', client_name: 'عميل ب', agreed_price: 3000, samt: 2000, delivery_date: '2026-11-11', start_date: '2026-11-11', margin: 1000 },
  { code: 'SLS6-3', status: 'ملغاة', sales_emp_name: 'موظف أ', client_name: 'عميل ج', agreed_price: 9000, samt: 1000, delivery_date: '2026-11-12', start_date: '2026-11-12', margin: 8000 },
  { code: 'SLS6-4', status: DELIV, sales_emp_name: 'موظف ب', client_name: 'عميل د', agreed_price: 2000, samt: 1500, delivery_date: '2026-11-13', start_date: '2026-11-13', margin: 500 }
] } }) });

ok('موديول المؤشرات فيه تقرير شهري', typeof K.report === 'function');
const r = K.report('2026-11');
ok('التقرير بيرجع الشهر والفترة', !!r && r.month === '2026-11' && !!r.period && !!r.period.from && !!r.period.to, r && r.month);
ok('فيه حجم العمل (نقلات/إيراد/هامش)', !!r && !!r.volume && typeof r.volume.ops === 'number' && typeof r.volume.revenue === 'number' && typeof r.volume.margin === 'number');
ok('فيه الجودة (الالتزام والعجز)', !!r && !!r.quality && !!r.quality.on_time && !!r.quality.deficit);
ok('فيه الطاقة الاستيعابية', !!r && !!r.capacity && typeof r.capacity.trucks === 'number');
ok('فيه المبيعات (إجماليات وصفوف)', !!r && !!r.sales && !!r.sales.totals && Array.isArray(r.sales.rows));
ok('فيه المهام', !!r && !!r.tasks && Array.isArray(r.tasks.rows));
ok('فيه العملاء والخطوط', !!r && r.clients !== undefined && r.routes !== undefined);
ok('فيه التنبيهات', !!r && Array.isArray(r.alerts));
const s = r.sales.rows.find((x) => x.name === 'موظف أ');
ok('تجميع المبيعات على الموظف جوّه التقرير', !!s && s.ops === 2, s && s.ops);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
