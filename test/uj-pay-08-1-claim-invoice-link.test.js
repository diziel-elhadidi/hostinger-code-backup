'use strict';
// test/uj-pay-08-1-claim-invoice-link.test.js — UJ-PAY-08-1 (مطالبة العميل · دفعة البناء)
//   العيب المسجّل في الشيت: «قيمة المطالبة على السجل» — مفيش مطالبة مرتبطة بالفاتورة أو بكشف الحساب تلقائي.
//   الإصلاح: claimstore.invoiceOf — كل مطالبة بتتحل لفاتورة نقلتها (نفس النقلة + نفس الطرف)،
//   والربط بيظهر في view() وفي قايمة مطالبات العميل في البوابة. قراءة بس — مفيش أي كتابة فلوس.
//   node test/uj-pay-08-1-claim-invoice-link.test.js
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.P81_DIR || path.join(require('node:os').homedir(), '.dz-test-p081');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const C = require('../claimstore');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db, now = D.now();

const party = 'CL-P8';
db.prepare("INSERT INTO parties(code,type,name,status,approval,created_at,is_test) VALUES(?,?,?,?,?,?,0)").run(party, 'عميل مباشر', 'عميل المطالبة', 'نشط', 'معتمد', now);
D.insert('operations', { code: 'OP-8', status: 'تم التسليم', start_date: '2026-12-10', client_price: 5000, is_test: 0 }, 'test');
D.insert('operations', { code: 'OP-9', status: 'تم التسليم', start_date: '2026-12-11', client_price: 3000, is_test: 0 }, 'test');
db.prepare("INSERT INTO incidents(code,date,type,status,title,operation,party,details,claim) VALUES(?,?,?,?,?,?,?,?,?)").run('INC-8', '2026-12-12', 'حادث', 'مفتوح', 'نقص كمية عند التسليم', 'OP-8', party, 'نقص ٢ طن', 700);
db.prepare("INSERT INTO incidents(code,date,type,status,title,operation,party,details,claim) VALUES(?,?,?,?,?,?,?,?,?)").run('INC-9', '2026-12-13', 'حادث', 'مفتوح', 'خدش بسيط', 'OP-9', party, 'خدش', 200);
try { db.exec("CREATE TABLE IF NOT EXISTS invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT NOT NULL UNIQUE, op_code TEXT, party_code TEXT, party_name TEXT, issue_date TEXT NOT NULL, due_date TEXT, currency TEXT, subtotal REAL DEFAULT 0, vat_rate REAL DEFAULT 0, vat_amount REAL DEFAULT 0, total REAL DEFAULT 0, status TEXT DEFAULT 'صادرة', notes TEXT, is_test INTEGER DEFAULT 1)"); } catch (e) { console.log('invoices ddl: ' + e.message); }
db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,subtotal,vat_amount,total,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)")
  .run('INV-8', 'OP-8', party, 'عميل المطالبة', '2026-12-12', 5000, 700, 5700, 'صادرة');
C.ensure();
db.prepare("INSERT INTO claims(code,incident,date,party,amount,status,created_at,is_test) VALUES(?,?,?,?,?,?,?,0)").run('CLM-8', 'INC-8', '2026-12-12', party, 700, 'مفتوحة', now);
db.prepare("INSERT INTO claims(code,incident,date,party,amount,status,created_at,is_test) VALUES(?,?,?,?,?,?,?,0)").run('CLM-9', 'INC-9', '2026-12-13', party, 200, 'مفتوحة', now);

const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

const v8 = C.get('CLM-8');
ok(!!v8 && v8.amount === 700, 'UJ-PAY-08-1: قيمة المطالبة على السجل', JSON.stringify(v8 && v8.amount));
ok(!!v8 && v8.invoice_no === 'INV-8', 'UJ-PAY-08-1: المطالبة بقت مربوطة بفاتورة نقلتها تلقائي', JSON.stringify(v8 && v8.invoice_no));
ok(!!v8 && v8.invoice && v8.invoice.total === 5700 && v8.invoice.op_code === 'OP-8', 'UJ-PAY-08-1: بيانات الفاتورة (الإجمالي والنقلة) ظاهرة على المطالبة', JSON.stringify(v8 && v8.invoice));
ok(!!v8 && v8.invoice && v8.invoice.issue_date === '2026-12-12', 'UJ-PAY-08-1: تاريخ الفاتورة ظاهر مع المطالبة', JSON.stringify(v8 && v8.invoice && v8.invoice.issue_date));

const v9 = C.get('CLM-9');
ok(!!v9 && v9.invoice_no === null, 'UJ-PAY-08-1: مطالبة على نقلة من غير فاتورة → مفيش ربط كدّاب', JSON.stringify(v9 && v9.invoice_no));

ok(/invoice_no: \(\(require\('\.\/claimstore'\)\.invoiceOf\(r\)/.test(src), 'UJ-PAY-08-1: قايمة مطالبات العميل في البوابة بترجّع رقم الفاتورة', 'مش موجودة');
ok(/FROM invoices WHERE op_code=\?/.test(fs.readFileSync(path.join(__dirname, '..', 'claimstore.js'), 'utf8')), 'UJ-PAY-08-1: الربط بيقرا من جدول الفواتير نفسه (مصدر واحد)', 'مش موجود');

console.log('\nuj-pay-08-1: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
