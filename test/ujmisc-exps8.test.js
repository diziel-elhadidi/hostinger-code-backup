'use strict';
// test/ujmisc-exps8.test.js — UJ-EXPS-8: مصروف واحد على أكتر من نقلة.
//   node test/ujmisc-exps8.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, l) => { try { fn(); ok(false, l, 'مافشلش'); } catch (e) { ok(re.test(String(e.message)), l, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-exps8');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const EX = require('../expsplit');
const acc = { username: 'acc1', name: 'محاسب', role: 'accountant' };
const sales = { username: 'sl1', name: 'سيلز', role: 'sales' };

const insExp = D.db.prepare('INSERT INTO expenses(code,date,category,amount,status,details) VALUES(?,?,?,?,?,?)');
insExp.run('EX-1', '2026-12-10', 'وقود', 3000, 'معتمد', 'سولار نقلتين');
insExp.run('EX-2', '2026-12-11', 'صيانة', 500, 'مرفوض', 'مرفوض');
const insOp = D.db.prepare('INSERT INTO operations(code,status) VALUES(?,?)');
insOp.run('OP-1', 'تم التسليم'); insOp.run('OP-2', 'في الطريق'); insOp.run('OP-3', 'ملغاة');

// صفوف التيست بتتعلّم is_test=0 عشان فلتر التيست في الكويري ما يستبعدهاش (TEST-FILTER)
for (const _t of ['operations','offers','parties','trucks','drivers','ledger','expenses','content_items','campaigns','signups','incidents','projects']) { try { D.db.prepare('UPDATE ' + _t + ' SET is_test=0 WHERE is_test IS NULL').run(); } catch (e) { } }

// ===== ١) التحقق =====
throws(() => EX.set('EX-9', { lines: [{ operation: 'OP-1', amount: 100 }] }, acc), /غير موجود/, 'مصروف مش موجود → مرفوض');
throws(() => EX.set('EX-2', { lines: [{ operation: 'OP-1', amount: 500 }] }, acc), /مرفوض/, 'مصروف مرفوض مايتوزعش');
throws(() => EX.set('EX-1', { lines: [] }, acc), /بنود التوزيع/, 'من غير بنود → مرفوض');
throws(() => EX.set('EX-1', { lines: [{ operation: 'OP-1', amount: 1000 }, { operation: 'OP-1', amount: 2000 }] }, acc), /متكررة/, 'نقلة مكررة → مرفوض');
throws(() => EX.set('EX-1', { lines: [{ operation: 'OP-9', amount: 3000 }] }, acc), /غير موجودة/, 'نقلة مش موجودة → مرفوض');
throws(() => EX.set('EX-1', { lines: [{ operation: 'OP-3', amount: 3000 }] }, acc), /ملغاة/, 'نقلة ملغاة → مرفوض');
throws(() => EX.set('EX-1', { lines: [{ operation: 'OP-1', amount: 0 }] }, acc), /أكبر من صفر/, 'مبلغ صفر → مرفوض');
throws(() => EX.set('EX-1', { lines: [{ operation: 'OP-1', amount: 1000 }, { operation: 'OP-2', amount: 1000 }] }, acc), /لازم يساوي مبلغ المصروف/, 'مجموع أقل من مبلغ المصروف → مرفوض');

// ===== ٢) توزيع صحيح على نقلتين =====
const v = EX.set('EX-1', { lines: [{ operation: 'OP-1', amount: 2000 }, { operation: 'OP-2', amount: 1000, note: 'نصيب النقلة التانية' }] }, acc);
ok(v.lines.length === 2 && v.allocated === 3000 && v.unallocated === 0 && v.fully === true, 'التوزيع على نقلتين اتسجل كامل (٣٠٠٠)', v);
ok(EX.byOperation('OP-1').total === 2000 && EX.byOperation('OP-2').total === 1000, 'تكلفة كل نقلة من المصروف الموزع');
ok(EX.byOperation('OP-1').by_category['وقود'] === 2000, 'التكلفة متجمعة بالفئة على النقلة');

// ===== ٣) استبدال التوزيع (يا كله يا مفيش) =====
const v2 = EX.set('EX-1', { lines: [{ operation: 'OP-2', amount: 3000 }] }, acc);
ok(v2.lines.length === 1 && v2.lines[0].operation === 'OP-2' && EX.byOperation('OP-1').total === 0, 'إعادة التوزيع بتمسح القديم وتكتب الجديد', v2.lines);
ok(D.db.prepare("SELECT COUNT(*) n FROM expense_splits WHERE expense='EX-1'").get().n === 1, 'مفيش صفوف قديمة متبقية');
ok(D.db.prepare("SELECT COUNT(*) n FROM expense_split_events WHERE expense='EX-1'").get().n === 2, 'كل تعديل متسجل في سجل التوزيع');

// ===== ٤) الباقي غير الموزع =====
insExp.run('EX-3', '2026-12-12', 'إيجار', 8000, 'بانتظار الاعتماد', 'إيجار شهر');
const un = EX.unallocated();
ok(un.some((x) => x.expense === 'EX-3' && x.unallocated === 8000), 'مصروف مش متوزع بيظهر في «غير موزع»');
ok(!un.some((x) => x.expense === 'EX-1'), 'المصروف الموزع كامل مش في القائمة');
ok(!un.some((x) => x.expense === 'EX-2'), 'المرفوض مش في القائمة');

// ===== ٥) مفيش أثر مالي جديد: التوزيع مايضيفش مصروف ولا قيد =====
ok(D.db.prepare('SELECT COUNT(*) n FROM expenses').get().n === 3, 'مفيش مصروف جديد اتخلق من التوزيع');
let led = 0; try { led = D.db.prepare('SELECT COUNT(*) n FROM ledger').get().n; } catch (e) { led = 0; }
ok(led === 0, 'مفيش قيد في دفتر الأستاذ اتولد من التوزيع');

// ===== ٦) المسار =====
(async () => {
  let sent = null;
  const mk = (u, p, method, body) => ({ p, method: method || 'GET', u, url: { searchParams: new URLSearchParams('') }, res: {}, send: (r, c, b) => { sent = { c, b }; }, readBody: async () => body || {} });
  await EX.route(mk(acc, ['expense-splits', 'EX-1']));
  ok(sent && sent.c === 200 && sent.b.expense === 'EX-1', 'GET /api/expense-splits/EX-1');
  sent = null;
  await EX.route(mk(acc, ['expense-splits', 'by-operation', 'OP-2']));
  ok(sent && sent.b.total === 3000, 'GET /api/expense-splits/by-operation/OP-2');
  sent = null;
  await EX.route(mk(acc, ['expense-splits', 'EX-3'], 'POST', { lines: [{ operation: 'OP-1', amount: 8000 }] }));
  ok(sent && sent.c === 200 && sent.b.fully === true, 'POST بيوزع مصروف تالت');
  let blocked = false;
  try { await EX.route(mk(sales, ['expense-splits', 'EX-1'], 'POST', { lines: [{ operation: 'OP-1', amount: 3000 }] })); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'دور غير مالي مايوزعش → 403');
  ok(await EX.route({ p: ['tenders'], method: 'GET' }) === false, 'المسار مش بتاعي بيرجّع false');

  console.log('\n' + (fail ? '✗' : '✓') + ' exps8: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
