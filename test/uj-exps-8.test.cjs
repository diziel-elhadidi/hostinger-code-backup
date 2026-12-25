'use strict';
// ============================================================================
// test/uj-exps-8.test.cjs — UJ-EXPS-8 (مسار الفلوس): استعلام المصروف
//   العيب: 'SELECT * FROM expenses WHERE 1=1' + '' + 'AND  code=?' ⇒ «1=1AND» في الإنتاج،
//   sqlite بيرمي unrecognized token، فشاشة توزيع المصروف بتقع.
//   الإصلاح: ecff7ce (مسافة قبل AND). الدليل: على f93254a بيفشل، على ecff7ce بيعدي.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, category TEXT, amount REAL, status TEXT, note TEXT)");
db.exec("INSERT INTO expenses (code,date,category,amount,status) VALUES ('E-1','2026-11-05','وقود',1200,'')");
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db, noTest: () => '', audit: () => {}, now: () => '2026-12-25T00:00:00Z', getSettings: () => ({}), setSetting: () => {} } };

let X = null, loadErr = null;
try { X = require('../expsplit'); } catch (e) { loadErr = e; }
ok(!!X, 'UJ-EXPS-8: موديول توزيع المصروف بيتحمّل', loadErr && loadErr.message);

let v = null, err = null;
try { v = X && X.view('E-1'); } catch (e) { err = e; }
ok(!err, 'UJ-EXPS-8: قراءة المصروف بالكود ما بترميش خطأ SQL (مفيش «1=1AND»)', err && String(err.message).slice(0, 120));
ok(v && v.expense === 'E-1', 'UJ-EXPS-8: المصروف بيرجع ببياناته الصح', v && v.expense);
ok(v && v.total === 1200, 'UJ-EXPS-8: إجمالي المصروف ١٢٠٠', v && v.total);
ok(v && v.unallocated === 1200, 'UJ-EXPS-8: كله غير موزّع (مفيش سطور)', v && v.unallocated);

let u = null, uerr = null;
try { u = X && X.unallocated(); } catch (e) { uerr = e; }
ok(!uerr && Array.isArray(u) && u.length === 1, 'UJ-EXPS-8: قايمة غير الموزّع بترجع المصروف', uerr && String(uerr.message).slice(0, 120));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
