const C = require('./compute');
const c = C.computeAll();
const R = c.R || c;
const ops = (R.operations || []).filter(o => o.supplier_price != null && ['تم التسليم', 'مقفلة مالياً'].includes(o.status));
const D = require('./db');
const f = D.db.prepare("SELECT code,price,tons,currency,s_currency,from_place,to_place FROM offers WHERE code=?").get('RQ-2026-553');
const nrm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const key = nrm(f.from_place) + '>' + nrm(f.to_place);
const hits = ops.filter(o => nrm(o.from_place) + '>' + nrm(o.to_place) === key && String(o.s_currency || '') === String(f.s_currency || ''))
  .sort((a, b) => String(b.start_date || '').localeCompare(String(a.start_date || ''))).slice(0, 5);
console.log('ops_with_cost', ops.length, 'route', f.from_place, '>', f.to_place, 'hits', hits.length);
console.log('HITS', JSON.stringify(hits.map(o => ({ code: o.code, sp: o.supplier_price, d: o.start_date, cur: o.s_currency }))));
if (hits.length) console.log('avg5', Math.round(hits.reduce((s, o) => s + o.supplier_price, 0) / hits.length * 100) / 100);
console.log('offer_price', f.price, 'guard_cost_from_quotes', require('./offer-cost').estimate('RQ-2026-553').cost);
