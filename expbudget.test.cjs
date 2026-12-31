'use strict';
// UJ-EXPS-5 — تيست سلوكي: ميزانية لكل قسم مقابل الفعلي، بأرقام.
const assert = require('node:assert');
const EB = require('./expbudget.js');

const budgets = [
  { dept: 'operations', period: '2026-12', amount: 10000 },
  { dept: 'sales',      period: '2026-12', amount: 5000  },
  { dept: 'operations', period: '2026-11', amount: 99999 },  // شهر تاني: مايتحسبش
];
const rows = [
  { date: '2026-12-03', amount: 7000, dept: 'operations', status: 'معتمد' },
  { date: '2026-12-09', amount: 5000, dept: 'operations', status: 'معتمد' },  // ⇒ 12000 على ميزانية 10000
  { date: '2026-12-10', amount: 4000, dept: 'operations', status: 'مرفوض' },  // مرفوض: مايتحسبش
  { date: '2026-12-11', amount: 3000, dept: 'operations', status: 'بانتظار الاعتماد' }, // مش معتمد: مايتحسبش
  { date: '2026-11-30', amount: 8000, dept: 'operations', status: 'معتمد' },  // شهر تاني: مايتحسبش
  { date: '2026-12-04', amount: 2000, dept: 'sales',      status: 'معتمد' },
];

const r = EB.compute(rows, budgets, { period: '2026-12' });
const ops = r.rows.find((x) => x.dept === 'operations');
const sal = r.rows.find((x) => x.dept === 'sales');

// (١) الفعلي = المعتمد في نفس الشهر بس
assert.strictEqual(ops.actual, 12000, 'المعتمد بس في نفس الشهر: 7000 + 5000');
assert.strictEqual(ops.planned, 10000);
assert.strictEqual(ops.over, true);
assert.strictEqual(ops.over_by, 2000, 'التجاوز ٢٠٠٠');

// (٢) قسم داخل الميزانية
assert.strictEqual(sal.actual, 2000);
assert.strictEqual(sal.remaining, 3000);
assert.strictEqual(sal.over, false);

// (٣) الإجماليات
assert.strictEqual(r.totals.planned, 15000);
assert.strictEqual(r.totals.actual, 14000);
assert.strictEqual(r.totals.remaining, 1000);

// (٤) قسم مالوش ميزانية لكن عليه مصروف معتمد ⇒ يظهر بـplanned=0 ومش «تجاوز»
const r2 = EB.compute([{ date: '2026-12-01', amount: 500, dept: 'it', status: 'معتمد' }], [], { period: '2026-12' });
assert.strictEqual(r2.rows[0].dept, 'it');
assert.strictEqual(r2.rows[0].planned, 0);
assert.strictEqual(r2.rows[0].over, false, 'قسم بلا ميزانية مش «تجاوز» — بيظهر للمعلومة بس');

// (٥) التحقق من المدخلات
assert.strictEqual(EB.validate({ dept: 'operations', period: '2026-12', amount: 10000 }).ok, true);
assert.strictEqual(EB.validate({ dept: 'nope', period: '2026-12', amount: 1 }).ok, false);
assert.strictEqual(EB.validate({ dept: 'operations', period: '12-2026', amount: 1 }).ok, false);
assert.strictEqual(EB.validate({ dept: 'operations', period: '2026-12', amount: -5 }).ok, false);

console.log('✓ UJ-EXPS-5: ميزانية/فعلي/تجاوز/إجماليات/تحقق — كل الحالات عدّت');

// ---- UJ-EXPS-6: ثابت / متغير ----
const bt = EB.byType([
  { date: '2026-12-01', amount: 3000, category: 'إيجار', status: 'معتمد' },
  { date: '2026-12-02', amount: 1500, category: 'وقود', status: 'معتمد' },
  { date: '2026-12-03', amount: 700,  category: 'فئة جديدة', status: 'معتمد' },   // غير مصنّفة ⇒ ظاهرة
  { date: '2026-12-04', amount: 999,  category: 'وقود', status: 'مرفوض' },        // مرفوض مايتحسبش
], { period: '2026-12' });
assert.strictEqual(bt.fixed, 3000);
assert.strictEqual(bt.variable, 1500);
assert.strictEqual(bt.unknown, 700);
assert.strictEqual(bt.total, 5200);
assert.deepStrictEqual(bt.unknown_categories, ['فئة جديدة']);
// تجاوز الخريطة من الإعدادات
assert.strictEqual(EB.typeOf('وقود', { 'وقود': 'fixed' }), 'fixed');
assert.strictEqual(EB.typeOf('وقود'), 'variable');

// ---- UJ-EXPS-10: تقرير شهري لكل قسم ----
const mo = EB.monthly([
  { date: '2026-12-03', amount: 12000, dept: 'operations', status: 'معتمد' },
  { date: '2026-11-03', amount: 4000,  dept: 'operations', status: 'معتمد' },
], [
  { dept: 'operations', period: '2026-12', amount: 10000 },
  { dept: 'operations', period: '2026-11', amount: 5000 },
], { months: 12 });
assert.strictEqual(mo[0].period, '2026-12', 'الأحدث الأول');
assert.strictEqual(mo[0].rows[0].actual, 12000);
assert.strictEqual(mo[0].rows[0].over, true);
assert.strictEqual(mo[1].period, '2026-11');
assert.strictEqual(mo[1].rows[0].actual, 4000);
assert.strictEqual(mo[1].rows[0].over, false);
console.log('✓ UJ-EXPS-6 + UJ-EXPS-10: تصنيف ثابت/متغير + تقرير شهري — كل الحالات عدّت');
