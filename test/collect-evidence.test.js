'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — التحصيل (collect.js) بعد إصلاح الأعمدة الوهمية (بند منفصل، ٢١ ديسمبر)
//
// العيب اللي اتصلح: deliveredOps كانت بتقرا من operations أعمدة مش موجودة
// (client · client_name · ops_emp_name · c_amt · client_price · kinv) → الاستعلام بيرمي
// → catch بيرجّع [] → قايمة التحصيلات فاضية دايمًا.
//
//   node test/collect-evidence.test.js
// ============================================================================
const H = require('./_evharness').boot('collect');
const { ok, ins, call } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const MONTH = now.getFullYear() + '-' + p2(now.getMonth() + 1);
const D = (n) => MONTH + '-' + p2(n);

ins('employees', { code: 'E1', name: 'أحمد', status: 'نشط' });
ins('parties', { code: 'EV-C1', name: 'شركة أ', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'في عملية', tons: 40, supplier: 'EV-S1', ops_emp: 'E1', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'EV-OF1', date: D(1), client: 'EV-C1', from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'EV-OP1', offer: 'EV-OF1', truck: 'EV-T1', status: 'تم التسليم', start_date: D(2), delivery_date: D(3), on_time: 'نعم', c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا' });
// فاتورة ٢٠٠٠٠ ودفعة ٨٠٠٠ في الشهر + قيد تحصيل معتمد على النقلة
ins('invoices', { invoice_no: 'INV-1', party_code: 'EV-C1', party_name: 'شركة أ', issue_date: D(4), due_date: D(20), total: 20000, status: 'صادرة', is_test: 0, created_at: new Date().toISOString() });
ins('invoice_payments', { invoice_no: 'INV-1', at: D(10) + 'T10:00:00Z', amount: 8000, currency: 'جنيه' });
ins('ledger', { code: 'TX-1', operation: 'EV-OP1', party: 'EV-C1', type: 'تحصيل من عميل', net: 8000, review: 'معتمد', void: 'لا' });

const admin = H.user('ev-admin', 'admin');
const C = H.sess(admin);

(async () => {
  H.T.item = 'collect (بند منفصل)';

  const r = await call('GET', '/api/collect/ops?period=' + MONTH, { cookie: C });
  ok('GET /api/collect/ops بيرد ٢٠٠', r.status === 200, r.status + ' ' + r.body.slice(0, 200));
  const rows = (r.json && r.json.rows) || [];
  ok('قايمة التحصيلات فيها النقلة (مش فاضية)', rows.length === 1 && rows[0].code === 'EV-OP1', JSON.stringify(rows.map((x) => x.code)));
  const row = rows[0] || {};
  ok('اسم العميل من العرض/الطرف', row.client === 'شركة أ', row.client);
  ok('موظف الأوبريشن من العربية', row.ops_emp === 'أحمد', row.ops_emp);
  ok('المستحق = ٢٠٠٠٠ (٢٠ × ١٠٠٠)', row.due === 20000, row.due);
  ok('المحصّل = ٨٠٠٠ من القيد المعتمد', row.collected === 8000, row.collected);
  ok('المتبقي = ١٢٠٠٠', row.left === 12000, row.left);
  ok('إجماليات القايمة متطابقة', r.json.totals && r.json.totals.due === 20000 && r.json.totals.collected === 8000 && r.json.totals.left === 12000, JSON.stringify(r.json.totals));

  const rate = await call('GET', '/api/collect/rate?period=' + MONTH, { cookie: C });
  ok('تقرير نسبة التحصيل: مفوتر ٢٠٠٠٠ · محصّل ٨٠٠٠ · ٤٠٪', rate.json && rate.json.invoiced === 20000 && rate.json.collected === 8000 && rate.json.rate === 40, JSON.stringify(rate.json && { i: rate.json.invoiced, c: rate.json.collected, r: rate.json.rate }));

  H.done('collect');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
