'use strict';
// COLLECT-SWEEP-NEVER-RAN — بند 62 (مسار المحاسب والمراجع)
//   العيب: hostinger.js بينادي `require('./collect').start()` من 2026-12-19، والدالة مكانتش موجودة
//   في collect.js — يعني مسح التحصيل اليومي وقاعدة إيقاف الخدمة عمرهم ما اشتغلوا تلقائيًا.
//   الاختبار: start() موجودة، بتحسب الموقوفين، بتسجلهم في التدقيق، وبتمنع التكرار في نفس اليوم.
//   node test/collect-sweep.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'collect-sweep-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE invoices (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT, op_code TEXT, party_code TEXT, party_name TEXT, issue_date TEXT, due_date TEXT, currency TEXT, total REAL, status TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE invoice_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, invoice_no TEXT, at TEXT, amount REAL, currency TEXT, voided_at TEXT);
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, client_name TEXT, delivery_date TEXT, start_date TEXT, c_amt REAL, client_price REAL, c_cur TEXT, status TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT, type TEXT, net REAL, currency TEXT, void TEXT, review TEXT, offer TEXT);
`);
// عميل متأخر ٤٠ يوم على ١٠٠٠٠ (الحد ٣٠ يوم) — لازم يطلع «موقوف» في وضع block
db.prepare('INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,total,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)')
  .run('INV-LATE', 'OP-L', 'C-LATE', 'شركة متأخرة', '2026-10-01', '2026-11-05', 'جنيه', 10000, 'صادرة');
// عميل منتظم: فاتورة ميعادها لسه ما جاش
db.prepare('INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,due_date,currency,total,status,is_test) VALUES(?,?,?,?,?,?,?,?,?,0)')
  .run('INV-OK', 'OP-O', 'C-OK', 'شركة منتظمة', '2026-12-01', '2027-01-30', 'جنيه', 5000, 'صادرة');

const settings = { collect: { service_stop_mode: 'block', service_stop_days: 30, service_stop_min_amount: 0, rate_window_months: 3 } };
const audited = [];
const inj = { db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '', audit: (u, a, e, c, d) => audited.push({ u, a, e, c, d }) };
const C = require('../collect').setDb(inj);
C.ensure();

ok(typeof C.start === 'function', 'COLLECT-SWEEP-NEVER-RAN: collect.start موجودة (hostinger.js بيناديها)');

const r1 = C.start({ today: '2026-12-20', force: true });
ok(r1.ran === true, 'COLLECT-SWEEP-NEVER-RAN: المسح اشتغل فعليًا ورجّع ran=true');
eq(r1.clients, 2, 'COLLECT-SWEEP-NEVER-RAN: عدد العملاء اللي عليهم مستحق');
eq(r1.suspended, 1, 'COLLECT-SWEEP-NEVER-RAN: عميل واحد موقوف (متأخر ٤٥ يوم > الحد ٣٠)');
eq(r1.overdue, 10000, 'COLLECT-SWEEP-NEVER-RAN: إجمالي المتأخر');
ok(r1.rows.length === 1 && String(r1.rows[0].party) === 'C-LATE', 'COLLECT-SWEEP-NEVER-RAN: الموقوف هو العميل المتأخر');
ok(audited.some((a) => a.a === 'service_stop_sweep' && String(a.c) === 'C-LATE'), 'COLLECT-SWEEP-NEVER-RAN: الموقوف اتسجل في التدقيق بالإجراء service_stop_sweep');
ok(audited.some((a) => a.a === 'collect_sweep_run'), 'COLLECT-SWEEP-NEVER-RAN: تشغيل المسح نفسه اتسجل');
ok(String(settings.collect_sweep_last_run) === '2026-12-20', 'COLLECT-SWEEP-NEVER-RAN: وقت آخر تشغيل محفوظ = يوم المسح (القاهرة)');

const before = audited.length;
const r2 = C.start({ today: '2026-12-20' });
ok(r2.ran === false && r2.reason === 'already-ran-today', 'COLLECT-SWEEP-NEVER-RAN: نفس اليوم مايتكررش (ran=false)');
eq(audited.length, before, 'COLLECT-SWEEP-NEVER-RAN: مفيش تسجيل مكرر في نفس اليوم');

const r3 = C.start({ today: '2026-12-21' });
ok(r3.ran === true, 'COLLECT-SWEEP-NEVER-RAN: يوم جديد = مسح جديد');

settings.collect.service_stop_mode = 'warn';
const r4 = C.start({ today: '2026-12-22' });
ok(r4.ran === true && r4.mode === 'warn', 'COLLECT-SWEEP-NEVER-RAN: وضع warn بيسجل تحذير بدل الإيقاف');
ok(audited.some((a) => a.a === 'service_stop_warn'), 'COLLECT-SWEEP-NEVER-RAN: في وضع warn التسجيل بإجراء service_stop_warn');

settings.collect.service_stop_mode = 'off';
const r5 = C.start({ today: '2026-12-23' });
eq(r5.suspended, 0, 'COLLECT-SWEEP-NEVER-RAN: وضع off = صفر موقوفين');

console.log(fails ? `\n${fails} فشل` : '\nCOLLECT-SWEEP-NEVER-RAN: كل الفحوص نجحت');
process.exit(fails ? 1 : 0);
