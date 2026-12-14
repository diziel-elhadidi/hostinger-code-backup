const D = require('./db');
const rows = D.db.prepare(`SELECT f.code,f.price,f.currency,f.s_currency,f.approval_by,f.approval_at,
  (SELECT round(avg(supplier_price),2) FROM (SELECT supplier_price FROM operations o WHERE o.from_place=f.from_place AND o.to_place=f.to_place AND o.supplier_price IS NOT NULL AND o.status IN ('تم التسليم','مقفلة مالياً') ORDER BY o.start_date DESC LIMIT 5)) AS cost
  FROM offers f WHERE f.status='تم الاتفاق'`).all();
const withCost = rows.filter(r => r.cost != null);
const below = withCost.filter(r => r.price != null && r.price < r.cost && String(r.currency||'') === String(r.s_currency||''));
below.sort((a,b)=> (a.price-a.cost)-(b.price-b.cost));
console.log('accepted', rows.length, 'with_route_cost', withCost.length, 'below_route_cost', below.length);
console.log('PRE_1208', below.filter(x=>String(x.approval_at||'')<'2026-12-08').length);
console.log('SAMPLE', JSON.stringify(below.slice(0,6)));
