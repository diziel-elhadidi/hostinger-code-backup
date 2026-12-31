'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — UJ-TRUCK-06 (بند ٣١١) تحليل الأسعار والأرباح (/api/price-analysis)
//
// البند معناه: الشاشة بتحسب لكل خط متوسط سعر العميل، متوسط تكلفة المورد،
// ونسبة الربح الفعلية، وتقول لو الخط خسران. مش «الـAPI بيرجع ٢٠٠».
//
// الحساب بالإيد:
//   خط القاهرة → الإسكندرية: عرض عميل ١٢٠٠، عرض مورد ٩٠٠ → الربح ٣٣.٣٪
//   خط القاهرة → أسوان: عرض عميل ٧٠٠، عرض مورد ٩٠٠ → خسارة (المستوى «bad»)
// ============================================================================
const H = require('./_evharness').boot('price');
const { ok, ins, call } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());

ins('parties', { code: 'EV-C1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مورد النقل', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });

const of = (code, from, to, price) => ins('offers', { code, date: TODAY, client: 'EV-C1', from_place: from, to_place: to, tons: 20, price, currency: 'EGP', status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
of('EV-OF1', 'القاهرة', 'الإسكندرية', 1200);
of('EV-OF2', 'القاهرة', 'أسوان', 700);

ins('supplier_quotes', { code: 'SQ-001', offer: 'EV-OF1', supplier: 'EV-S1', status: 'تم الرد', price: 900, basis: 'للشاحنة', at: TODAY });
ins('supplier_quotes', { code: 'SQ-002', offer: 'EV-OF2', supplier: 'EV-S1', status: 'تم الرد', price: 900, basis: 'للشاحنة', at: TODAY });

const admin = H.user('ev-admin', 'admin');
const accountant = H.user('ev-acc', 'accountant');
const sales = H.user('ev-sales', 'sales');
const C = H.sess(admin), CAcc = H.sess(accountant), CS = H.sess(sales);

(async () => {
  H.T.item = 'UJ-TRUCK-06 (٣١١)';

  const r = await call('GET', '/api/price-analysis', { cookie: C });
  ok('GET /api/price-analysis بيرد ٢٠٠', r.status === 200, r.status + ' ' + r.body.slice(0, 200));
  const routes = (r.json && r.json.routes) || [];
  const alex = routes.find((x) => x.from_place === 'القاهرة' && x.to_place === 'الإسكندرية');
  ok('خط القاهرة → الإسكندرية ظاهر', !!alex, JSON.stringify(routes.map((x) => x.from_place + '>' + x.to_place)));
  ok('سعر العميل على الخط = ١٢٠٠', alex && alex.c_ref === 1200, alex && alex.c_ref);
  ok('متوسط تكلفة المورد = ٩٠٠', alex && alex.s_avg === 900, alex && alex.s_avg);
  ok('نسبة الربح = ٣٣.٣٪', alex && Math.abs(alex.exp_pct - 1 / 3) < 0.001, alex && alex.exp_pct);
  ok('الخط رابح: مستواه مش «bad»', alex && alex.level !== 'bad', alex && alex.level);

  const aswan = routes.find((x) => x.from_place === 'القاهرة' && x.to_place === 'أسوان');
  ok('خط خسران (عميل ٧٠٠ / مورد ٩٠٠) مستواه «bad»', aswan && aswan.exp_pct < 0 && aswan.level === 'bad', aswan && JSON.stringify({ exp_pct: aswan.exp_pct, level: aswan.level }));
  ok('الخط الخسران عليه تنبيه خسارة', aswan && (aswan.tips || []).some((t) => t.level === 'bad' && /خسارة|أقل من/.test(t.text)), aswan && JSON.stringify((aswan.tips || []).map((t) => t.level)));
  ok('عدّاد الخطوط اللي محتاجة مراجعة = ١ على الأقل', r.json && r.json.counts && r.json.counts.need >= 1, r.json && JSON.stringify(r.json.counts));

  // الصلاحية: تحليل الأسعار للماليات والإدارة
  const okAcc = await call('GET', '/api/price-analysis', { cookie: CAcc });
  ok('المحاسب يقدر يفتح التحليل', okAcc.status === 200, okAcc.status);
  const noSales = await call('GET', '/api/price-analysis', { cookie: CS });
  ok('السيلز ممنوع من التحليل (٤٠٣)', noSales.status === 403, noSales.status);

  H.done('price analysis');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
