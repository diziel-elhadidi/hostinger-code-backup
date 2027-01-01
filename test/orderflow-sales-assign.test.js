'use strict';
// ============================================================================
// ORDER-FLOW-SALES-ASSIGN (بند مسار ما بعد الطلب — ٢٩ ديسمبر ٢٠٢٦)
//   مراجعة ← توزيع على المبيعات: مفيش توزيع قبل الاعتماد، والاعتماد بيوزّع على
//   موظف سيلز العميل، ولو مفيش موظف محدد الطلب بيفضل في طابور توزيع المبيعات.
//   وكل دور بيشوف طابوره هو بس.
//   node test/orderflow-sales-assign.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('ofassign');
const D = H.D, ins = H.ins, ok = H.ok;
const OF = require(path.join(__dirname, '..', 'orderflow'));

const now = D.now();
const SALES = { username: 's1', name: 'سيلز أول', role: 'sales', employee: 'EMP-S1' };
const SALES2 = { username: 's2', name: 'سيلز تاني', role: 'sales', employee: 'EMP-S2' };
const OPS = { username: 'o1', name: 'أوبريشن', role: 'operations' };
const ADMIN = { username: 'adm', name: 'أدمن', role: 'admin' };

(async () => {
  ins('parties', { code: 'CL-A', type: 'عميل مباشر', name: 'عميل له سيلز', status: 'نشط', approval: 'معتمد', client_class: 'شركة', sales_emp: 'EMP-S1', created_at: now });
  ins('parties', { code: 'CL-B', type: 'عميل مباشر', name: 'عميل بلا سيلز', status: 'نشط', approval: 'معتمد', client_class: 'شركة', created_at: now });
  ins('employees', { code: 'EMP-S1', name: 'سيلز أول', role: 'سيلز', status: 'نشط', created_at: now });
  ins('employees', { code: 'EMP-S2', name: 'سيلز تاني', role: 'سيلز', status: 'نشط', created_at: now });
  ins('offers', { code: 'ORD-2026-000185', date: '2026-12-29', client: 'CL-A', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', approval: 'بانتظار الموافقة', tons: 20, trucks_needed: 1, created_at: now, is_test: 0 });
  ins('offers', { code: 'ORD-2026-000186', date: '2026-12-29', client: 'CL-B', from_place: 'الجيزة', to_place: 'أسوان', status: 'جديد', approval: 'بانتظار الموافقة', tons: 10, trucks_needed: 1, created_at: now, is_test: 0 });

  ok(OF.stageOf('ORD-2026-000185').stage === 'review', 'قبل الاعتماد الطلب في طابور المراجعة', OF.stageOf('ORD-2026-000185').stage);

  let err = null;
  try { OF.assign('ORD-2026-000185', { to: 'EMP-S1', u: SALES }); } catch (e) { err = e; }
  ok(!!err && err.status === 409, 'مفيش توزيع مبيعات قبل اعتماد الطلب', err && (err.status + ' ' + err.message));

  D.db.prepare("UPDATE offers SET approval='معتمد', approval_by='مدير', approval_at=? WHERE code IN ('ORD-2026-000185','ORD-2026-000186')").run(now); D.bump();

  const r1 = OF.autoAssign('ORD-2026-000185', ADMIN);
  ok(r1 && r1.sales_emp === 'EMP-S1', 'الاعتماد وزّع الطلب على موظف سيلز العميل', JSON.stringify(r1));
  ok(OF.stageOf('ORD-2026-000185').stage === 'docs', 'بعد التوزيع الطلب دخل طابور مراجعة الوثائق', OF.stageOf('ORD-2026-000185').stage);

  const r2 = OF.autoAssign('ORD-2026-000186', ADMIN);
  ok(!r2 && OF.stageOf('ORD-2026-000186').stage === 'sales', 'عميل بلا موظف سيلز ⇒ الطلب بيفضل في طابور توزيع المبيعات', JSON.stringify(r2));

  const qs = OF.queueRows('sales', SALES);
  ok(qs.some((x) => x.code === 'ORD-2026-000186'), 'طابور المبيعات فيه الطلب غير الموزّع');
  ok(!qs.some((x) => x.code === 'ORD-2026-000185'), 'الطلب الموزّع خرج من طابور المبيعات');

  const claimed = OF.assign('ORD-2026-000186', { to: 'EMP-S2', u: SALES2 });
  ok(claimed.sales_emp === 'EMP-S2', 'السيلز خد الطلب لنفسه', JSON.stringify(claimed));
  ok(OF.stageOf('ORD-2026-000186').stage === 'docs', 'الطلب المأخوذ دخل طابور الوثائق', OF.stageOf('ORD-2026-000186').stage);

  let err2 = null;
  try { OF.assign('ORD-2026-000186', { to: 'EMP-NOPE', u: SALES2 }); } catch (e) { err2 = e; }
  ok(!!err2 && err2.status === 400, 'إسناد لموظف مش سيلز مرفوض', err2 && err2.message);

  const qSales = OF.queues(SALES).map((x) => x.key);
  ok(qSales.indexOf('sales') >= 0 && qSales.indexOf('pricing') >= 0 && qSales.indexOf('docs') < 0 && qSales.indexOf('trucks') < 0, 'المبيعات تشوف طابورها وبس', qSales.join(','));
  const qOps = OF.queues(OPS).map((x) => x.key);
  ok(qOps.indexOf('docs') >= 0 && qOps.indexOf('sales') < 0 && qOps.indexOf('pricing') < 0, 'التشغيل يشوف طابور الوثائق وبس', qOps.join(','));

  const evs = D.db.prepare("SELECT kind FROM offer_flow_events WHERE offer='ORD-2026-000186'").all().map((x) => x.kind);
  ok(evs.indexOf('assign') >= 0, 'انتقال التوزيع مسجّل في سجل المسار', evs.join(','));

  H.done();
})();
