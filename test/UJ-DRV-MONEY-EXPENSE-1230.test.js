'use strict';
// test/UJ-DRV-MONEY-EXPENSE-1230.test.js — عمود مصروف الطريق + جدول سداد أجرة السواق (٣٠ ديسمبر ٢٠٢٦)
//   node test/UJ-DRV-MONEY-EXPENSE-1230.test.js
const _os = require('node:os'), _fs = require('node:fs'), _p = require('node:path');
const _dir = _p.join(_os.tmpdir(), 'dz-test-drvmoney-' + process.pid);
_fs.mkdirSync(_dir, { recursive: true }); _fs.writeFileSync(_p.join(_dir, '.drill'), '');
process.env.DATA_DIR = _dir;

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

let D;
try { D = require('../db'); } catch (e) { console.log('✗ تحميل db.js فشل: ' + (e && e.message)); process.exit(1); }

// ١) العمود موجود على العملية
const cols = new Set(D.db.prepare('PRAGMA table_info("operations")').all().map(r => r.name));
ok(cols.has('road_expense'), 'عمود operations.road_expense موجود');

// ٢) الجدول موجود بالأعمدة اللي بنعرضها
const tcols = new Set(D.db.prepare('PRAGMA table_info("driver_payments")').all().map(r => r.name));
['code', 'operation', 'driver', 'amount', 'method', 'paid_at', 'paid_by', 'note', 'void', 'is_test'].forEach(c => ok(tcols.has(c), 'driver_payments.' + c + ' موجود'));

// ٣) السداد بيتجمع صح والمشطوب مستثنى (حساب مجموع بس — مفيش مستحق تلقائي)
D.db.prepare("INSERT INTO driver_payments(code,operation,driver,amount,void,created_at) VALUES('DP-1','OP-T','DR-T',100,0,'2026-12-30')").run();
D.db.prepare("INSERT INTO driver_payments(code,operation,driver,amount,void,created_at) VALUES('DP-2','OP-T','DR-T',50,1,'2026-12-30')").run();
const s = D.db.prepare('SELECT COALESCE(SUM(amount),0) s, COUNT(*) n FROM driver_payments WHERE operation=? AND void=0').get('OP-T');
eq(Number(s.s), 100, 'المجموع = ١٠٠ (المشطوب ٥٠ مستثنى)');
eq(Number(s.n), 1, 'عدد الدفعات السارية = ١');

console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ✓ / ' + fail + ' ✗ — UJ-DRV-MONEY-EXPENSE-1230');
process.exit(fail ? 1 : 0);
