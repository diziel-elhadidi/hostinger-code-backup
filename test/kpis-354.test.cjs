'use strict';
// test/kpis-354.test.cjs — بند ٣٥٤: لوحة الـ٧ مؤشرات الشهرية، وكل مؤشر بتعريفه.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.KPI_DIR || path.join(__dirname, '..', '.testdata-kpi354');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
require('../invoices');
const K = require('../kpis');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const PER = '2026-12';

// نقلات الشهر: ٤ مسلَّمة (٢ في الميعاد، ٢ ليهم هامش)، وواحدة ملغاة، وواحدة تيست
// عروض تربط النقلة بالعميل (compute بياخد العميل من العرض)
try { db.prepare("INSERT INTO offers(code,client,status) VALUES('OF-K1','CL-K1','مقبول')").run(); } catch (e) {}
try { db.prepare("INSERT INTO offers(code,client,status) VALUES('OF-K2','CL-K2','مقبول')").run(); } catch (e) {}
const insOp = (code, o) => {
  const cols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const row = Object.assign({ code, status: 'تم التسليم', approval: 'معتمد', start_date: PER + '-05', delivery_date: PER + '-10', is_test: 0 }, o);
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
};
insOp('OP-K1', { offer: 'OF-K1', client: 'CL-K1', c_rate: 5000, s_rate: 4000, tons: 1, qty_plan: 1, calc: 'للنقلة', c_cur: 'جنيه', s_cur: 'جنيه', on_time: 'نعم' });
insOp('OP-K2', { offer: 'OF-K1', client: 'CL-K1', c_rate: 5000, s_rate: 4000, tons: 1, qty_plan: 1, calc: 'للنقلة', c_cur: 'جنيه', s_cur: 'جنيه', on_time: 'لا' });
insOp('OP-K3', { offer: 'OF-K2', client: 'CL-K2', c_rate: 5000, s_rate: 4000, tons: 1, qty_plan: 1, calc: 'للنقلة', c_cur: 'جنيه', s_cur: 'جنيه', on_time: 'نعم' });
insOp('OP-K4', { client: 'CL-K2', on_time: null });
insOp('OP-K5', { client: 'CL-K3', status: 'ملغاة', margin: 9999 });
insOp('OP-K6', { client: 'CL-K4', is_test: 1, margin: 500 });

// فواتير: واحدة متأخرة بمتبقي ٥٠٠، وواحدة مدفوعة كاملة
db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,due_date,total,status,is_test,created_at) VALUES('INV-K1','CL-K1','عميل','2026-10-01','2026-11-01',5000,'صادرة',0,?)").run(new Date().toISOString());
db.prepare("INSERT INTO invoice_payments(invoice_no,at,amount,currency) VALUES('INV-K1',?,4500,'جنيه')").run('2026-10-20T10:00:00Z');
// 2026-12-21: تاريخ الاستحقاق كان '2026-12-20' ثابت — وعدّى، فبقى متأخر فعلًا وخلّى المؤشر ١٥٠٠ بدل ٥٠٠.
// التاريخ بقى بعيد في المستقبل عشان يفضل معنى البند: «فاتورة لسه في ميعادها مش متأخرة». الكود سليم (بيقارن الاستحقاق بالنهاردة).
db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,due_date,total,status,is_test,created_at) VALUES('INV-K2','CL-K1','عميل','2026-12-01','2027-06-30',1000,'صادرة',0,?)").run(new Date().toISOString());

const out = K.compute(PER);
const g = (k) => out.kpis.find((x) => x.key === k);
ok(out.kpis.length === 7, 'سبعة مؤشرات بالظبط', String(out.kpis.length));
ok(out.kpis.every((x) => x.definition && x.definition.length > 10), 'كل مؤشر له تعريف مكتوب');
ok(g('trips_month').value === 4, 'نقلات الشهر = ٤ (الملغاة والتيست مش محسوبين)', String(g('trips_month').value));
ok(g('active_clients').value === 2, 'عملاء نشطين = ٢', String(g('active_clients').value));
ok(g('avg_margin').value === 1000, 'متوسط الهامش = ١٠٠٠ (٥٠٠٠ − ٤٠٠٠)', String(g('avg_margin').value));
ok(g('on_time_pct').value === 66.7, 'التسليم في الميعاد = ٦٦.٧٪ (٢ من ٣)', String(g('on_time_pct').value));
ok(g('dso_days').value === 19, 'متوسط التحصيل = ١٩ يوم (١ أكتوبر ← ٢٠ أكتوبر)', String(g('dso_days').value));
ok(g('overdue').value === 500, 'المتأخر = ٥٠٠ (٥٠٠٠ − ٤٥٠٠) والفواتير اللي لسه في ميعادها مش متأخرة', JSON.stringify(g('overdue')));
ok(g('trips_per_day').value > 0, 'نقلات/يوم محسوبة', String(g('trips_per_day').value));

// ---- الصلاحية ----
(async () => {
  const mk = (u) => { let sent = null; return { ctx: { req: { url: '/api/kpis' }, res: {}, p: ['kpis'], method: 'GET', u, send: (r, c, b) => { sent = { c, b }; }, forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) }, out: () => sent }; };
  let x = mk({ id: 9, username: 'sales1', role: 'sales' });
  let code = 0; try { await K.route(x.ctx); } catch (e) { code = e.status; }
  ok(code === 403, 'السيلز ممنوع من لوحة المؤشرات', String(code));
  x = mk({ id: 1, username: 'adm', role: 'admin' });
  await K.route(x.ctx);
  ok(x.out() && x.out().c === 200 && x.out().b.kpis.length === 7, 'الإدارة بتشوف اللوحة');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
