'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// ============================================================================
// إثبات سلوك — UJ-AGENT-02 (بند ١٣٧) وكلاء ديزل (#/agents)
//
// البند معناه: الشاشة بتعرض لكل وكيل مين سجّله، مين فيهم اشتغل فعلاً،
// نقلاته، وعمولته المستحقة (تسجيل + نسبة من قيمة نقلات اللي سجّلهم) ناقص المدفوع.
// مش «الصفحة بتفتح».
//
// الحساب بالإيد:
//   الوكيل سجّل سائق + مورد (٢) → الاتنين اشتغلوا → عمولة تسجيل = ٢ × ٥٠٠ = ١٠٠٠
//   نقلة واحدة مسلَّمة عليها إثبات تسليم: مورد ٨٠٠ × ٢٠ = ١٦٠٠٠ → ٢٪ = ٣٢٠
//   إجمالي المستحق = ١٣٢٠ · مدفوع ٢٠٠ · الرصيد = ١١٢٠
// ============================================================================
const H = require('./_evharness').boot('agents');
const { ok, ins, call } = H;

const p2 = (n) => String(n).padStart(2, '0');
const now = new Date();
const TODAY = now.getFullYear() + '-' + p2(now.getMonth() + 1) + '-' + p2(now.getDate());
const MONTH = TODAY.slice(0, 7);

// ---------- إدخال حقيقي ----------
ins('agents', { code: 'AG-001', name: 'وكيل المنصورة', phone: '01000000137', area: 'المنصورة', status: 'نشط', reg_fee: 500, trip_pct: 2, join_date: TODAY, created_at: TODAY });
ins('parties', { code: 'EV-C1', name: 'شركة العميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'EV-S1', name: 'مالك العربية', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('drivers', { code: 'EV-D1', name: 'سائق الوكيل', phone: '01000000138', status: 'نشط', approval: 'معتمد', license_status: 'سارية', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'في عملية', tons: 40, base_place: 'المنصورة', work_areas: 'الدقهلية', type: 'قلاب', supplier: 'EV-S1', driver: 'EV-D1', approval: 'معتمد', is_test: 0 });
// ربط العربية بالوكيل + ربط السائق بالعربية (جداول الربط الحقيقية)
ins('truck_agents', { agent: 'AG-001', truck: 'EV-T1', status: 'active' });
ins('driver_links', { truck: 'EV-T1', driver: 'EV-D1', status: 'active' });
ins('offers', { code: 'EV-OF1', date: TODAY, client: 'EV-C1', from_place: 'المنصورة', to_place: 'القاهرة', tons: 20, status: 'تم الاتفاق', approval: 'معتمد', is_test: 0 });
ins('operations', { code: 'EV-OP1', offer: 'EV-OF1', truck: 'EV-T1', driver: 'EV-D1', status: 'تم التسليم', start_date: MONTH + '-03', delivery_date: MONTH + '-04', on_time: 'نعم', c_rate: 1000, s_rate: 800, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', approval: 'معتمد', is_test: 0, settled: 'لا' });
// إثبات التسليم (شرط استحقاق العمولة) — نفس الجدول اللي رفع الملفات بيكتب فيه
ins('attachments', { entity: 'operations', ref_code: 'EV-OP1', kind: 'إثبات تسليم (POD)', name: 'pod.pdf', filename: 'pod.pdf', stored: 1, at: TODAY });
ins('agent_payouts', { agent: 'AG-001', amount: 200, date: TODAY, note: 'دفعة أولى', by_name: 'ev-admin', at: TODAY });

const admin = H.user('ev-admin', 'admin');
const exec = H.user('ev-exec', 'executive');
const C = H.sess(admin), CE = H.sess(exec);

(async () => {
  H.T.item = 'UJ-AGENT-02 (١٣٧)';

  const r = await call('GET', '/api/agents', { cookie: C });
  ok('GET /api/agents بيرد ٢٠٠', r.status === 200, r.status + ' ' + r.body.slice(0, 160));
  const rows = Array.isArray(r.json) ? r.json : (r.json && r.json.rows) || [];
  const a = rows.find((x) => x.code === 'AG-001');
  ok('الوكيل ظاهر في الشاشة', !!a, JSON.stringify(rows.map((x) => x.code)));
  ok('الاسم والحالة', a && a.name === 'وكيل المنصورة' && a.status === 'نشط', a && JSON.stringify({ name: a.name, status: a.status }));

  ok('سجّل ٢ (سائق + مورد)', a && a.recruits === 2, a && a.recruits);
  ok('الاتنين اشتغلوا (activated = ٢)', a && a.activated === 2, a && a.activated);
  ok('نقلات الوكيل = ١ (المسلَّمة بإثبات تسليم)', a && a.trips === 1, a && a.trips);
  ok('العمولة المستحقة = ١٣٢٠ (١٠٠٠ تسجيل + ٣٢٠ نسبي)', a && a.earned === 1320, a && JSON.stringify({ earned: a.earned }));
  ok('المدفوع = ٢٠٠', a && a.paid === 200, a && a.paid);
  ok('الرصيد = ١١٢٠', a && a.balance === 1120, a && a.balance);

  // التفاصيل: النقلة نفسها وحساب عمولتها
  const det = await call('GET', '/api/agents/AG-001', { cookie: C });
  ok('صفحة الوكيل بترد ٢٠٠', det.status === 200, det.status + ' ' + det.body.slice(0, 160));
  const tr = ((det.json && det.json.trips) || []).find((x) => x.code === 'EV-OP1');
  ok('النقلة ظاهرة بعمولتها ٣٢٠', tr && tr.commission === 320, JSON.stringify(tr || {}).slice(0, 200));
  ok('قيمة النقلة من سعر المورد = ١٦٠٠٠', tr && tr.value === 16000, tr && tr.value);
  const rec = ((det.json && det.json.recruits) || []);
  ok('السائق والمورد في قايمة المسجَّلين', rec.some((x) => x.code === 'EV-D1') && rec.some((x) => x.code === 'EV-S1'), JSON.stringify(rec.map((x) => x.code)));

  // الشاشة للإدارة بس
  const ops = H.user('ev-ops', 'operations');
  const denied = await call('GET', '/api/agents', { cookie: H.sess(ops) });
  ok('دور التشغيل ممنوع من شاشة الوكلاء (٤٠٣)', denied.status === 403, denied.status);

  H.done('agents');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
