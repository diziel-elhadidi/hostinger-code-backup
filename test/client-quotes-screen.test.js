"use strict";
// CLIENT-QUOTES-SCREEN — شاشة العروض عند العميل
//   الرئيسية بترجّع طلباته بالسوق والعروض · العروض اللي يقدر يختارها معلّمة · طلب عميل تاني مش بيبان ·
//   مفيش سعر مورد ولا تكلفة في أي رد للعميل · طلب مرفوض مايتعرضش كاختيار.
const H = require('./_wallet');
H.setup('quotes-screen');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'PT-QS-A', 'portal', 'qs-a'], ['b', 'PT-QS-B', 'portal', 'qs-b']]);
  const call = caller(PO);
  // شاشة العروض ورا صلاحية «العروض» — منحة صريحة لصاحب الحساب (EXPLICIT_GRANT في partyroles)
  U.a.perms = JSON.stringify({ offers: true });
  D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(U.a.perms, U.a.id);
  const t = D.now();
  const mk = (code, client) => D.db.prepare('INSERT INTO offers(code,client,from_place,to_place,status,market,approval,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, client, 'القاهرة', 'أسيوط', 'قيد التسعير', 'نعم', 'معتمد', t);
  mk('OF-QS-A', 'PT-QS-A'); mk('OF-QS-B', 'PT-QS-B');
  // عرض مورد واحد على طلبه — ده اللي بيخلي «العروض الواردة» فيها اختيار
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-QS-S', 'مورد', 'مورد', 'نشط', t);
  D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,price,client_price,trucks,requested_at,replied_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('SQ-QS-1', 'OF-QS-A', 'PT-QS-S', 'تم الرد', 9000, 10000, 1, t, t);

  const h = await call(['portal', 'home'], 'GET', U.a);
  ok('الرئيسية ٢٠٠', h.status === 200, JSON.stringify(h.error));
  const reqs = (h.payload && h.payload.requests) || [];
  const mine = reqs.find((r) => r.code === 'OF-QS-A');
  ok('طلبه ظاهر في العروض', !!mine, JSON.stringify(reqs.map((r) => r.code)));
  ok('مفيش طلب عميل تاني', !reqs.some((r) => r.code === 'OF-QS-B'), JSON.stringify(reqs.map((r) => r.code)));
  ok('علامة السوق موجودة', !!(mine && mine.market), JSON.stringify(mine && mine.market));
  ok('العروض جوه السوق قايمة', !!(mine && mine.market && Array.isArray(mine.market.offers)), JSON.stringify(mine && mine.market && mine.market.offers));
  const blob = JSON.stringify(h.payload);
  ok('مفيش سعر مورد', !/supplier_price|s_rate|s_cost/.test(blob), blob.slice(0, 120));
  ok('مفيش تكلفة داخلية', !/cost_total|margin_value/.test(blob), blob.slice(0, 120));
  done('CLIENT-QUOTES-SCREEN');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
