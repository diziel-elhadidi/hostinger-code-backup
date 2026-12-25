'use strict';
// DWELL-FEE-NOT-INVOICED: العطلة في الفاتورة من مصدر واحد — سطر c_det القديم مايطلعش والمفتاح مقفول، وسطر واحد بس والمفتاح مفتوح.
const N = require('./_named')('DWELL-FEE-NOT-INVOICED');
const U = require('./_ujops');
const { D } = U.boot('named-dwell');
const s = U.seed(D);
const K = N.req('compute'); const IV = N.req('invoices'); const DW = N.req('dwell');
DW.ensure && DW.ensure();
D.db.prepare('UPDATE operations SET dwell_json=? WHERE code=?').run(JSON.stringify({ marks: { load_arrived: { at: '2026-12-20T00:00:00Z' }, load_done: { at: '2026-12-21T00:00:00Z' } } }), s.op);
const base = K.computeAll().maps.ops.get(s.op);
const op = Object.assign({}, base, { c_det: 700, c_det_rate: 700, client_price: Number(base.client_price || 0) + 700 });
const dw = () => (IV.linesFor(op).lines || []).filter((l) => /عطلة/.test(String(l.description || '')));
let n = dw().length;
N.ok(n === 0, 'المفتاح مقفول (الافتراضي): صفر سطور عطلة', 'سطور=' + n);
D.setSetting('dwell_fee_invoice', 'on');
n = dw().length;
N.ok(n === 1, 'المفتاح مفتوح: سطر عطلة واحد بس', 'سطور=' + n);
N.done();
