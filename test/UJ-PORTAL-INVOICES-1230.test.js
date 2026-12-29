'use strict';
// test/UJ-PORTAL-INVOICES-1230.test.js — GET /api/portal/invoices دور-واعي (٣٠ ديسمبر ٢٠٢٦، أمر main)
//   node test/UJ-PORTAL-INVOICES-1230.test.js
const _os = require('node:os'), _fs = require('node:fs'), _p = require('node:path');
const _dir = _p.join(_os.tmpdir(), 'dz-test-portalinv-' + process.pid);
_fs.mkdirSync(_dir, { recursive: true }); _fs.writeFileSync(_p.join(_dir, '.drill'), '');
process.env.DATA_DIR = _dir;

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

let P;
try { P = require('../portal'); } catch (e) { console.log('✗ تحميل portal.js فشل: ' + (e && e.message)); process.exit(1); }
if (typeof P.invoicesFor !== 'function') { console.log('✗ invoicesFor مش مصدَّرة'); process.exit(1); }

// ---- المزود: من حقول الرحلة ----
const c = { R: { operations: [
  { code: 'OP-1', supplier: 'SP-1', status: 'مفتوحة', sinv: 1000, s_payable: 900, samt: 400, srem: 500, sst: 'مسدد جزئياً', s_cur: 'EGP', truck: 'TR-1', driver: 'DR-1', from_place: 'PL-1', to_place: 'PL-2' },
  { code: 'OP-2', supplier: 'SP-1', status: 'ملغاة', sinv: 700, s_payable: 700, samt: 0, srem: 700, sst: 'لم يُسدد' },
  { code: 'OP-3', supplier: 'SP-1', status: 'مفتوحة', sinv: 0, s_payable: 0, samt: 0, srem: 0 },
  { code: 'OP-4', supplier: 'SP-2', status: 'مفتوحة', sinv: 5000, s_payable: 5000, samt: 0, srem: 5000, sst: 'لم يُسدد' },
] } };
const v = P.invoicesFor('supplier', 'SP-1', c);
eq(v.invoices.length, 1, 'المزود: رحلة واحدة بس (الملغاة والفاضية وتاعت مورد تاني مستثنيين)');
eq(v.invoices[0].value, 1000, 'value = sinv');
eq(v.invoices[0].approved, 900, 'approved = s_payable');
eq(v.invoices[0].paid, 400, 'paid = samt');
eq(v.invoices[0].remaining, 500, 'remaining = srem');
eq(v.invoices[0].status_code, 'part_paid', 'status_code من sst');
eq(v.summary.count, 1, 'summary.count');
eq(v.summary.remaining, 500, 'summary.remaining');
eq(v.summary.unpaid_count, 1, 'summary.unpaid_count');
ok(!!v.invoices[0].from_place, 'from_place موجود ككائن {code,name}');

// ---- العميل: من جدول invoices ----
const fakeDb = { prepare: () => ({ all: () => ([
  { invoice_no: 'INV-1', party_code: 'CD-1', op_code: 'OP-9', subtotal: 100, vat_amount: 14, total: 114, remaining: 114, status: 'صادرة', issue_date: '2026-12-01', due_date: null, currency: 'EGP', notes: 'ملاحظة' },
]) }) };
const v2 = P.invoicesFor('client', 'CD-1', null, fakeDb);
eq(v2.invoices.length, 1, 'العميل: فاتورة واحدة من جدول invoices');
eq(v2.invoices[0].invoice_no, 'INV-1', 'رقم الفاتورة');
eq(v2.invoices[0].vat, 14, 'vat = vat_amount');
eq(v2.invoices[0].paid, 0, 'paid = total - remaining');
eq(v2.invoices[0].notes, 'ملاحظة', 'notes');

// ---- المالك: نفس مصدر caracct (sinv − _sded) ----
const M = require('../meta');
const c2 = { R: { operations: [
  { code: 'OP-10', _o1: 'OW-1', status: 'مفتوحة', approval: 'معتمد', _due: true, s_cur: M.BASE_CUR, sinv: 2000, _sded: 500, truck: 'TR-9' },
  { code: 'OP-11', _o1: 'OW-1', status: 'مفتوحة', approval: 'معتمد', _due: true, s_cur: M.BASE_CUR, sinv: 1000, _sded: 0 },
  { code: 'OP-12', _o1: 'OW-1', status: 'ملغاة', approval: 'معتمد', _due: true, s_cur: M.BASE_CUR, sinv: 900, _sded: 0 },
  { code: 'OP-13', _o1: 'OW-1', status: 'مفتوحة', approval: 'معتمد', _due: false, s_cur: M.BASE_CUR, sinv: 700, _sded: 0 },
  { code: 'OP-14', _o1: 'OW-2', status: 'مفتوحة', approval: 'معتمد', _due: true, s_cur: M.BASE_CUR, sinv: 5000, _sded: 0 },
] } };
const v3 = P.invoicesFor('owner', 'OW-1', c2);
eq(v3.invoices.length, 2, 'المالك: رحلتين بس (الملغاة واللي مش _due وتاعت مالك تاني مستثنيين)');
eq(v3.invoices[0].value, 2000, 'المالك: value = sinv');
eq(v3.invoices[0].deducted, 500, 'المالك: deducted = _sded');
eq(v3.invoices[0].remaining, 1500, 'المالك: remaining = sinv − _sded');
eq(v3.summary.value, 3000, 'المالك: summary.value');
// ---- الدور اللي مش متعرف ----
const v4 = P.invoicesFor('driver', 'DR-1', c);
eq(v4.unsupported_role, true, 'السواق مش مدعوم على المسار ده (بيرجع unsupported_role)');

console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ✓ / ' + fail + ' ✗ — UJ-PORTAL-INVOICES-1230');
process.exit(fail ? 1 : 0);
