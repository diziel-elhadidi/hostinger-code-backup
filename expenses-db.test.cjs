'use strict';
// اختبار طبقة التخزين للموديولات الثلاثة (نفس السائق: better-sqlite3 لو موجود، وإلا node:sqlite).
const assert = require('node:assert');
let mkDB;
try { const B = require('better-sqlite3'); mkDB = () => new B(':memory:'); }
catch (e) {
  const { DatabaseSync } = require('node:sqlite');
  mkDB = () => { const d = new DatabaseSync(':memory:'); return { exec: (q) => d.exec(q), prepare: (q) => { const st = d.prepare(q); return { run: (...a) => st.run(...a), get: (...a) => st.get(...a), all: (...a) => st.all(...a) }; } }; };
}
const EB = require('./expbudget.js'), EP = require('./exppay.js'), DC = require('./docchain.js');

// ---- UJ-EXPS-5: ميزانية تُحفظ وتتحدث (upsert) وتُقرأ ----
const db = mkDB();
assert.strictEqual(EB.upsert(db, { dept: 'operations', period: '2026-12', amount: 10000 }, { username: 'acc' }).ok, true);
assert.strictEqual(EB.upsert(db, { dept: 'operations', period: '2026-12', amount: 12000 }, { username: 'acc' }).ok, true, 'نفس القسم والشهر = تحديث مش تكرار');
assert.strictEqual(EB.listBudgets(db, '2026-12').length, 1);
assert.strictEqual(EB.listBudgets(db, '2026-12')[0].amount, 12000);
assert.strictEqual(EB.upsert(db, { dept: 'xx', period: '2026-12', amount: 1 }, {}).ok, false);

// ---- UJ-EXPS-7: دفعات تُحفظ وتتجمع وتمنع الزيادة ----
const exp = { code: 'EX-1', amount: 5000, status: 'معتمد' };
assert.strictEqual(EP.addPayment(db, exp, { amount: 2000, date: '2026-12-05', method: 'تحويل' }, { username: 'acc' }).ok, true);
let r = EP.addPayment(db, exp, { amount: 3000, date: '2026-12-20', method: 'كاش' }, { username: 'acc' });
assert.strictEqual(r.ok, true);
assert.strictEqual(r.state.paid, 5000);
assert.strictEqual(r.state.status, 'مصروف');
assert.strictEqual(EP.addPayment(db, exp, { amount: 100, date: '2026-12-21', method: 'كاش' }, {}).ok, false, 'زيادة على المتبقي تترفض');
assert.strictEqual(EP.listOf(db, 'EX-1').length, 2);

// ---- UJ-PAY-04-2: سلسلة تسليمات تُحفظ وتُقرأ ----
assert.strictEqual(DC.addHandoff(db, 'OP-1', 'bol', { to: 'driver', at: '2026-12-01T09:00' }, { username: 'ops' }, 'office').ok, true);
r = DC.addHandoff(db, 'OP-1', 'bol', { to: 'client', at: '2026-12-02T17:00' }, { username: 'ops' }, 'office');
assert.strictEqual(r.ok, true);
assert.strictEqual(r.holder, 'client');
assert.strictEqual(DC.addHandoff(db, 'OP-1', 'bol', { to: 'client', at: '2026-12-03T08:00' }, {}, 'office').ok, false, 'نفس الحائز يترفض');
assert.strictEqual(DC.chainOk(DC.listOf(db, 'OP-1', 'bol'), 'office').ok, true);
assert.strictEqual(DC.listOf(db, 'OP-1', 'bol').length, 2);

console.log('✓ طبقة التخزين: ميزانية upsert · دفعات جزئية/كاملة · سلسلة مستند — كل الحالات عدّت');
