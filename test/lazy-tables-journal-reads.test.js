'use strict';
// test/lazy-tables-journal-reads.test.js — LAZY-TABLES-SILENT-EMPTY في journal.js (C-LAZY-TABLES-SILENT-EMPTY)
// العيب: قراية الدفتر لجدول لسه ما اتعملش (invoices · credit_notes · debt_plans) كانت بتعلّمه «غايب» وتكمّل
// من غير قيوده — يعني الدفتر يطلع ناقص. السلوك المطلوب: الجدول بيتعمل من schema.sql والقراية تتعاد،
// فالدفتر ما يعلّمش أي جدول غايب، والإشعار الدائن اللي بيتكتب بعدها بيظهر في القيود.
const D0 = require('./_drill').mk('lazyjournal');
process.env.DATA_DIR = D0; process.env.NODE_ENV = 'test';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (x ? ' :: ' + x : '')); } };
const D = require('../db');
const J = require('../journal');
const exists = (t) => Number(D.db.prepare("SELECT count(*) c FROM sqlite_master WHERE type='table' AND name=?").get(t).c) === 1;

const TABLES = ['invoices', 'credit_notes', 'debt_plans', 'debt_installments'];
for (const t of TABLES) { try { D.db.prepare('DROP TABLE IF EXISTS ' + t).run(); } catch (e) { } }
ok('الجداول الأربعة مش موجودة قبل قراية الدفتر', TABLES.every((t) => !exists(t)), TABLES.map((t) => t + '=' + exists(t)).join(' '));

let threw = null; try { J.build(); } catch (e) { threw = e; }
ok('الدفتر اتبنى من غير ما يرمي', !threw, threw && threw.message);
ok('مفيش جدول متعلّم «غايب» في الدفتر', J.missingLedger().length === 0, JSON.stringify(J.missingLedger()));
ok('الجداول اتعملت بدل ما القراية ترجع فاضي', TABLES.every((t) => exists(t)), TABLES.map((t) => t + '=' + exists(t)).join(' '));

D.db.prepare("INSERT INTO credit_notes (code, party, currency, issue_date, subtotal, vat_amount, total, status) VALUES ('CN-J1','CL-1','جنيه','2026-12-20',100,14,114,'صادرة')").run();
try { D.bump && D.bump(); } catch (e) { }
const all = J.build();
const rows = Array.isArray(all) ? all : (all.entries || all.rows || []);
ok('قيد الإشعار الدائن ظاهر في الدفتر', rows.some((e) => String(e.ref || e.code || '') === 'CN-J1' || e.credit_note === 'CN-J1'), 'entries=' + rows.length);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
