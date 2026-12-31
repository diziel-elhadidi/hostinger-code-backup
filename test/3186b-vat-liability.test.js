'use strict';
const D = require('../db');
const V = require('../vatliability');
const trip = { type: 'نقلة', code: 'OP-1', invoice: 11400, rate: 100, qty: 1 };
const rent = { type: 'فاتورة إيجار', code: 'RN-1', invoice: 3000 };
const pend = { type: 'نقلة', code: 'OP-2', invoice: 5000, pending: true };
const lines = [trip, rent, pend];
const vatOf = (l) => (l.code === 'OP-1' ? 1400 : 0);
D.setSetting('vat_as_liability', '0');
const off = V.splitLines(lines, { vatOf });
D.setSetting('vat_as_liability', '1');
const on = V.splitLines(lines, { vatOf });
const sum = (a) => a.reduce((x, l) => x + (Number(l.invoice) || 0), 0);
console.log(JSON.stringify({
  off_count: off.length, off_sum: sum(off),
  on_count: on.length, on_sum: sum(on),
  same_total: sum(off) === sum(on),
  on_lines: on.map((l) => ({ code: l.code, type: l.type, invoice: l.invoice })),
  pending_untouched: on.find((l) => l.code === 'OP-2') === pend,
  rent_untouched: on.find((l) => l.code === 'RN-1') === rent,
  zero_vat_untouched: V.splitLines([{ type: 'نقلة', code: 'X', invoice: 900 }], { vatOf: () => 0 }).length,
  vat_over_invoice: V.splitLines([{ type: 'نقلة', code: 'Y', invoice: 500 }], { vatOf: () => 900 }).length,
}, null, 1));
