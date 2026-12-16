'use strict';
// H11 (meta فقط، من غير DB): جدول نوع × ٥/١٠/٣٠/٤٠ طن. التريلا (كل أنواع «تريلا ...» + الاسم القديم «ترلة») حد أدنى ٣٠، الباقي الفعلي، النوع المجهول known=false، والأكبر مش مضاعف.
const M = require('../meta'); const fs = require('fs'), path = require('path'); const fail = []; const S = {};
const bill = (type, tons) => M.billableQty({ truck_type: type, tons, qty_plan: tons, calc: M.CALCS[0] }, S);
for (const t of M.DEFAULT_LISTS.truck_types) {
  const trailer = /^تريلا/.test(t);
  for (const w of [5, 10, 30, 40]) { const want = trailer ? Math.max(w, 30) : w; const got = bill(t, w); if (got !== want) fail.push(`${t} ${w}t: فاتورة ${got} بدل ${want}`); }
  const r = M.minTonsFor(t, S); if (!r.known) fail.push(t + ': مش known'); if (r.min !== (trailer ? 30 : 0)) fail.push(t + ': min ' + r.min);
}
if (bill('ترلة', 10) !== 30) fail.push('الاسم القديم ترلة مش ٣٠');
if (M.minTonsFor('نوع غريب', S).known) fail.push('نوع غريب المفروض known=false');
const pr = fs.readFileSync(path.join(__dirname, '..', 'pricing.js'), 'utf8');
if (/return b > 0 \? b : 30/.test(pr)) fail.push('fallback base_tons=30 لسه موجود في pricing.js');
if (!/knownTruckType\(_tLabel\)/.test(pr) || !/minTonsFor\(label, S\)/.test(pr)) fail.push('pricing مش بيقرا من meta.minTonsFor');
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK h11 ' + (M.DEFAULT_LISTS.truck_types.length * 6 + 4) + ' checks');
