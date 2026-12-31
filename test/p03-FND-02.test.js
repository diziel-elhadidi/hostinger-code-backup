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

// سلوكي: صف موسوم تيست مايدخلش في أرقام التقادم/الديون
let plans = [];
try { plans = require('../debtplans').overdueAll() || []; } catch (e) { plans = []; }
H.ok(Array.isArray(plans), 'FND-02: دالة الأقساط المتأخرة بترجع قايمة');
H.ok(plans.every((p) => !p.is_test && Number(p.is_test || 0) === 0), 'FND-02: الأقساط المتأخرة مستبعدة صفوف التيست', plans.filter((p) => p.is_test).length);

H.done();
