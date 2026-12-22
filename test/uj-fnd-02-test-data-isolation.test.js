'use strict';
// ============================================================================
// test/uj-fnd-02-test-data-isolation.test.js — FND-02
//   بيانات الاختبار على جداول الأقساط: خطة تيست (is_test=1) ممنوع تظهر في تقرير التقادم
//   ولا في التزام العميل ولا في دفتر اليومية — والمقارنة بمفتاح db.js الوحيد TEST_FILTER_SQL
//   (is_test بيتخزن '1.0' فـ =1 بتفشل).
//   node test/uj-fnd-02-test-data-isolation.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
let TESTENV = false;
const D = {
  db, now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({ install_ledger_mode: 'invoice_on_contract' }),
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
  TEST_FILTER_SQL: "CAST(ifnull(is_test,'0') AS INTEGER)=0",
  isTestEnv: () => TESTENV, testFilterOn: () => true, hasTestCol: () => true, noTest: () => '',
};
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('../db', D);
stub('../compute', {
  BASE: 'جنيه', curOf: (c) => c || 'جنيه', N: (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v,
  round2: (v) => Math.round((+v) * 100) / 100, blank: (v) => v == null || v === '',
  todayISO: () => '2026-12-22',
  computeAll: () => ({ R: { operations: [], offers: [], custody: [], ledger: [], tax_payments: [], expenses: [], parties: [] }, maps: { par: new Map([['CL-1', { name: 'شركة النور' }]]), ops: new Map() }, today: '2026-12-22' }),
  dropTest: (r) => r,
});

let IN, J;
try { IN = require(process.env.DEBTPLANS_JS || '../debtplans'); } catch (e) { console.log('✗ تحميل debtplans فشل: ' + e.message); process.exit(1); }
try { J = require(process.env.JOURNAL_JS || '../journal'); } catch (e) { console.log('✗ تحميل journal فشل: ' + e.message); process.exit(1); }

db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT)");
db.prepare("INSERT INTO parties(code,name) VALUES('CL-1','شركة النور')").run();
IN.ensure();

// ١) العمود موجود على الجداول التلاتة
{ const cols = (t) => db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
  for (const t of ['debt_plans', 'debt_installments', 'debt_invoices']) ok(cols(t).includes('is_test'), '١) ' + t + ' فيه عمود is_test'); }

// ٢) خطة من بيئة تيست بتتوسم ١ — وخطة من بيئة عادية بتتوسم ٠
const u = { username: 'acc1' };
TESTENV = true;
const pTest = IN.createPlan({ party: 'CL-1', total: 1000, count: 1, start_date: '2026-01-01' }, u);
TESTENV = false;
const pReal = IN.createPlan({ party: 'CL-1', total: 2000, count: 1, start_date: '2026-01-01' }, u);
{ const stamp = (code) => db.prepare('SELECT is_test FROM debt_plans WHERE code=?').get(code).is_test;
  ok(Number(stamp(pTest.code)) === 1, '٢) خطة بيئة التيست متوسمة ١', String(stamp(pTest.code)));
  ok(Number(stamp(pReal.code)) === 0, '٢) الخطة العادية متوسمة ٠', String(stamp(pReal.code)));
  const rows = db.prepare('SELECT is_test FROM debt_installments WHERE plan=?').all(pTest.code);
  ok(rows.length === 1 && Number(rows[0].is_test) === 1, '٢) أقساط خطة التيست متوسمة كمان'); }

// ٣) القسط المتأخر: خطة التيست ممنوعة تظهر
db.prepare("UPDATE debt_installments SET status='متأخر'").run();
{ const od = IN.overdueAll();
  ok(od.length === 1 && od[0].plan === pReal.code, '٣) overdueAll بيرجّع الخطة الحقيقية بس', JSON.stringify(od.map((x) => x.plan)));
  ok(IN.exposureOf('CL-1') === 2000, '٣) التزام العميل = ٢٠٠٠ مش ٣٠٠٠', String(IN.exposureOf('CL-1'))); }

// ٤) الدفتر: مفيش قيود من خطة التيست (بنسدد في الاتنين عشان يطلع قيد لكل واحدة)
{ IN.pay(pReal.code, 1, { amount: 500 }, u);
  TESTENV = true; IN.pay(pTest.code, 1, { amount: 500 }, u); TESTENV = false;
  const all = J.build({});
  const refs = all.map((e) => String(e.ref || '')).join(' ');
  ok(refs.indexOf(pReal.code) >= 0, '٤) قيود الخطة الحقيقية موجودة');
  ok(refs.indexOf(pTest.code) < 0, '٤) قيود خطة التيست مش في الدفتر', refs.slice(0, 80)); }

// ٥) على بيئة تيست الكل بيبان (الفلتر بيتقفل — زي db.js)
{ TESTENV = true;
  const od = IN.overdueAll();
  ok(od.length === 2, '٥) في بيئة تيست الفلتر بيتقفل والاتنين بيبانوا', String(od.length));
  TESTENV = false; }

// ٦) المقارنة بمفتاح db.js مش =1 (is_test ممكن يتخزن '1.0')
{ db.prepare("UPDATE debt_plans SET is_test='1.0' WHERE code=?").run(pTest.code);
  const od = IN.overdueAll();
  ok(od.length === 1 && od[0].plan === pReal.code, '٦) is_test = "1.0" بيتفلتر صح (مش =1)', JSON.stringify(od.map((x) => x.plan))); }

// ٧) المفتاح واحد في الملفين
{ const dir = path.join(__dirname, '..');
  for (const f of ['debtplans.js', 'journal.js']) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    ok(/TEST_FILTER_SQL/.test(src), '٧) ' + f + ' بيستخدم TEST_FILTER_SQL');
    ok(!/is_test\s*=\s*1/.test(src), '٧) ' + f + ' مابيقارنش بـ =1');
  } }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
