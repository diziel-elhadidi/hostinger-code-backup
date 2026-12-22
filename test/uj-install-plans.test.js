'use strict';
// ============================================================================
// test/uj-install-plans.test.js — UJ-INSTALL (تقسيط العملاء + عقد الالتزام)
//   ١) خطة ٣ أقساط: المبالغ بتجمع للإجمالي بالظبط والتواريخ شهرية
//   ٢) سداد قسط بيكتب حدث فلوس installment_pay في money_events
//   ٣) القسط المتأخر بيتعلم ويتجمع في overdueOf ويأثر على exposureOf (حد الائتمان)
//   ٤) عقد الالتزام بيتولد من بيانات الخطة وبيتسجل إنه اتولد وامتى وبمين
//   ٥) سداد أكبر من المتبقي = خطأ، ومفيش حدث فلوس
//   node test/uj-install-plans.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
let NOW = '2026-12-22T09:00:00.000Z';
const D = {
  db, now: () => NOW, audit: () => {}, bump: () => {}, getRow: () => null, getSettings: () => ({}),
  tx: (fn) => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { try { db.exec('ROLLBACK'); } catch (e2) {} throw e; } },
};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', D);
db.exec('CREATE TABLE parties(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT, credit_limit REAL, balance REAL)');
db.prepare('INSERT INTO parties(code,name,credit_limit,balance) VALUES(?,?,?,?)').run('CL-1', 'شركة النور', 50000, 0);

let IN, MEV;
try { IN = require(process.env.DEBTPLANS_JS || '../debtplans'); } catch (e) { console.log('✗ تحميل debt_installments فشل: ' + e.message); process.exit(1); }
try { MEV = require('../moneyevents'); } catch (e) { MEV = null; }
if (MEV) MEV.ensure();
IN.ensure();

// ١) خطة ٣ أقساط
let plan = null;
try { plan = IN.createPlan({ party: 'CL-1', total: 1000, count: 3, start_date: '2026-11-01', provider: 'فاليو', fee_pct: 2.5 }, { username: 'acc1' }); } catch (e) { console.log('✗ إنشاء الخطة فشل: ' + e.message); process.exit(1); }
ok(plan && plan.installments.length === 3, '١) الخطة ٣ أقساط', plan ? String(plan.installments.length) : '-');
ok(plan && Math.abs(plan.installments.reduce((a, r) => a + r.amount, 0) - 1000) < 0.01, '١) مجموع الأقساط = الإجمالي', plan ? String(plan.installments.reduce((a, r) => a + r.amount, 0)) : '-');
ok(plan && plan.installments[0].due_date === '2026-11-01' && plan.installments[1].due_date === '2026-12-01' && plan.installments[2].due_date === '2027-01-01', '١) تواريخ الاستحقاق شهرية', plan ? plan.installments.map((r) => r.due_date).join(' | ') : '-');
ok(plan && plan.contract_at === null, '١) العقد لسه ما اتولدش');

// ٢) سداد القسط الأول
const before = MEV ? db.prepare("SELECT COUNT(*) c FROM money_events WHERE kind='installment_pay'").get().c : 0;
let afterPay = null;
try { afterPay = IN.pay(plan.code, 1, { amount: plan.installments[0].amount, ref: 'TRX-77' }, { username: 'acc1' }); } catch (e) { console.log('✗ السداد فشل: ' + e.message); process.exit(1); }
ok(afterPay && afterPay.installments[0].status === 'مسدد', '٢) القسط الأول بقى مسدد', afterPay ? afterPay.installments[0].status : '-');
ok(afterPay && Math.abs(afterPay.paid - plan.installments[0].amount) < 0.01, '٢) المدفوع اتسجل', afterPay ? String(afterPay.paid) : '-');
{ const n = MEV ? db.prepare("SELECT COUNT(*) c FROM money_events WHERE kind='installment_pay'").get().c : 0;
  ok(Number(n) === Number(before) + 1, '٢) money_events فيه حدث installment_pay', String(n));
  const ev = MEV ? db.prepare("SELECT * FROM money_events WHERE kind='installment_pay' ORDER BY id DESC LIMIT 1").get() : null;
  ok(!!ev && ev.amount === plan.installments[0].amount && /1/.test(String(ev.ref)), '٢) الحدث بالمبلغ والقسط الصح', ev ? JSON.stringify(ev).slice(0, 140) : 'مفيش'); }

// ٣) التأخر + الالتزام
NOW = '2026-12-22T09:00:00.000Z';
const marked = IN.refreshOverdue();
ok(marked >= 1, '٣) قسط متأخر اتعلّم', String(marked));
{ const od = IN.overdueOf('CL-1');
  ok(od.count >= 1 && od.amount > 0, '٣) المتأخر بيتجمع للعميل', JSON.stringify({ n: od.count, a: od.amount }));
  const exp = IN.exposureOf('CL-1');
  ok(Math.abs(exp - afterPay.left) < 0.01, '٣) الالتزام = المتبقي على الأقساط', String(exp) + ' vs ' + String(afterPay.left));
  ok(IN.overdueAll().length >= 1, '٣) المتأخر بيظهر في القايمة العامة (المديونيات)'); }

// ٤) عقد الالتزام
{ const c = IN.contract(plan.code, { username: 'acc1' });
  ok(/^CTR-/.test(String(c.ref)), '٤) رقم العقد اتولد', String(c.ref));
  ok(c.text.indexOf('شركة النور') >= 0 && c.text.indexOf('1,000') >= 0, '٤) العقد فيه اسم العميل والإجمالي');
  ok(c.text.split('\n').filter((l) => /\d{4}-\d{2}-\d{2} —/.test(l)).length === 3, '٤) العقد فيه الأقساط الثلاثة');
  const v = IN.view(plan.code);
  ok(!!v.contract_at && v.contract_by === 'acc1' && v.contract_ref === c.ref, '٤) اتسجل إن العقد اتولد وامتى وبمين', JSON.stringify({ at: v.contract_at, by: v.contract_by })); }

// ٥) سداد أكبر من المتبقي
{ const n0 = MEV ? db.prepare('SELECT COUNT(*) c FROM money_events').get().c : 0;
  let e = null; try { IN.pay(plan.code, 2, { amount: 999999 }, { username: 'acc1' }); } catch (x) { e = x; }
  ok(e && e.status === 400, '٥) مبلغ أكبر من المتبقي مرفوض', e ? e.message : 'عدّى!');
  const n1 = MEV ? db.prepare('SELECT COUNT(*) c FROM money_events').get().c : 0;
  ok(Number(n1) === Number(n0), '٥) المحاولة الفاشلة ما كتبتش حدث فلوس', String(n1 - n0)); }

// ٦) الربط في السيرفر + بوابة الائتمان
{ const fs = require('node:fs'); const path = require('node:path');
  const srv = fs.readFileSync(process.env.SERVER_JS || path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/const EXT_DEBT = optReq\('\.\/debtplans\.js'\)/.test(srv), '٦) الموديول متحمّل في server.js');
  ok(/p\[0\] === 'debt-plans' \? EXT_DEBT/.test(srv), '٦) /api/debt_installments موزّع');
  const cg = fs.readFileSync(path.join(__dirname, '..', 'credit-gate.js'), 'utf8');
  // ٢٢ ديسمبر ٢٠٢٦ (قرار محمد 2026-12-22 / أمر 046): الأقساط مابتمنعش أي عميل — credit-gate مابقاش بيقرا exposureOf
  ok(!/exposureOf/.test(cg), '٦) credit-gate مابقاش بيضم التزام الأقساط (مفيش ائتمان — أمر 046)');
  const col = fs.readFileSync(path.join(__dirname, '..', 'collect.js'), 'utf8');
  ok(/overdueOf/.test(col), '٦) التحصيل بيضم الأقساط المتأخرة'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
