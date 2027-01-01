'use strict';
// test/integrity381.test.cjs — بند ٣٨١: «فواتير من غير خطأ» — فحص اتساق الفاتورة مع سطورها.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.I381_DIR || path.join(__dirname, '..', '.testdata-381');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const IV = require('../invoices');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
function inv(no, op, sub, rate, vat, tot, extra) {
  const cols = db.prepare('PRAGMA table_info(invoices)').all().map((c) => c.name);
  const row = Object.assign({ invoice_no: no, op_code: op, party_code: 'CL-1', party_name: 'عميل', issue_date: '2026-12-18', currency: 'جنيه', subtotal: sub, vat_rate: rate, vat_amount: vat, total: tot, status: 'صادرة', is_test: 0, created_at: new Date().toISOString() }, extra || {});
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO invoices(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
}
function line(no, n, tot) { db.prepare('INSERT INTO invoice_lines(invoice_no,line_no,description,qty,unit,unit_price,line_total) VALUES(?,?,?,?,?,?,?)').run(no, n, 'بند ' + n, 1, 'نقلة', tot, tot); }

inv('INV-OK', 'OP-1', 1000, 14, 140, 1140);
line('INV-OK', 1, 600); line('INV-OK', 2, 400);
const g = IV.integrity('INV-OK');
ok(g.ok === true && g.problems.length === 0, 'فاتورة سليمة → مفيش مشاكل', JSON.stringify(g.problems));

inv('INV-BAD1', 'OP-2', 1000, 14, 140, 1140); line('INV-BAD1', 1, 900);
ok(IV.integrity('INV-BAD1').problems.some((p) => p.includes('مجموع السطور')), 'مجموع السطور مش مطابق → مشكلة');

inv('INV-BAD2', 'OP-3', 1000, 14, 100, 1100); line('INV-BAD2', 1, 1000);
ok(IV.integrity('INV-BAD2').problems.some((p) => p.includes('الضريبة')), 'ضريبة غلط → مشكلة');

inv('INV-BAD3', 'OP-4', 1000, 14, 140, 1200); line('INV-BAD3', 1, 1000);
ok(IV.integrity('INV-BAD3').problems.some((p) => p.includes('الإجمالي')), 'إجمالي مش مطابق → مشكلة');

inv('INV-DUP1', 'OP-5', 500, 0, 0, 500); line('INV-DUP1', 1, 500);
inv('INV-DUP2', 'OP-5', 500, 0, 0, 500); line('INV-DUP2', 1, 500);
ok(IV.integrity('INV-DUP2').problems.some((p) => p.includes('فاتورة تانية لنفس النقلة')), 'فاتورتين لنفس النقلة → مشكلة');

inv('INV-NOLINE', 'OP-6', 0, 0, 0, 0);
ok(IV.integrity('INV-NOLINE').problems.some((p) => p.includes('من غير سطور')), 'فاتورة بلا سطور → مشكلة');

inv('INV-VB', 'OP-7', 1000, 14, 140, 1140, { vat_base: 'undetermined' }); line('INV-VB', 1, 1000);
ok(IV.integrity('INV-VB').problems.some((p) => p.includes('وعاء')), 'ضريبة بلا وعاء → مشكلة');

ok(IV.integrity('INV-NOPE').ok === false, 'فاتورة مش موجودة → مش سليمة');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
