const D = require('./db');
const oc = require('./offer-cost');
const rows = D.db.prepare("SELECT code,price,currency,s_currency,tons,approval_by,approval_at,status FROM offers WHERE status='تم الاتفاق'").all();
let out = [], noCost = 0;
for (const r of rows) {
  const g = oc.estimate(r.code);
  if (!g.ok || g.cost == null) { noCost++; continue; }
  if (g.below) out.push({ code: r.code, price: g.price, cost: g.cost, diff: Math.round((g.price - g.cost) * 100) / 100, src: g.src, by: r.approval_by || null, at: r.approval_at || null, cur: r.currency || null });
}
out.sort((a, b) => a.diff - b.diff);
const pre = out.filter(x => String(x.at || '') < '2026-12-08');
console.log('total_accepted', rows.length, 'no_cost_source', noCost, 'below_all', out.length, 'below_before_1208', pre.length);
console.log('SAMPLE_ALL', JSON.stringify(out.slice(0, 8)));
console.log('SAMPLE_PRE', JSON.stringify(pre.slice(0, 8)));
console.log('BY_OWNER_PRE', JSON.stringify(pre.reduce((m, x) => { m[x.by || 'null'] = (m[x.by || 'null'] || 0) + 1; return m; }, {})));
console.log('SUM_DIFF_PRE', Math.round(pre.reduce((s, x) => s + x.diff, 0) * 100) / 100);
