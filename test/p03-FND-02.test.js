'use strict';
// FND-02 — وسم is_test على كل الكيانات (عروض/أقساط/مشاريع/عهد) مش على operations بس.
const DIR = require('./_drill').mk('p03fnd02-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03fnd02');
const D = H.D;

const tables = ['parties', 'drivers', 'trucks', 'offers', 'operations', 'ledger', 'expenses', 'custody', 'debt_plans', 'debt_installments', 'projects'];
let missing = [];
for (const t of tables) {
  let has = false;
  try { has = D.db.prepare('PRAGMA table_info("' + t + '")').all().some((r) => r.name === 'is_test'); } catch (e) { has = false; }
  if (!has) missing.push(t);
}
H.ok(missing.length === 0, 'FND-02: عمود is_test موجود على كل الكيانات', missing.join(','));

// سلوكي: قسطين متأخرين — واحد حقيقي وواحد موسوم تيست — والأرقام لازم تشوف الحقيقي بس
H.ins('debt_plans', { code: 'P03-REAL', party: 'C-P03-REAL', total: 1000, count: 1, currency: 'جنيه', start_date: '2026-01-01', status: 'نشط', is_test: 0 });
H.ins('debt_installments', { plan: 'P03-REAL', seq: 1, due_date: '2026-01-01', amount: 1000, status: 'متأخر', paid_amount: 0, is_test: 0 });
H.ins('debt_plans', { code: 'P03-TEST', party: 'C-P03-TEST', total: 700, count: 1, currency: 'جنيه', start_date: '2026-01-01', status: 'نشط', is_test: 1 });
H.ins('debt_installments', { plan: 'P03-TEST', seq: 1, due_date: '2026-01-01', amount: 700, status: 'متأخر', paid_amount: 0, is_test: 1 });
const plans = require('../debtplans').overdueAll() || [];
H.ok(plans.some((p) => p.plan === 'P03-REAL'), 'FND-02: القسط المتأخر الحقيقي ظاهر في التقادم (الزرع وصل فعلاً)', plans.map((p) => p.plan).join(','));
H.ok(!plans.some((p) => p.plan === 'P03-TEST'), 'FND-02: القسط الموسوم تيست مستبعد من التقادم', plans.map((p) => p.plan).join(','));

H.done();
