'use strict';
// JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT: قيد «فاتورة العميل» لنقلة ليها فاتورة بضريبة لازم يتوازن (الضريبة ما تتخصمش مرتين).
const N = require('./_named')('JOURNAL-INVOICE-VAT-DOUBLE-DEDUCT');
const D = N.boot();
const cl = N.codeOf(D.insert('parties', { name: 'عميل', type: 'عميل مباشر', status: 'نشط' }, 'boss'));
const offer = N.codeOf(D.insert('offers', { client: cl, from_place: 'القاهرة', to_place: 'طنطا', status: 'تم الاتفاق', approval: 'معتمد', price: 1000, date: '2026-12-20' }, 'boss'));
const op = N.codeOf(D.insert('operations', { offer, client: cl, status: 'تم التسليم', approval: 'معتمد', start_date: '2026-12-20', tons: 1, c_rate: 1000, calc: 'بالنقلة (مبلغ مقطوع)', qty: 1, c_vat: 'نعم', c_vat_amt: 140 }, 'boss'));
// بيئة التيست بتعلّم الصفوف تجريبية والدفتر بيستثنيها — نشيل العلامة
for (const t of ['parties', 'offers', 'operations']) D.db.prepare(`UPDATE ${t} SET is_test=0`).run();
const cols = D.db.prepare('PRAGMA table_info(invoices)').all().map((c) => c.name);
const inv = { invoice_no: 'INV-T-1', op_code: op, client: cl, party: cl, status: 'صادرة', subtotal: 1000, vat_rate: 0.14, vat_amount: 140, total: 1140, currency: 'EGP', issued_at: '2026-12-20', issue_date: '2026-12-20', created_at: '2026-12-20T10:00:00Z' };
const k = Object.keys(inv).filter((x) => cols.includes(x));
D.db.prepare(`INSERT INTO invoices(${k.join(',')}) VALUES(${k.map(() => '?').join(',')})`).run(...k.map((x) => inv[x]));
D.bump && D.bump();
const all = N.req('journal').build({});
const list = Array.isArray(all) ? all : (all.entries || all.rows || []);
const e = list.find((x) => x.ref === op && x.kind === 'فاتورة عميل');
N.ok(!!e, 'قيد فاتورة العميل للنقلة موجود', list.map((x) => x.ref + ':' + x.kind).join('، '));
const sum = (k2) => Math.round(((e && e.lines) || []).reduce((s, l) => s + (l[k2] || 0), 0) * 100) / 100;
N.ok(!!e && sum('debit') === sum('credit') && sum('debit') === 1140, 'القيد متوازن على ١١٤٠ (١٠٠٠ صافي + ١٤٠ ضريبة)', e && (sum('debit') + ' مقابل ' + sum('credit')));
N.done();
