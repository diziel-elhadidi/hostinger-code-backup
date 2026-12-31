const H = require('./test/_evharness').boot('revprobe');
const D = require('./db');
const K = require('./kpi'), C = require('./capacity');
const ins = D.db.prepare("INSERT OR REPLACE INTO operations(code,status,offer,calc,c_rate,agreed_price,delivery_date,start_date,is_test) VALUES(?,?,?,?,?,?,?,?,?)");
// ١) مسلّمة: agreed_price=1000 · c_rate*qty=1200  ⇒ kpi=1000 · capacity=1200
ins.run('RP-1','تم التسليم','OF-1','qty',1200,1000,'2026-12-15','2026-12-14',0);
// ٢) مسلّمة: مفيش agreed_price ⇒ الاتنين 500
ins.run('RP-2','تم التسليم','OF-1','qty',500,null,'2026-12-16','2026-12-16',0);
// ٣) مفتوحة ⇒ kpi يستثنيها · capacity يحسبها
ins.run('RP-3','جاري التنفيذ','OF-1','qty',700,null,null,'2026-12-20',0);
// ٤) مسلّمة بس صف تجربة
ins.run('RP-4','تم التسليم','OF-1','qty',900,null,'2026-12-18','2026-12-17',1);
// ٥) اتبدأت ٢٨ ديسمبر · اتسلّمت ٣ يناير ⇒ capacity تحسبها في ديسمبر · kpi لأ
ins.run('RP-5','تم التسليم','OF-1','qty',3000,null,'2027-01-03','2026-12-28',0);
const R = (require('./compute').computeAll() || {}).R || {};
const ops = R.operations || [];
const dl = ['تم التسليم','مقفلة مالياً'];
const byDeliv = ops.filter(o => dl.includes(String(o.status||'')) && (String(o.delivery_date||o.start_date||'').slice(0,10)>='2026-12-01') && (String(o.delivery_date||o.start_date||'').slice(0,10)<='2026-12-31'));
const byStart = ops.filter(o => (String(o.start_date||o.delivery_date||'').slice(0,10)>='2026-12-01') && (String(o.start_date||o.delivery_date||'').slice(0,10)<='2026-12-31'));
const s = K.summary('2026-12'); const a = C.allocation('2026-12');
console.log(JSON.stringify({
  kpi: { revenue: s.revenue, delivered: s.delivered, ops: s.ops },
  capacity: { revenue: a.totals.revenue, ops: a.totals.ops },
  myDirect_delivered_clientPriceFirst: Math.round(byDeliv.reduce((t,o)=>t+(Number(o.client_price)||Number(o.agreed_price)||0),0)),
  myDirect_delivered_agreedFirst: Math.round(byDeliv.reduce((t,o)=>t+(Number(o.agreed_price)||Number(o.client_price)||0),0)),
  counts: { byDelivery: byDeliv.length, byStart: byStart.length, all: ops.length },
  sample: byDeliv.map(o=>({code:o.code,status:o.status,cp:o.client_price,ap:o.agreed_price,dd:o.delivery_date,sd:o.start_date,t:o.is_test}))
}, null, 1));
