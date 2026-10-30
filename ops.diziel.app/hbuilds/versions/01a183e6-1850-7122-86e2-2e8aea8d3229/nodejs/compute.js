'use strict';
const M = require('./meta'); const D = require('./db');

const todayISO = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86400000).toISOString().slice(0, 10);
const N = (v) => (v === null || v === undefined || v === '' || Number.isNaN(+v)) ? 0 : +v;
const blank = (v) => v === null || v === undefined || v === '';
const sum = (arr, f) => arr.reduce((s, x) => s + N(f(x)), 0);
// تقريب لأقرب قرش بدون أخطاء الكسور العشرية (3526.875 → 3526.88 وليس 3526.87)
const round2 = (x) => { if (!Number.isFinite(x)) return x; const a = Math.abs(x); let r = +(Math.round(+(a + 'e2')) + 'e-2'); if (Number.isNaN(r)) r = Math.round(a * 100) / 100; return x < 0 ? -r : r; };
// ضرب رقمين عشريين بدقة كاملة (وزن × نولون، مبلغ × نسبة) ثم التقريب لأقرب قرش
const mul = (a, b) => { const x = N(a), y = N(b); if (!Number.isFinite(x) || !Number.isFinite(y)) return 0; const pr = BigInt(Math.round(x * 1e4)) * BigInt(Math.round(y * 1e6)); const neg = pr < 0n; const cents = ((neg ? -pr : pr) + 50000000n) / 100000000n; return (neg ? -1 : 1) * Number(cents) / 100; };
const FIN_OP = new Set(['تم التسليم', 'مقفلة مالياً']);
const ACTIVE = new Set(['جاري التنفيذ', 'تم التحميل', 'في الطريق']);
const FLEX_CLASSES = ['مقاول', 'مكتب'];   // تصنيفات العميل اللي ضريبتها اختيارية وعمولتها منفصلة عن النولون
const classOf = (p) => p ? (p.tax_class || (p.type === 'عميل باطن' ? 'مقاول' : 'شركة')) : '';   // تصنيف العميل الحالي (الفارغ: الباطن مقاول، والمباشر شركة)
const POD_KIND = 'إثبات تسليم (POD)';
const ST = { none: '', wait: 'غير مستحق بعد', price: 'ناقص نولون المورد', pod: 'ناقص إثبات التسليم', qty: 'ناقص اعتماد الكمية', ready: 'جاهز للتسوية', ok: 'معتمد للصرف', rent: 'فواتير إيجار دورية' };   // مراحل استحقاق المورد

let cache = null, cacheV = -1, cacheDay = '';
const CU_WAIT = 'بانتظار الاعتماد', CU_NO = 'مرفوضة';
// ---- العطلات: أيام تعطيل السيارة في التحميل أو التعتيق بعد أيام السماح ----
const dayTxt = (n) => { n = +n || 0; return n === 0 ? 'بدون سماح' : n === 1 ? 'يوم' : n === 2 ? 'يومين' : n === 0.5 ? 'نصف يوم' : `${n} أيام`; };
const detHas = (x) => !!x && (!!x.det_on || N(x.det_rate) > 0 || N(x.c_det_rate) > 0 || N(x.det_rate_s) > 0 || N(x.s_det_rate) > 0 || !blank(x.det_free_load) || !blank(x.det_free_unload));
const detOn = (x) => x.det_on || M.DET_PLACES[0];
// نص الشرط من غير أسعار: يتعرض لكل الأطراف
// سماح المورد منفصل عن سماح العميل. الخانة الفاضية = نفس سماح العميل
const detFree = (x, side) => side === 's' ? { load: blank(x.det_free_load_s) ? N(x.det_free_load) : N(x.det_free_load_s), unload: blank(x.det_free_unload_s) ? N(x.det_free_unload) : N(x.det_free_unload_s) } : { load: N(x.det_free_load), unload: N(x.det_free_unload) };
function detTerms(x, side) { if (!detHas(x)) return ''; const on = detOn(x), fr = detFree(x, side); const parts = []; if (on.includes('التحميل')) parts.push('التحميل: ' + (fr.load ? 'سماح ' + dayTxt(fr.load) : 'بدون سماح')); if (on.includes('التعتيق')) parts.push('التعتيق: ' + (fr.unload ? 'سماح ' + dayTxt(fr.unload) : 'بدون سماح')); return parts.join(' • '); }
// الأيام المحتسبة = (أيام الانتظار − السماح) في كل مكان العطلة بتتحسب فيه. أي كسر من يوم جديد بعد السماح بيتحسب يوم كامل
const dayUp = (n) => n <= 0 ? 0 : Math.ceil(n - 1e-9);
function detDays(x, load, unload, side) { const on = detOn(x), fr = detFree(x, side); const a = on.includes('التحميل') ? dayUp(N(load) - fr.load) : 0, b = on.includes('التعتيق') ? dayUp(N(unload) - fr.unload) : 0; return { load: a, unload: b, total: a + b }; }   // عهدة سجّلها الأوبريشن: تنتظر قرار الحسابات
// ---- طريقة الحساب: بالوزن / بالعدد / إيجار يومي / شهري (بالكمية)، أو مبلغ مقطوع للنقلة. الخانة الفاضية = حساب قديم ----
const BASE = M.BASE_CUR; const curOf = (v) => v || BASE;   // الفاضي = عملة الأساس (الجنيه)
const calcBasis = (x) => !!x && !!x.calc && x.calc !== M.CALC_LUMP;      // حساب بالكمية
const calcUnit = (x) => M.CALC_UNIT[x && x.calc] || '';
const qtyTxt = (n, u) => `${+(+n).toFixed(3)} ${u}`;
// ---- الإيجار الطويل بفاتورة كل شهر: حساب النقلة = مجموع فواتير الإيجار المعتمدة (كل فاتورة بسعرها وقت الاعتماد) + الإضافات على النقلة ----
const isPeriodic = (x) => !!x && M.RENT_CALCS.includes(x.calc) && (x.bill_cycle === M.CYCLE_MONTH || (x.calc === 'إيجار شهري' && !x.bill_cycle));
const addMonths = (iso, n) => { const [y, m, d] = String(iso).split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); };
const round3 = (x) => Math.round(x * 1000) / 1000;
// الفترة التالية للفوترة: من اليوم التالي لآخر فترة متفوترة (أو من بدء التشغيل) لمدة شهر، وتقف عند تاريخ انتهاء الإيجار لو النقلة اتسلّمت. شهر كامل = 1، وجزء الشهر = الأيام ÷ 30
function rentNext(o, bills, today) {
  const last = bills.filter(b => !b._void && !b._no).reduce((m, b) => b.to_date && b.to_date > m ? b.to_date : m, ''); const from = last ? addDays(last, 1) : (o.start_date || today);
  const end = FIN_OP.has(o.status) ? (o.delivery_date || today) : null; if (end && from > end) return null;
  let to = addDays(addMonths(from, 1), -1), full = true; if (end && to > end) { to = end; full = false; }
  const days = dayDiff(to, from) + 1; return { from, to, days, qty: o.calc === 'إيجار يومي' ? days : full ? 1 : round2(days / 30), due: to <= today };
}
// نص البند من غير أسعار (يتعرض لكل الأطراف): الطريقة + الكمية المتفق عليها، وللنقلة الكمية الفعلية وحالتها
function calcTerms(x, trip) {
  if (!x || !x.calc) return ''; if (x.calc === M.CALC_LUMP) return M.CALC_LUMP; const u = calcUnit(x); const parts = [x.calc];
  if (N(x.qty_plan) > 0) parts.push(`المتفق عليه ${qtyTxt(x.qty_plan, u)}${trip ? '' : ' للشاحنة'}`);
  if (isPeriodic(x)) { parts.push(M.CYCLE_MONTH); if (trip) parts.push(`المفوتر ${qtyTxt(x.rent_billed || 0, u)}`); return parts.join(' • '); }
  if (trip) parts.push(N(x.tons) > 0 ? `الفعلي ${qtyTxt(x.tons, u)} (${x.qty_status})` : 'الفعلي يتسجل بعد التحميل'); else parts.push('المحاسبة على الكمية الفعلية بعد التحميل');
  return parts.join(' • ');
}
// الكمية للأطراف (العميل / المورد / السائق): الطريقة، المتفق عليه، والفعلي بعد اعتماده
function calcView(o) { if (!o || !o.calc) return null; const b = calcBasis(o); return { calc: o.calc, unit: calcUnit(o), terms: o.calc_terms || calcTerms(o, true), plan: b && N(o.qty_plan) > 0 ? +o.qty_plan : null, actual: b && !o._periodic && N(o.tons) > 0 ? +o.tons : null, status: b ? o.qty_status || '' : '', billed: o._periodic ? N(o.rent_billed) : null }; }
function computeAll() {
  const v = D.getVersion(), day = todayISO();
  if (cache && cacheV === v && cacheDay === day) return cache;
  const S = D.getSettings(); const today = day;
  const R = {}; for (const e of Object.keys(M.entities)) R[e] = D.allRows(e);
  const by = (arr) => new Map(arr.map(r => [r.code, r]));
  const emp = by(R.employees), par = by(R.parties), trk = by(R.trucks), drv = by(R.drivers), off = by(R.offers), ops = by(R.operations);

  // ---- ledger ----
  for (const r of R.ledger) {
    const p = par.get(r.party); const inv = r.type === 'فاتورة عميل' || r.type === 'فاتورة مورد'; const wht = M.WHT_TYPES.includes(r.type); r._wht = wht; const pay = r.type === 'تحصيل من عميل' || r.type === 'سداد لمورد' || wht;   // الخصم الضريبي بينقص الرصيد زي الدفعة، لكنه مش نقدية
    r.party_name = p ? p.name : (r.party ? 'كود غير موجود' : ''); r.party_type = p ? p.type : ''; r.cur = curOf(r.currency); r.currency = r.cur;
    r.vat = inv ? mul(r.net, blank(r.vat_rate) ? S.vat_rate : r.vat_rate) : null;
    r.total = blank(r.net) ? null : round2(N(r.net) + N(r.vat));
    r._void = r.void === 'نعم'; r.state = r._void ? 'ملغى' : 'سارٍ';                 // القيد الملغى يفضل في السجل لكنه لا يدخل في أي حساب
    r.invoice = inv && !r.merged && !r._void ? r.total : null; r.payment = pay && !r._void ? r.total : null;   // الفاتورة القديمة المدمجة في حساب النقلة لا تُحسب مرتين
    r.due = inv && r.date && p ? addDays(r.date, N(p.credit_days)) : null;
    const isCl = r.type === 'فاتورة عميل' || M.PAY_C.includes(r.type);
    r.check = blank(r.date) || blank(r.type) || blank(r.net) ? 'ناقص (تاريخ/نوع/مبلغ)' : !p ? 'كود الطرف غير موجود'
      : isCl && !p.type.startsWith('عميل') ? 'النوع لا يناسب الطرف (ليس عميلاً)' : !isCl && p.type.startsWith('عميل') ? 'النوع لا يناسب الطرف (عميل)'
      : pay && !wht && blank(r.method) ? 'اختر طريقة الدفع' : r.operation && !ops.has(r.operation) ? 'كود العملية غير موجود' : 'سليم';
    if (r.merged) r.check = 'سليم'; if (r._void) r.check = 'ملغى';
  }
  const ledByParty = new Map(), ledByOp = new Map();
  for (const r of R.ledger) { if (r._void) continue; (ledByParty.get(r.party) || ledByParty.set(r.party, []).get(r.party)).push(r); if (r.operation) (ledByOp.get(r.operation) || ledByOp.set(r.operation, []).get(r.operation)).push(r); }

  // ---- المقطورات وربطها بالقاطرات ----
  const trl = by(R.trailers); const trlTruck = new Map(); for (const t of R.trucks) if (t.trailer && !trlTruck.has(t.trailer)) trlTruck.set(t.trailer, t);
  for (const x of R.trailers) { x.dims = [x.len_m, x.width_m, x.height_m].some(v => !blank(v)) ? [x.len_m, x.width_m, x.height_m].map(v => blank(v) ? '؟' : String(+v)).join(' × ') + ' م' : ''; const sp = par.get(x.supplier); x.supplier_name = sp ? sp.name : (x.supplier ? 'كود غير موجود' : ''); const ow = par.get(x.owner); x.owner_name = ow ? ow.name : (x.owner ? 'كود غير موجود' : ''); const tk = trlTruck.get(x.code); x.truck = tk ? tk.code : ''; x.truck_plate = tk ? tk.head_plate : '';
    const ds = [x.license_exp, x.insurance_exp].filter(v => !blank(v)).sort(); x.days_left = ds.length ? dayDiff(ds[0], today) : null; x.license_status = !ds.length ? 'غير مسجل' : x.days_left < 0 ? 'منتهي' : x.days_left <= S.alert_days ? 'ينتهي قريباً' : 'ساري'; x.approval = x.approval || 'معتمد'; }
  // ---- trucks ----
  const cat = (t) => { if (blank(t)) return ''; let c = ''; for (const [n, m] of M.LOAD_CATS) if (+t >= m) c = n; return c; };
  for (const t of R.trucks) {
    const sp = par.get(t.supplier), o1 = par.get(t.owner1), o2 = par.get(t.owner2), oe = emp.get(t.ops_emp);
    t.supplier_name = sp ? sp.name : (t.supplier ? 'كود غير موجود' : ''); t.owner1_name = o1 ? o1.name : (t.owner1 ? 'كود غير موجود' : ''); t.owner2_name = o2 ? o2.name : (t.owner2 ? 'كود غير موجود' : '');
    t.ops_name = oe ? oe.name : (t.ops_emp ? 'كود غير موجود' : ''); t.load_cat = cat(t.tons);
    const tl = trl.get(t.trailer); t.trailer_plate = tl ? tl.plate : ''; t.trailer_exp = tl ? tl.license_exp || null : null;
    const ds = [t.head_exp, t.trailer_exp, t.insurance_exp].filter(x => !blank(x)); t.nearest_exp = ds.length ? ds.sort()[0] : null; t.days_left = t.nearest_exp ? dayDiff(t.nearest_exp, today) : null;
    t.license_status = !t.nearest_exp ? 'غير مسجل' : t.days_left < 0 ? 'منتهي' : t.days_left <= S.alert_days ? 'ينتهي قريباً' : 'ساري';
    const trailer = (t.type || '').startsWith('تريلا');
    t.missing = ['type', 'status', 'brand', 'year', 'chassis', 'motor', 'tons', 'supplier', 'head_exp', 'insurance_exp', 'ops_emp'].filter(k => blank(t[k])).length + (trailer ? ['trailer', 'trailer_exp'].filter(k => blank(t[k])).length : 0);
    t.completeness = t.missing === 0 ? 'مكتمل' : `ناقص (${t.missing})`; t.approval = t.approval || 'معتمد';
    // المورد هو المسؤول عن إجمالي حساب الشاحنة. المالك بيان اختياري، والنظام لا يسجّل نسب ملكية
    t.own_check = blank(t.supplier) ? 'ناقص المورد' : !sp || (!blank(t.owner1) && !o1) || (!blank(t.owner2) && !o2) ? 'كود غير موجود' : !blank(t.owner1) && t.owner1 === t.owner2 ? 'المالكان متطابقان' : sp.type !== 'مورد' ? 'الكود ليس مورداً' : 'سليم';
    { const dm = (x) => x && [x.len_m, x.width_m, x.height_m].some(v => !blank(v)) ? [x.len_m, x.width_m, x.height_m].map(v => blank(v) ? '؟' : String(+v)).join(' × ') + ' م' : ''; t.dims = dm(tl) || dm(t); }   // أبعاد المقطورة المربوطة لو متسجلة، وإلا أبعاد الشاحنة نفسها
  }
  // ---- drivers ----
  for (const d of R.drivers) {
    const sp = par.get(d.supplier); d.supplier_name = sp ? sp.name : (d.supplier ? 'كود غير موجود' : '');
    const dl = blank(d.license_exp) ? null : dayDiff(d.license_exp, today);
    d.license_status = dl === null ? 'غير مسجل' : dl < 0 ? 'منتهية' : dl <= S.alert_days ? 'تنتهي قريباً' : 'سارية';
    d.missing = ['national_id', 'phone', 'license_no', 'license_class', 'license_exp', 'status'].filter(k => blank(d[k])).length;
    d.completeness = d.missing === 0 ? 'مكتمل' : `ناقص (${d.missing})`; d.approval = d.approval || 'معتمد';
  }
  // ---- العُهد والعجز: مجموع العُهد السارية والعجز المعتمد لكل نقلة (هو اللي بيتخصم في حسابها) ----
  const custC = new Map(), custS = new Map(), shC = new Map(), shS = new Map(); const addTo = (m, k, v) => { if (N(v)) m.set(k, round2((m.get(k) || 0) + N(v))); };
  for (const x of R.custody) { x._void = x.void === 'نعم'; x._wait = !x._void && x.review === CU_WAIT; x._no = !x._void && x.review === CU_NO; x.state = x._void ? 'ملغاة' : x._wait ? CU_WAIT : x._no ? CU_NO : 'سارية'; x._on = !x._void && !x._wait && !x._no; if (!x._on) continue;   // المعلّقة والمرفوضة والملغاة لا تدخل حساب النقلة
    if (x.side !== 'المورد فقط') addTo(custC, x.operation, x.amount); if (x.side !== 'العميل فقط') addTo(custS, x.operation, x.amount); }
  for (const x of R.shortages) { if (x.status !== 'معتمد') continue; addTo(shC, x.operation, x.c_amount); addTo(shS, x.operation, x.s_amount); }
  // ---- operations ----
  const pods = new Map(D.db.prepare("SELECT ref_code, COUNT(*) c FROM attachments WHERE entity='operations' AND kind=? GROUP BY ref_code").all(POD_KIND).map(r => [r.ref_code, r.c]));   // إثباتات التسليم المرفوعة لكل نقلة
  const rentBy = new Map(); for (const b of R.rent_bills || []) { b._void = b.void === 'نعم'; b._wait = !b._void && b.review === M.RB_WAIT; b._no = !b._void && b.review === M.RB_NO; b._on = !b._void && !b._wait && !b._no; b.state = b._void ? M.RB_VOID : b._wait ? M.RB_WAIT : b._no ? M.RB_NO : M.RB_OK; (rentBy.get(b.operation) || rentBy.set(b.operation, []).get(b.operation)).push(b); }
  const opsByOffer = new Map(); const activeByTruck = new Map();   // فهارس بتتبني مرة واحدة: كل حسبة بعدها بتاخد من الفهرس بدل ما تلف على كل النقلات
  for (const o of R.operations) { (opsByOffer.get(o.offer) || opsByOffer.set(o.offer, []).get(o.offer)).push(o); if (ACTIVE.has(o.status)) activeByTruck.set(o.truck, (activeByTruck.get(o.truck) || 0) + 1); }
  for (const o of R.operations) {
    const of_ = off.get(o.offer); const cl = of_ ? par.get(of_.client) : null; const t = trk.get(o.truck); const d = drv.get(o.driver);
    o.c_custody = custC.get(o.code) ?? null; o.s_custody = custS.get(o.code) ?? null; o.c_short = shC.get(o.code) ?? null; o.s_short = shS.get(o.code) ?? null;
    o.client = of_ ? of_.client : ''; o.client_name = cl ? cl.name : ''; o.client_type = cl ? cl.type : ''; o.from_place = of_ ? of_.from_place : ''; o.to_place = of_ ? of_.to_place : '';
    const se = cl ? emp.get(cl.sales_emp) : null; o.sales_emp = cl ? cl.sales_emp || '' : ''; o.sales_emp_name = se ? se.name : '';
    o.plate = t ? t.head_plate : ''; o.supplier = o.supplier_snap || (t ? t.supplier || '' : ''); const osp = par.get(o.supplier); o.supplier_name = osp ? osp.name : (o.supplier ? 'كود غير موجود' : '');
    const oe = t ? emp.get(t.ops_emp) : null; o.ops_emp = t ? t.ops_emp || '' : ''; o.ops_emp_name = oe ? oe.name : '';
    o.driver_name = d ? d.name : '';
    o._o1 = o.owner1_snap || (t ? t.owner1 : ''); o._o2 = o.owner2_snap || (t ? t.owner2 : '');
    // ---- حساب النقلة بالطريقة المعتمدة ----
    //   الإجمالي للعميل  = الوزن × نولون العميل + بياتات + عطلات + رسوم طريق + عمولة ديزل
    //   الإجمالي للمورد  = الوزن × نولون المورد + بياتات + عطلات + رسوم طريق + إكرامية
    //   القيمة النهائية = الإجمالي (+ الضريبة للعميل) − (عهدة + خصم مكتب + عجز)   |   الرصيد = مجموع القيم النهائية − الدفعات
    // الكمية: نقلة قديمة من غير طريقة حساب = الوزن لو مكتوب وإلا مبلغ مقطوع. نقلة بطريقة حساب بالكمية = الكمية الفعلية بعد اعتمادها، وقبل الاعتماد الحساب تقديري بالكمية المتفق عليها. المبلغ المقطوع = 1
    const basis = calcBasis(o), qAct = N(o.tons) > 0 ? N(o.tons) : null, qPlan = N(o.qty_plan) > 0 ? N(o.qty_plan) : null;
    o.qty_status = !basis ? '' : qAct == null ? M.QTY_NONE : (o.qty_review || M.QTY_OK); o._qty_ok = basis && o.qty_status === M.QTY_OK; o._qty_wait = basis && o.qty_status === M.QTY_WAIT; o._qty_need = basis && !o._qty_ok;
    const qty = !o.calc ? (qAct ?? 1) : !basis ? 1 : o._qty_ok ? qAct : (qPlan ?? 1);
    const qtyS = o.calc && o.s_calc === M.CALC_LUMP ? 1 : qty;      // المورد بمبلغ مقطوع والعميل بالكمية
    o.qty = !o.calc ? qAct : qty; o.calc_terms = calcTerms(o, true); o._qc = !o.calc ? qAct : basis ? qty : null; o._qs = !o.calc ? qAct : basis && o.s_calc !== M.CALC_LUMP ? qty : null;   // الكمية الظاهرة في كشف كل جانب
    const hasC = !blank(o.c_rate), hasS = !blank(o.s_rate);
    // العملات: حساب العميل، حساب المورد، والعمولة (الفاضي = نفس عملة العميل). العمولة بعملة مختلفة لها حساب منفصل (kinv) ومش بتدخل إجمالي العميل
    const cc = curOf(o.c_cur), sc = curOf(o.s_cur), kc = curOf(o.k_cur || o.c_cur); o.c_cur = cc; o.s_cur = sc; o.k_cur = kc; const kx = hasC && kc !== cc; o._kx = kx; o._fx = cc !== BASE || sc !== BASE || kc !== BASE;
    o.cargo = o.cargo || (of_ ? of_.cargo || '' : ''); const otl = trl.get(o.trailer_code); o.trailer = otl ? otl.plate : (t ? t.trailer_plate || '' : '');
    // العمولة: مبلغ مكتوب، أو نسبة من النولون (الوزن × نولون العميل). للمقاول والمكتب فقط، والشركة عمولتها داخل النولون (الخادم بيرفض إدخالها)
    const periodic = isPeriodic(o); o._periodic = periodic; o._rent_all = periodic ? (rentBy.get(o.code) || []) : []; o._bills = o._rent_all.filter(b => b._on); o.rent_billed = null; o.rent_status = ''; o.rent_until = null; o._rent_due = false; o._rent_wait = 0;
    if (periodic) { o.qty_status = ''; o._qty_ok = o._qty_wait = o._qty_need = false; }   // الكمية في الإيجار الدوري بتيجي من الفواتير، مش من خانة الوزن
    const nolonC = mul(qty, o.c_rate);
    o.commission_amt = !hasC ? null : N(o.commission_pct) !== 0 && !kx ? mul(nolonC, o.commission_pct) : N(o.commission);
    // العطلات: الأيام المسجلة تدخل الحساب بعد اعتماد مدير التشغيل فقط. عطلة العميل = الأيام المحتسبة × سعر يوم العميل، وللمورد بسعر يومه
    const dRec = N(o.det_load_days) > 0 || N(o.det_unload_days) > 0; const dd = detDays(o, o.det_load_days, o.det_unload_days), ds = detDays(o, o.det_load_days, o.det_unload_days, 's');
    o.det_days = dRec ? dd.total : null; o.det_days_s = dRec ? ds.total : null; o.det_terms_s = detTerms(o, 's'); o.det_status = dRec ? (o.det_review || M.DET_OK) : ''; o._det_on = dRec && o.det_status === M.DET_OK; o._det_wait = dRec && o.det_status === M.DET_WAIT; o.det_terms = detTerms(o);
    o.c_det = hasC ? (o._det_on ? mul(dd.total, o.c_det_rate) : 0) : null; o.s_det = hasS ? (o._det_on ? mul(ds.total, o.s_det_rate) : 0) : null;
    o.client_price = hasC ? round2(nolonC + N(o.c_overnight) + N(o.c_det) + N(o.c_road) + (kx ? 0 : o.commission_amt)) : null;
    o.supplier_price = hasS ? round2(mul(qtyS, o.s_rate) + N(o.s_overnight) + N(o.s_det) + N(o.s_road) + N(o.s_tip)) : null;
    // تصنيف العميل ونسبة الضريبة بيتثبتوا على النقلة وقت إنشائها: تغيير تصنيف العميل أو نسبة الضريبة بعدين لا يغيّر حساب النقلات القديمة
    const tc = o.c_class || classOf(cl); o.c_class = tc; const vr = blank(o.c_vat_rate) ? N(S.vat_rate) : N(o.c_vat_rate); o.c_vat_rate = hasC || !blank(o.c_vat_rate) ? vr : null;
    o._vat = hasC && o.c_vat === 'نعم';     // الأسعار قبل الضريبة لكل العملاء: الضريبة تدخل الحساب بعد ما الحسابات تأكدها على الفاتورة فقط، وبتتحسب على إجمالي الفاتورة
    o.c_vat_amt = o._vat ? mul(o.client_price, vr) : (hasC ? 0 : null); o.k_vat_amt = kx && o._vat ? mul(o.commission_amt, vr) : 0;
    if (periodic) {   // كل فاتورة بسعرها (المثبّت وقت الاعتماد، وقبله سعر النقلة الحالي). إجماليات النقلة = مجموع الفواتير المعتمدة + الإضافات
      const pct = kx ? 0 : N(o.commission_pct); let cN = 0, cC = 0, cV = 0, sT = 0, q = 0; const u = calcUnit(o);
      for (const b of o._rent_all) { const cr = blank(b.c_rate) ? o.c_rate : b.c_rate, sr = blank(b.s_rate) ? o.s_rate : b.s_rate; b.unit = u; b.c_rate = blank(cr) ? null : N(cr); b.s_rate = blank(sr) ? null : N(sr);
        b._c_net = b.c_rate == null ? null : mul(b.qty, b.c_rate); b._c_comm = b._c_net != null && pct !== 0 ? mul(b._c_net, pct) : 0; b.c_total = b._c_net == null ? null : round2(b._c_net + b._c_comm); b.c_vat = b.c_total == null ? null : b.vat === 'نعم' ? mul(b.c_total, vr) : 0;   // كل فاتورة إيجار ضريبتها بتتأكد لوحدها
        b.c_inv = b.c_total == null ? null : round2(b.c_total + b.c_vat);
        b.s_total = b.s_rate == null ? null : mul(b.qty, b.s_rate);
        if (b._on) { cN = round2(cN + N(b._c_net)); cC = round2(cC + b._c_comm); cV = round2(cV + N(b.c_vat)); sT = round2(sT + N(b.s_total)); q = round3(q + N(b.qty)); } }
      const xC = round2(N(o.c_overnight) + N(o.c_det) + N(o.c_road) + (pct !== 0 || kx ? 0 : N(o.commission))), xS = round2(N(o.s_overnight) + N(o.s_det) + N(o.s_road) + N(o.s_tip));
      o.commission_amt = !hasC ? null : pct !== 0 ? cC : N(o.commission); o.client_price = hasC ? round2(cN + cC + xC) : null; o.supplier_price = hasS ? round2(sT + xS) : null; o.c_vat_amt = hasC ? round2(cV + (o._vat ? mul(xC, vr) : 0)) : null;
      o.qty = q; o._qc = q; o._qs = q; o.rent_billed = q; o._xc = hasC ? xC : 0; o._xcv = o._vat ? mul(xC, vr) : 0; o._xs = hasS ? xS : 0; o.calc_terms = calcTerms(o, true);
      const nx = rentNext(o, o._rent_all, today); o._rent_next = nx; o._rent_wait = o._rent_all.filter(b => b._wait).length; o.rent_until = o._rent_all.filter(b => !b._void && !b._no).reduce((m, b) => b.to_date && b.to_date > (m || '') ? b.to_date : m, null);
    }
    o._cded = round2(N(o.c_custody) + N(o.c_office) + N(o.c_short)); o._sded = round2(N(o.s_custody) + N(o.s_office) + N(o.s_short));
    o.margin = hasC && hasS && cc === sc ? round2(o.client_price - o.supplier_price - N(o.other_costs)) : null;   // عملتين مختلفتين: مفيش ربحية من غير سعر صرف
    o.margin_pct = o.margin === null || o.supplier_price === 0 ? null : o.margin / o.supplier_price;
    o.approval = o.approval || 'معتمد'; o._due = o.approval === 'معتمد' && o.status !== 'ملغاة';      // لا مستحقات على عملية معلّقة أو ملغاة
    o._fin = FIN_OP.has(o.status);
    // ---- استحقاق المورد: لا يصبح مستحقاً للصرف إلا بعد التسليم + إثبات التسليم + اعتماد التسوية من الحسابات ----
    o._pod = pods.get(o.code) || 0; o.pod = o._pod ? `مرفوع (${o._pod})` : (o._fin ? 'ناقص' : '');
    o.vat_status = !hasC || !o._due ? '' : periodic ? (o._bills.length && o._bills.every(b => b.vat === 'نعم') ? M.VAT_YES : o._bills.some(b => blank(b.vat)) || !o._bills.length ? M.VAT_OPEN : o._bills.some(b => b.vat === 'نعم') ? M.VAT_YES : M.VAT_NO) : o.c_vat === 'نعم' ? M.VAT_YES : o.c_vat === 'لا' ? M.VAT_NO : M.VAT_OPEN;
    o._settled = o._due && o.settled === 'نعم'; o._spay = o._settled || (periodic && o._due);   // _spay: مستحق المورد داخل رصيده (تسوية معتمدة، أو إيجار دوري بفواتيره المعتمدة)
    if (periodic) { o._rent_due = o._due && o.status !== 'مقفلة مالياً' && !o._rent_wait && !!o._rent_next && o._rent_next.due; o.rent_status = !o._due ? '' : o._rent_wait ? M.RENT_WAIT : o._rent_due ? M.RENT_DUE : o._bills.length ? M.RENT_OK : M.RENT_NONE; }
    o.settle_status = !o._due ? ST.none : periodic ? ST.rent : o._settled ? ST.ok : !o._fin ? ST.wait : !hasS ? ST.price : !o._pod ? ST.pod : o._qty_need ? ST.qty : ST.ready;
    const lg = ledByOp.get(o.code) || []; const paid = (types, f) => round2(sum(lg.filter(x => types.includes(x.type) && f(x)), x => x.total));
    o.cinv = o._due && hasC ? round2(o.client_price + o.c_vat_amt - o._cded) : 0; o._clinked = paid(M.PAY_C, x => x.party === o.client && x.cur === cc); o.camt = o._clinked;
    o.kinv = o._due && kx ? round2(o.commission_amt + o.k_vat_amt) : (kx ? 0 : null); o._klinked = kx ? paid(M.PAY_C, x => x.party === o.client && x.cur === kc) : 0; o.kamt = kx ? o._klinked : null;
    o.sinv = o._due && hasS ? round2(o.supplier_price - o._sded) : 0; o._slinked = paid(M.PAY_S, x => x.party === o.supplier && x.cur === sc); o.samt = o._slinked;
    o.s_payable = o._spay ? o.sinv : 0;                                                          // المستحق للصرف فعلاً (بعد اعتماد التسوية)
    o._others = paid(M.PAY_S, x => x.party !== o.supplier);                                    // دفعات لملاك أو بروكر على نفس النقلة
    const busy = ACTIVE.has(o.status) && (activeByTruck.get(o.truck) || 0) > 1;
    const live = ACTIVE.has(o.status);   // تنبيهات التراخيص وتبعية السائق تخص العمليات الجارية فقط، لا العمليات المنتهية
    o.flag = o.approval === 'بانتظار الموافقة' ? '⏳ بانتظار موافقة الإدارة' : o.approval === 'مرفوض' ? 'مرفوضة من الإدارة' : o.status === 'جاري التنفيذ' && o.client_ok === 'بانتظار موافقة العميل' ? '⏳ بانتظار موافقة العميل على السيارة' : o.status === 'جاري التنفيذ' && o.client_ok === 'مرفوض' ? '⚠ العميل رفض السيارة' : !of_ || of_.status !== 'تم الاتفاق' ? '⚠ العرض ليس في حالة تم الاتفاق' : !t ? 'كود الشاحنة غير موجود' : live && t.license_status === 'منتهي' ? '⚠ ترخيص الشاحنة منتهي' : busy ? '⚠ الشاحنة في عملية أخرى جارية'
      : !d ? 'كود السائق غير موجود' : live && d.license_status === 'منتهية' ? '⚠ رخصة السائق منتهية'
      : !o.ops_emp ? '⚠ الشاحنة بلا موظف أوبريشن' : o._fin && blank(o.on_time) ? 'حدد: تمت في الميعاد؟' : o._fin && blank(o.c_rate) ? '⚠ منتهية ولم يُسجَّل نولون العميل' : o._qty_wait ? '⏳ الكمية الفعلية بانتظار الاعتماد' : o._fin && o._qty_need ? '⚠ الكمية الفعلية بعد التحميل لم تُعتمد' : o._rent_wait ? '⏳ فاتورة إيجار بانتظار اعتماد الحسابات' : o._rent_due ? '⏳ فاتورة إيجار مستحقة عن فترة انتهت' : o._fin && o._due && !o._spay && !o._pod ? '⚠ ناقص إثبات التسليم' : 'سليم';
  }
  // ---- السائق مستقل عن المورد: آخر شاحنة ومورد اشتغل معاهم (للعلم)، وسائقين كل مورد = اللي سجّلهم من تطبيقه + اللي اشتغلوا على شاحناته ----
  const supDrivers = new Map(); const addSD = (s, d) => { if (s && d) (supDrivers.get(s) || supDrivers.set(s, new Set()).get(s)).add(d); };
  { const lastOf = new Map(), nOf = new Map(); for (const o of R.operations) { if (o.status === 'ملغاة' || !o.driver) continue; nOf.set(o.driver, (nOf.get(o.driver) || 0) + 1); addSD(o.supplier, o.driver); const cur = lastOf.get(o.driver); if (!cur || (o.start_date || '') > (cur.start_date || '') || ((o.start_date || '') === (cur.start_date || '') && o.id > cur.id)) lastOf.set(o.driver, o); }
    for (const d of R.drivers) { const o = lastOf.get(d.code); d.last_plate = o ? o.plate || '' : ''; d.last_supplier_name = o ? o.supplier_name || '' : ''; d._last_truck = o ? o.truck : ''; d.trips = nOf.get(d.code) || 0; addSD(d.supplier, d.code); } }
  // ---- سجلات العُهد والعجز والنزاعات: بيانات النقلة المرتبطة ----
  const opInfo = (x) => { const o = ops.get(x.operation); x.route = o ? [o.from_place, o.to_place].filter(Boolean).join(' ← ') : ''; x.client_name = o ? o.client_name : ''; x.supplier_name = o ? o.supplier_name : ''; x.plate = o ? o.plate : ''; x.driver_name = o ? o.driver_name : ''; x.c_cur = o ? o.c_cur : BASE; x.s_cur = o ? o.s_cur : BASE; };
  for (const x of R.custody) { opInfo(x); x.cur = x.side === 'المورد فقط' ? x.s_cur : x.c_cur; }   // العهدة بعملة حساب الطرف اللي بتتخصم منه
  for (const x of R.tax_payments || []) { x._void = x.void === 'نعم'; x.state = x._void ? 'ملغى' : 'ساري'; }
  for (const x of R.rent_bills || []) { opInfo(x); const o = ops.get(x.operation); const cl = o ? par.get(o.client) : null; if (!o || !o._periodic) { x.unit = o ? calcUnit(o) : ''; x.c_total = x.c_vat = x.c_inv = x.s_total = null; } x.c_due = x._on && cl && x.c_inv != null ? addDays(x.date, N(cl.credit_days)) : null; }
  for (const x of R.shortages) opInfo(x);
  for (const x of R.incidents) { opInfo(x); const p = par.get(x.party), e = emp.get(x.owner); x.party_name = p ? p.name : ''; x.owner_name = e ? e.name : ''; x._open = !['تم الحل', 'مغلق بدون حل'].includes(x.status); x.age = x._open && x.date ? Math.max(0, dayDiff(today, x.date)) : null; }
  // ---- offers ----
  const rounds = new Map(D.db.prepare('SELECT offer, COUNT(*) c FROM offer_prices GROUP BY offer').all().map(r => [r.offer, r.c]));
  const leadOf = by(R.leads);
  for (const f of R.offers) { f.price_rounds = rounds.get(f.code) || 0; f.currency = curOf(f.currency); f.s_currency = curOf(f.s_currency); f.comm_currency = curOf(f.comm_currency || f.currency); f._fx = f.currency !== BASE || f.s_currency !== BASE || f.comm_currency !== BASE;
    const cl = par.get(f.client); const ld = !f.client && f.lead ? leadOf.get(f.lead) : null; const se = cl ? emp.get(cl.sales_emp) : ld ? emp.get(ld.sales_emp) : null; const oc = (opsByOffer.get(f.code) || []).length;   // عرض لفرصة (عميل محتمل) لسه ما اتحولتش لعميل
    f.client_name = cl ? cl.name : ld ? ld.name : (f.client ? 'كود غير موجود' : ''); f.client_type = cl ? cl.type : ld ? 'عميل محتمل' : ''; f.client_appr = cl ? (cl.approval || 'معتمد') : ''; f.sales_name = se ? se.name : '';
    f.total = blank(f.trucks_needed) || blank(f.price) ? null : round2(N(f.trucks_needed) * N(f.price)); f.ops_count = oc;
    f.det_terms = detTerms(f); f.det_terms_s = detTerms(f, 's'); f.calc_terms = calcTerms(f);
    f.approval = f.approval || 'معتمد';
    // فاتورة أمر الشغل: أول ما العرض يتحول لأمر شغل (تم الاتفاق ومعتمد) بتنزل في كشف العميل بإجمالي (الشاحنات × سعر الشاحنة). كل نقلة بتتفتح بتاخد مكان شاحنة بفاتورتها الفعلية،
    //   فالمتبقي هنا = الشاحنات اللي لسه ما اتنفذتش (مفيش حاجة بتتحسب مرتين). النقلة الملغاة بتطلع من الفاتورة. الإيجار بفاتورة كل شهر له فواتيره، فمش بيدخل هنا. السعر قبل الضريبة
    { const need = N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1; const taken = (opsByOffer.get(f.code) || []).filter(o => o._due || o.status === 'ملغاة').length;
      f._wo = f.status === 'تم الاتفاق' && f.approval === 'معتمد' && !!cl && cl.type.startsWith('عميل'); f.wo_left = f._wo ? Math.max(0, need - taken) : 0;
      f.wo_inv = f._wo && !isPeriodic(f) && N(f.price) > 0 ? mul(f.wo_left, f.price) : 0; }
    { const last =String(f.updated_at || f.created_at || f.date || '').slice(0, 10); f.idle_days = /^\d{4}-\d{2}-\d{2}$/.test(last) ? Math.max(0, dayDiff(today, last)) : null; }   // أيام من آخر حركة على العرض (للمتابعة)
    f.flag = f.approval === 'بانتظار الموافقة' ? '⏳ بانتظار موافقة الإدارة' : f.approval === 'مرفوض' && f.status !== 'مرفوض' ? 'مرفوض من الإدارة' : !cl && ld ? (f.status === 'تم الاتفاق' ? '⏳ حوّل العميل المحتمل لعميل قبل التشغيل' : 'سليم') : !cl ? 'كود العميل غير موجود' : !cl.type.startsWith('عميل') ? 'الكود المُدخل ليس عميلاً' : f.status === 'تم الاتفاق' && cl.approval && cl.approval !== 'معتمد' ? (cl.approval === 'مرفوض' ? '⚠ العميل مرفوض من الإدارة ولا يبدأ تشغيل' : '⏳ كمّل بيانات العميل واعتمده قبل التشغيل') : f.status === 'تم الاتفاق' && oc === 0 ? '⚠ تم الاتفاق ولم يُنشأ كود تنفيذ'
      : (f.status === 'مرفوض' || f.status === 'ملغي') && blank(f.reason) ? 'اكتب سبب الرفض / الإلغاء' : oc > 0 && f.status !== 'تم الاتفاق' ? '⚠ توجد عمليات والحالة ليست تم الاتفاق'
      : oc > N(f.trucks_needed) && !blank(f.trucks_needed) ? '⚠ عدد العمليات أكبر من الشاحنات المطلوبة' : 'سليم';
  }
  // ---- parties ----
  // فهرس نقلات كل طرف (بنفس ترتيب النقلات الأصلي): المستحقة للعميل، المستحقة للمورد، والمسلّمة لأي طرف له علاقة بالنقلة
  const dueByClient = new Map(), dueBySupplier = new Map(), finByParty = new Map(); const pushTo = (m, k, o) => { if (k) (m.get(k) || m.set(k, []).get(k)).push(o); };
  for (const o of R.operations) { if (o._due) { pushTo(dueByClient, o.client, o); pushTo(dueBySupplier, o.supplier, o); } if (o._fin) for (const k of new Set([o.client, o.supplier, o._o1, o._o2, o.broker])) pushTo(finByParty, k, o); }
  const woByClient = new Map(); for (const f of R.offers) if (f.wo_inv) pushTo(woByClient, f.client, f);   // فواتير أوامر الشغل (الشاحنات اللي لسه ما اتنفذتش)
  for (const p of R.parties) {
    const lg = ledByParty.get(p.code) || []; const se = emp.get(p.sales_emp); const isCl = p.type.startsWith('عميل');
    p.sales_name = se ? se.name : ''; p.approval = p.approval || 'معتمد';   // السجلات القديمة قبل نظام الموافقات معتمدة
    if (isCl && !p.tax_class) p.tax_class = p.type === 'عميل باطن' ? 'مقاول' : 'شركة';
    // المستحق = القيم النهائية لنقلات الطرف + أي مستحقات يدوية غير مرتبطة بنقلة. المدفوع = الدفعات.
    const mineT = ((isCl ? dueByClient : dueBySupplier).get(p.code) || []).slice().sort((a, b) => (a.start_date || '').localeCompare(b.start_date || '') || a.id - b.id);
    const trips = isCl ? mineT : mineT.filter(o => o._spay); p._trips = trips; const amt = (o) => isCl ? o.cinv : o.sinv;
    p._pending = isCl ? [] : mineT.filter(o => !o._spay && !blank(o.s_rate));   // نقلات المورد اللي لسه ما اتعتمدتش للصرف
    // الإيجار الدوري: كل فاتورة لها تاريخ استحقاقها، والإضافات والخصومات على النقلة نفسها بتاريخ بدء التشغيل
    const bAmt = (b) => N(isCl ? b.c_inv : b.s_total); const units = (o) => !o._periodic ? [[isCl ? o.start_date : (o.settled_at || o.start_date), amt(o)]] : [...o._bills.map(b => [b.date, bAmt(b)]), [o.start_date, round2(amt(o) - sum(o._bills, bAmt))]];
    // كل عملة رصيدها لوحدها: المستحق = نقلات الطرف بالعملة دي (+ العمولة اللي بعملة مختلفة عن النقلة) + المستحقات اليدوية. المدفوع = دفعات نفس العملة. مفيش تحويل بين العملات
    const tcur = (o) => isCl ? o.c_cur : o.s_cur; const linkedKey = isCl ? '_clinked' : '_slinked', paidKey = isCl ? 'camt' : 'samt'; const cdays = N(p.credit_days);
    const wos = isCl ? woByClient.get(p.code) || [] : []; p._wo = wos;
    const figures = (cur) => { const lgc = lg.filter(x => x.cur === cur), tr = trips.filter(o => tcur(o) === cur), kt = isCl ? trips.filter(o => o._kx && o.k_cur === cur) : [];
      const invoiced = round2(sum(lgc, x => x.invoice) + sum(tr, amt) + sum(kt, o => o.kinv) + sum(wos.filter(f => f.currency === cur), f => f.wo_inv)), paid = round2(sum(lgc, x => x.payment));
      const overdue = round2(Math.max(0, sum(lgc.filter(x => x.due && x.due < today), x => x.invoice) + sum([...tr.flatMap(units), ...kt.map(o => [o.start_date, o.kinv])].filter(([d]) => addDays(d || today, cdays) < today), x => x[1]) - paid));
      // الدفعات غير المربوطة بنقلة (على الحساب) تُوزَّع للعرض فقط: تسدد المستحقات اليدوية أولاً ثم النقلات من الأقدم للأحدث. الرصيد نفسه لا يتأثر.
      let pool = round2(sum(lgc.filter(x => !x.operation), x => x.payment) - sum(lgc, x => x.invoice)); const parts = kt.length ? [...tr.map(o => [o, 0]), ...kt.map(o => [o, 1])].sort((x, y) => (x[0].start_date || '').localeCompare(y[0].start_date || '') || x[0].id - y[0].id || x[1] - y[1]) : tr.map(o => [o, 0]);
      for (const [o, k] of parts) { if (pool <= 0) break; const need = round2(k ? o.kinv - o._klinked : amt(o) - o[linkedKey]); if (need <= 0) continue; const take = Math.min(need, pool); if (k) o.kamt = round2(o._klinked + take); else o[paidKey] = round2(o[linkedKey] + take); pool = round2(pool - take); }
      const pending = isCl ? null : round2(sum(p._pending.filter(o => o.s_cur === cur), o => o.sinv) + sum(mineT.filter(o => o._periodic && o.s_cur === cur), o => sum(o._rent_all.filter(b => b._wait), b => b.s_total)));   // + فواتير الإيجار اللي لسه بانتظار اعتماد الحسابات
      return { cur, invoiced, paid, balance: round2(invoiced - paid), overdue, pending }; };
    const curs = new Set([BASE]); for (const x of lg) curs.add(x.cur); for (const f of wos) curs.add(f.currency); for (const o of mineT) { curs.add(tcur(o)); if (isCl && o._kx) curs.add(o.k_cur); }
    p._cur = new Map(); for (const cur of curs) p._cur.set(cur, figures(cur));
    { const f0 = p._cur.get(BASE); p.invoiced = f0.invoiced; p.paid = f0.paid; p.balance = f0.balance; p.overdue = f0.overdue; p.pending = f0.pending; }   // الخانات الأساسية بالجنيه، وباقي العملات في fx
    p._fx = [...p._cur.values()].filter(x => x.cur !== BASE && (x.invoiced || x.paid || x.pending)); p.fx_balance = p._fx.filter(x => x.balance).map(x => `${x.balance.toLocaleString('en-US')} ${x.cur}`).join(' • ');
    p.usage = isCl && N(p.credit_limit) > 0 ? p.balance / N(p.credit_limit) : null;
    p.credit_status = !isCl ? '' : N(p.credit_limit) <= 0 ? 'غير محدد' : p.usage > 1 ? 'تجاوز الحد' : p.usage >= S.credit_warn ? 'تحذير' : 'آمن';
    const mine = finByParty.get(p.code) || [];
    p.ops_finished = mine.length; p.ops_ontime = mine.filter(o => o.on_time === 'نعم').length;
    p.commit_pct = mine.length ? p.ops_ontime / mine.length : null;
    p.commit_label = p.commit_pct === null ? '' : p.commit_pct >= 0.9 ? 'ممتاز' : p.commit_pct >= 0.75 ? 'جيد' : p.commit_pct >= 0.5 ? 'متوسط' : 'ضعيف';
  }
  // ---- حالة التحصيل والسداد لكل نقلة (بعد توزيع الدفعات) ----
  for (const o of R.operations) { const hasC = !blank(o.c_rate), hasS = !blank(o.s_rate);
    o.crem = round2(o.cinv - o.camt); o.cst = !hasC ? 'لم يُسعَّر' : !o._due ? 'غير مستحق' : o.camt >= o.cinv ? 'محصّل بالكامل' : o.camt > 0 ? 'محصّل جزئياً' : 'لم يُحصّل';
    o.srem = round2(o.s_payable - o.samt); o.sst = !hasS ? 'لم يُسعَّر' : !o._due ? 'غير مستحق' : !o._spay ? (o.samt > 0 ? 'دفعة مقدمة (تحت التسوية)' : 'تحت التسوية') : o.samt >= o.sinv ? 'مسدد بالكامل' : o.samt > 0 ? 'مسدد جزئياً' : 'لم يُسدد';
    o.krem = o._kx ? round2(o.kinv - o.kamt) : null;
    o.cash = o.c_cur === o.s_cur ? round2(o.camt - o.samt - o._others - N(o.other_costs)) : null; }
  // ---- CRM: سجل التواصل والعملاء المحتملون ----
  const leadMap = by(R.leads); const intBy = new Map();
  for (const r of R.interactions) { const k = r.party || r.lead; if (k) (intBy.get(k) || intBy.set(k, []).get(k)).push(r); }
  const latestOf = (arr) => arr.reduce((b, x) => !b || (x.date || '') > (b.date || '') || ((x.date || '') === (b.date || '') && x.id > b.id) ? x : b, null);
  const crmFill = (x, key, active, since) => {
    const l = intBy.get(key) || []; const last = latestOf(l);
    x.contacts_count = l.length; x.last_contact = last ? last.date : null;
    const ref = x.last_contact || since; x.days_idle = ref ? Math.max(0, dayDiff(today, ref)) : null;
    x.next_followup = last && last.next_date ? last.next_date : null; x.next_action = last ? (last.next_action || '') : '';
    x.followup_status = !active ? '' : x.next_followup ? (x.next_followup < today ? 'متأخرة' : x.next_followup === today ? 'اليوم' : x.next_followup <= addDays(today, 7) ? 'هذا الأسبوع' : 'قادمة')
      : l.length === 0 ? 'لم يتم التواصل' : x.days_idle > N(S.idle_days) ? 'خامل' : 'بدون موعد';
  };
  for (const p of R.parties) if (p.type.startsWith('عميل')) crmFill(p, p.code, p.status !== 'غير نشط', null);
  // أقرب تذكير مفتوح من النشاطات (activity.js) لكل فرصة ومهمة: بيظهر في القايمة من غير ما تفتح السجل
  const remOf = (e) => { const m = new Map(); try { for (const r of D.db.prepare('SELECT ref_code c, MIN(remind_at) at FROM activities WHERE ref_e=? AND done=0 AND remind_at IS NOT NULL GROUP BY ref_code').all(e)) m.set(r.c, r.at); } catch {} return m; };
  const remTxt = (iso) => { if (!iso) return ''; const d = new Date(iso); let s; try { s = d.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', ''); } catch { s = iso.slice(5, 16).replace('T', ' '); } return (d < new Date() ? '⏰ فات: ' : '⏰ ') + s; };
  const remL = remOf('leads'), remT = remOf('tasks');
  for (const l of R.leads) l.next_reminder = remTxt(remL.get(l.code));
  for (const t of R.tasks || []) t.next_reminder = remTxt(remT.get(t.code));
  for (const l of R.leads) { const se = emp.get(l.sales_emp); l.sales_name = se ? se.name : (l.sales_emp ? 'كود غير موجود' : ''); crmFill(l, l.code, !M.CLOSED_STAGES.includes(l.stage), (l.created_at || '').slice(0, 10)); }
  // أقرب موعد على الفرصة (تذكير أو متابعة) بتوقيت القاهرة: نص بيترتب أبجدياً، عشان ترتيب (المتأخر والأقرب أولاً) في الـCRM
  const cairo = (iso) => { try { return new Date(iso).toLocaleString('sv-SE', { timeZone: 'Africa/Cairo' }).slice(0, 16); } catch { return iso.slice(0, 16).replace('T', ' '); } };
  for (const l of R.leads) { const r = remL.get(l.code), a = r ? cairo(r) : null, b = M.CLOSED_STAGES.includes(l.stage) ? null : l.next_followup; l.due_at = a && b ? (a < b ? a : b) : a || b || null; }
  for (const r of R.interactions) {
    const p = par.get(r.party), l = leadMap.get(r.lead); const se = p ? emp.get(p.sales_emp) : l ? emp.get(l.sales_emp) : null;
    r.target_name = p ? p.name : l ? l.name : ''; r.target_kind = r.party ? 'عميل' : r.lead ? 'عميل محتمل' : ''; r.sales_name = se ? se.name : '';
  }
  // ---- جودة بيانات الفرص: الأخطاء بتظهر للفريق على الكارت وفي السجل ولوحة التحكم. "محتاجة تصحيح" = خطأ لازم يتصلح، "ناقصة" = بيانات مهمة فاضية ----
  const offFor = new Set(); for (const f of R.offers) { if (f.client) offFor.add(f.client); if (f.lead) offFor.add(f.lead); }
  const DEAD = /(الرقم|النمرة|النمره) ?(غلط|خطأ|خطا|غير صالح|غير صحيح)|غير موجود بالخدم|مش (محتاج|بيحتاج)|عندهم عربيات|ربع نقل|توريدات عمال/;
  for (const l of R.leads) { const iss = [], bad = (t) => iss.push(['bad', t]), warn = (t) => iss.push(['warn', t]); const open = !M.CLOSED_STAGES.includes(l.stage);
    if (/^\s*(test|تست|تجربة|تجربه)\s*$/i.test(l.name || '')) bad('شكلها سجل تجريبي: امسحها أو أرشفها');
    if (open) {
      if (l.stage !== 'جديدة' && !l.contacts_count) bad(`مرحلتها (${l.stage}) ومفيش ولا تواصل متسجل: سجّله من زرار (تسجيل تواصل)، التعليق مش بيتحسب تواصل. أو رجّعها (جديدة)`);
      if (l.stage === 'جديدة' && l.days_idle > 3) bad(`جديدة ومحدش كلمها من ${l.days_idle} يوم`);
      if (l.followup_status === 'متأخرة' || /فات/.test(l.next_reminder || '')) bad('ميعاد المتابعة فات');
      else if (l.contacts_count && !l.next_followup && !l.next_reminder) bad('مفيش ميعاد متابعة جاي: حدد ميعاد أو تذكير');
      if (DEAD.test(`${l.notes || ''} ${l.reason || ''}`)) bad('الملاحظات بتقول إنها مش فرصة (رقم غلط أو مش محتاجين نقل): اقفلها (مفقودة)');
      if (['اجتماع ومعاينة', 'تم إرسال العرض', 'قيد التفاوض'].includes(l.stage) && !N(l.expected_trucks) && !N(l.expected_value)) warn('مفيش حجم متوقع (عدد شاحنات أو قيمة شهرية)');
    }
    if (l.stage === 'مفقودة' && String(l.reason || '').trim().length < 4) bad('سبب الخسارة مش واضح');
    if (l.stage === 'تم الفوز' && !offFor.has(l.client) && !offFor.has(l.code)) bad('اتحوّلت لعميل من غير عرض سعر');
    if (!l.source) warn('مصدر العميل فاضي');
    l.issues = iss.map(x => x[1]).join(' • '); l.data_quality = iss.some(x => x[0] === 'bad') ? 'محتاجة تصحيح' : iss.length ? 'ناقصة' : 'سليمة'; }
  // ---- مؤشر صحة العميل: دفع 40% + التزام تشغيلي 20% + تواصل 20% + نشاط 20% (العوامل غير المتاحة تُستبعد من المتوسط) ----
  const lastOpBy = new Map();
  for (const o of R.operations) if (o.status !== 'ملغاة' && o.client && o.start_date && (!lastOpBy.get(o.client) || o.start_date > lastOpBy.get(o.client))) lastOpBy.set(o.client, o.start_date);
  for (const p of R.parties) {
    p.health = null; p.health_label = ''; p._health = null; p.last_op = lastOpBy.get(p.code) || null;
    if (!p.type.startsWith('عميل') || p.status === 'غير نشط') continue;
    const fac = [];
    if (p.invoiced > 0) { let v = p.balance <= 0 ? 100 : p.overdue <= 0 ? 85 : Math.round(85 * (1 - Math.min(1, p.overdue / p.balance))); if (p.credit_status === 'تجاوز الحد') v = Math.max(0, v - 25); else if (p.credit_status === 'تحذير') v = Math.max(0, v - 10);
      fac.push({ k: 'pay', l: 'الدفع', w: 40, v, why: p.balance <= 0 ? 'لا يوجد رصيد مستحق' : p.overdue <= 0 ? 'رصيد مستحق لم يحل موعده' : 'عليه مبالغ متأخرة عن الاستحقاق' + (p.credit_status === 'تجاوز الحد' ? ' وتجاوز حد الائتمان' : '') }); }
    if (p.commit_pct !== null) fac.push({ k: 'commit', l: 'الالتزام التشغيلي', w: 20, v: Math.round(p.commit_pct * 100), why: `${p.ops_ontime} من ${p.ops_finished} عملية في الميعاد` });
    const fu = { 'متأخرة': [30, 'متابعة متأخرة عن موعدها'], 'خامل': [40, 'لا تواصل منذ مدة'], 'لم يتم التواصل': [40, 'لم يُسجَّل أي تواصل'], 'بدون موعد': [70, 'لا يوجد موعد متابعة قادم'], 'اليوم': [100, 'متابعة مجدولة اليوم'], 'هذا الأسبوع': [100, 'متابعة مجدولة هذا الأسبوع'], 'قادمة': [100, 'متابعة مجدولة'] }[p.followup_status];
    if (fu) fac.push({ k: 'contact', l: 'التواصل', w: 20, v: fu[0], why: fu[1] });
    const since = p.last_op ? dayDiff(today, p.last_op) : null; const isNew = !p.last_op && p.reg_date && dayDiff(today, p.reg_date) <= 30;
    if (!isNew) fac.push({ k: 'activity', l: 'النشاط', w: 20, v: since === null ? 10 : since <= 30 ? 100 : since <= 60 ? 70 : since <= 90 ? 40 : 10, why: since === null ? 'لا توجد عمليات منفذة' : `آخر عملية منذ ${since} يوم` });
    if (!p.last_op && !fac.some(f => f.k === 'pay' || f.k === 'commit')) continue;   // عميل بلا عمليات ولا فواتير: لا توجد بيانات كافية للحكم عليه
    const tw = fac.reduce((a, f) => a + f.w, 0); p.health = Math.round(fac.reduce((a, f) => a + f.v * f.w, 0) / tw);
    p.health_label = p.health >= 80 ? 'ممتاز' : p.health >= 60 ? 'جيد' : p.health >= 40 ? 'معرّض للخطر' : 'حرج'; p._health = fac;
  }
  // ---- المشاريع والمهام والمصروفات ----
  const prj = by(R.projects); for (const pj of R.projects) { const m2 = emp.get(pj.manager); pj.manager_name = m2 ? m2.name : ''; }
  for (const t of R.tasks) {
    const pj = prj.get(t.project); t.project_name = pj ? pj.name : '';
    const a = emp.get(t.assignee); t.assignee_name = a ? a.name : (t.assignee ? 'كود غير موجود' : '');
    t.due_status = ['مكتملة', 'ملغاة'].includes(t.status) ? '' : blank(t.due) ? 'بدون موعد' : t.due < today ? 'متأخرة' : t.due === today ? 'اليوم' : 'قادمة';
  }
  // ---- change requests / moves ----
  for (const r of R.supplier_change_requests) { const t = trk.get(r.truck); r.plate = t ? t.head_plate : ''; const o_ = par.get(r.old_supplier); r.old_name = o_ ? o_.name : ''; const n = par.get(r.new_supplier); r.new_name = n ? n.name : ''; }
  for (const r of R.driver_moves) { const d = drv.get(r.driver); r.driver_name = d ? d.name : ''; }
  // ---- نوع الشغلانة والربح المتوقع ----
  //   مباشر: الشركة بتدفع للمورد وتحصّل من العميل، فرأس المال التشغيلي المطلوب = إجمالي المورد. باطن: العميل بيموّل ولينا العمولة (الفرق) فقط، ومفيش رأس مال.
  //   تكلفة المورد المتوقعة للعرض: نقلاته المنفذة ← عرض مورد مقبول ← أقل عرض مورد ← متوسط آخر نقلات على نفس الخط. نسبة الربح = الربح ÷ تكلفة المورد.
  { const nrm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' '); const rk = (x) => nrm(x.from_place) + '>' + nrm(x.to_place);
    const dealOf = (f) => f.deal || ((par.get(f.client) || {}).type === 'عميل باطن' ? M.DEALS[1] : M.DEALS[0]);
    const sq = new Map(); try { for (const q of D.db.prepare("SELECT offer,status,price,basis FROM supplier_quotes WHERE price IS NOT NULL AND status IN ('تم الرد','مقبول')").all()) (sq.get(q.offer) || sq.set(q.offer, []).get(q.offer)).push(q); } catch {}
    const tripsBy = new Map(), routeCost = new Map();
    for (const o of R.operations) { if (!o._due || o.supplier_price == null) continue; (tripsBy.get(o.offer) || tripsBy.set(o.offer, []).get(o.offer)).push(o); if (o._fin) { const k = rk(o) + '|' + o.s_cur; (routeCost.get(k) || routeCost.set(k, []).get(k)).push(o); } }   // متوسط الخط بنفس عملة المورد فقط
    const avg = (a) => a.length ? round2(a.reduce((x, y) => x + y, 0) / a.length) : null;
    const histOf = new Map(); const histFor = (k) => { let hh = histOf.get(k); if (!hh) { hh = (routeCost.get(k) || []).slice().sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '')).slice(0, 5); histOf.set(k, hh); } return hh; };   // آخر 5 نقلات على الخط: تتحسب مرة واحدة لكل خط
    for (const f of R.offers) { f.deal = dealOf(f); const perTruck = (q) => q.basis === 'للطن' ? (N(f.tons) > 0 ? round2(q.price * N(f.tons)) : null) : q.price; let cost = null, src = '';
      const tr = tripsBy.get(f.code) || [], qs = (sq.get(f.code) || []).map(q => ({ st: q.status, v: perTruck(q) })).filter(q => q.v != null), acc = qs.filter(q => q.st === 'مقبول'), hist = histFor(rk(f) + '|' + f.s_currency);
      if (tr.length) { cost = avg(tr.map(o => o.supplier_price)); src = 'نقلات العرض المنفذة'; } else if (acc.length) { cost = avg(acc.map(q => q.v)); src = 'عرض مورد مقبول'; } else if (qs.length) { cost = Math.min(...qs.map(q => q.v)); src = 'أقل عرض مورد'; } else if (hist.length && f.from_place && f.to_place) { cost = avg(hist.map(o => o.supplier_price)); src = 'متوسط آخر نقلات على الخط'; }
      const price = N(f.price) > 0 ? N(f.price) : null; f.exp_cost = cost; f.exp_src = src; f.exp_profit = price != null && cost != null && f.currency === f.s_currency ? round2(price - cost) : null; f.exp_pct = f.exp_profit != null && cost > 0 ? f.exp_profit / cost : null;
      f.exp_capital = cost == null ? null : f.deal === M.DEALS[0] ? round2(cost * (N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1)) : 0; }
    for (const o of R.operations) { const f = off.get(o.offer); o.deal = f ? f.deal : M.DEALS[0]; o.capital = o.supplier_price == null ? null : o.deal === M.DEALS[0] ? o.supplier_price : 0; } }
  cache = { S, today, R, maps: { emp, par, trk, trl, drv, off, ops, lead: leadMap, supDrivers }, ledByParty };
  try { require('./rating').fill(cache, { dayDiff, N }); } catch (e) { console.error('rating:', e.message); }
  cacheV = v; cacheDay = day; return cache;
}

// كشف الحساب بشكل الشيت المعتمد: سطر لكل نقلة بتفاصيلها، وسطر لكل دفعة، والرصيد = المطلوب سداده − الدفعات
function statement(code, curArg) {
  const c = computeAll(); const p = c.maps.par.get(code); if (!p) return null; const isCl = p.type.startsWith('عميل');
  const cur = curArg && p._cur.has(curArg) ? curArg : BASE; const fig = p._cur.get(cur); const tcur = (o) => isCl ? o.c_cur : o.s_cur;   // كشف لكل عملة لوحدها
  const line = (o, pending) => { if (isCl ? blank(o.c_rate) : blank(o.s_rate)) return null; const val = isCl ? o.cinv : o.sinv;
    return { kind: 'trip', code: o.code, date: o.start_date, type: 'نقلة', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: o.company_permit || '', contractor_permit: o.contractor_permit || '',
      qty: isCl ? o._qc : o._qs, rate: N(isCl ? o.c_rate : o.s_rate), overnight: N(isCl ? o.c_overnight : o.s_overnight), detention: N(isCl ? o.c_det : o.s_det), det_days: o._det_on ? (isCl ? o.det_days : o.det_days_s) : null, road: N(isCl ? o.c_road : o.s_road), extra: N(isCl ? (o._kx ? 0 : o.commission_amt) : o.s_tip), total: isCl ? o.client_price : o.supplier_price, vat: isCl ? o.c_vat_amt : 0,
      custody: N(isCl ? o.c_custody : o.s_custody), office: N(isCl ? o.c_office : o.s_office), short: N(isCl ? o.c_short : o.s_short), invoice: pending ? null : val, hold: pending ? val : null, pending: !!pending, settle_status: isCl ? '' : o.settle_status, payment: null,
      due: pending ? null : addDays((isCl ? o.start_date : (o.settled_at || o.start_date)) || c.today, N(p.credit_days)), notes: o.notes || '', _id: o.id }; };
  // الإيجار الدوري: سطر لكل فاتورة إيجار (المعتمدة تدخل الرصيد، واللي بانتظار الاعتماد تظهر للمورد تحت التسوية)، وسطر للإضافات والخصومات على النقلة لو فيه
  const rentLines = (o) => { if (isCl ? blank(o.c_rate) : blank(o.s_rate)) return []; const cr = N(p.credit_days); const base = { kind: 'trip', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: o.company_permit || '', contractor_permit: o.contractor_permit || '', overnight: 0, detention: 0, det_days: null, road: 0, extra: 0, custody: 0, office: 0, short: 0, payment: null, settle_status: isCl ? '' : o.settle_status };
    const ls = []; let done = 0;
    for (const b of o._rent_all) { if (!(b._on || (!isCl && b._wait))) continue; const val = isCl ? b.c_inv : b.s_total; if (val == null) continue; const pend = !b._on; if (!pend) done = round2(done + val);
      ls.push(Object.assign({}, base, { code: b.code, bill: b.code, period: [b.from_date, b.to_date], date: b.date, type: 'فاتورة إيجار', qty: N(b.qty), rate: N(isCl ? b.c_rate : b.s_rate), extra: isCl ? N(b._c_comm) : 0, total: isCl ? b.c_total : b.s_total, vat: isCl ? b.c_vat : 0, invoice: pend ? null : val, hold: pend ? val : null, pending: pend, due: pend ? null : addDays(b.date, cr), notes: b.notes || '', _id: o.id + b.id / 1e7 })); }
    const rest = round2((isCl ? o.cinv : o.sinv) - done);
    if (rest !== 0) ls.push(Object.assign({}, base, { code: o.code, date: o.start_date, type: 'نقلة', qty: null, rate: 0, overnight: N(isCl ? o.c_overnight : o.s_overnight), detention: N(isCl ? o.c_det : o.s_det), det_days: o._det_on ? (isCl ? o.det_days : o.det_days_s) : null, road: N(isCl ? o.c_road : o.s_road), extra: isCl ? (N(o.commission_pct) !== 0 || o._kx ? 0 : N(o.commission)) : N(o.s_tip), total: isCl ? o._xc : o._xs, vat: isCl ? o._xcv : 0,
      custody: N(isCl ? o.c_custody : o.s_custody), office: N(isCl ? o.c_office : o.s_office), short: N(isCl ? o.c_short : o.s_short), invoice: rest, hold: null, pending: false, due: addDays(o.start_date || c.today, cr), notes: o.notes || '', _id: o.id }));
    return ls; };
  // العمولة اللي بعملة غير عملة النقلة: سطر لوحده في كشف عملتها
  const commLine = (o) => ({ kind: 'trip', code: o.code, date: o.start_date, type: 'عمولة', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: o.company_permit || '', contractor_permit: o.contractor_permit || '', qty: null, rate: 0, overnight: 0, detention: 0, det_days: null, road: 0, extra: N(o.commission_amt), total: N(o.commission_amt), vat: N(o.k_vat_amt), custody: 0, office: 0, short: 0, invoice: o.kinv, hold: null, pending: false, settle_status: '', payment: null, due: addDays(o.start_date || c.today, N(p.credit_days)), notes: '', _id: o.id + 0.5 });
  const trips = [...(p._trips || []).filter(o => tcur(o) === cur).flatMap(o => o._periodic ? rentLines(o) : [line(o, false)]), ...(isCl ? (p._trips || []).filter(o => o._kx && o.k_cur === cur && o.kinv).map(commLine) : []), ...(p._pending || []).filter(o => tcur(o) === cur).map(o => line(o, true))].filter(Boolean);   // نقلات المورد غير المعتمدة للصرف تظهر "تحت التسوية" ولا تدخل الرصيد
  const moves = (c.ledByParty.get(code) || []).filter(r => !r.merged && r.cur === cur).map(r => ({ kind: r.payment ? 'pay' : 'charge', code: r.code, date: r.date, type: r.type, doc_no: r.doc_no, operation: r.operation, offer: r.offer || null, method: r.method, ref_no: r.ref_no, invoice: r.invoice, payment: r.payment, due: r.due, notes: r.notes, _id: r.id }));
  const wol = (p._wo || []).filter(f => f.currency === cur).map(f => ({ kind: 'charge', code: f.code, date: f.date, type: 'فاتورة أمر شغل', doc_no: f.code, offer: f.code, operation: null, from_place: f.from_place || '', to_place: f.to_place || '', invoice: f.wo_inv, payment: null, due: null,
    notes: `${f.wo_left} شاحنة × ${N(f.price).toLocaleString('en-US')} لسه ما اتنفذتش (كل سيارة بتتحمّل بتتحول لفاتورة النقلة الفعلية)`, _id: f.id / 1e7 }));
  const rows = [...trips, ...wol, ...moves].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.kind === 'trip' ? 0 : 1) - (b.kind === 'trip' ? 0 : 1) || a._id - b._id);
  let bal = 0; const lines = rows.map(r => { bal = round2(bal + N(r.invoice) - N(r.payment)); const { _id, ...x } = r; return Object.assign(x, { balance: bal }); });
  return { party: { code: p.code, name: p.name, type: p.type, phone: p.phone, sales_name: p.sales_name, tax_class: p.tax_class || '', credit_limit: p.credit_limit, credit_days: p.credit_days, invoiced: fig.invoiced, paid: fig.paid, balance: fig.balance, overdue: fig.overdue, pending: fig.pending, credit_status: p.credit_status, commit_pct: p.commit_pct, commit_label: p.commit_label, ops_finished: p.ops_finished },
    currency: cur, base_currency: BASE, currencies: [...p._cur.values()].filter(x => x.cur === BASE || x.cur === cur || x.invoiced || x.paid || x.pending).map(x => ({ cur: x.cur, balance: x.balance, invoiced: x.invoiced, paid: x.paid })),
    is_client: isCl, extra_label: isCl ? 'عمولة' : 'إكرامية', direction: isCl ? 'الرصيد على العميل للشركة' : 'الرصيد على الشركة لهذا الطرف', lines };
}

function dashboard(Rv) {
  // Rv: نسخة فيها ما يراه المستخدم فقط (فصل الأقسام)
  const c = computeAll(); const R = Rv || c.R; const cnt = (arr, f) => arr.filter(f).length; const act = (o) => o._due;   // الماليات: العمليات المعتمدة غير الملغاة فقط
  const byKey = (arr, k, list) => list.map(x => ({ label: x, n: cnt(arr, r => r[k] === x) }));
  const cl = R.parties.filter(p => p.type.startsWith('عميل')), sup = R.parties.filter(p => !p.type.startsWith('عميل')); const pos = (v) => Math.max(0, N(v)), neg = (v) => Math.max(0, -N(v));
  // الربح النقدي من الحركات الفعلية: كل ما اتحصّل − كل ما اتسدد − المصاريف الأخرى على العمليات
  // كل إجماليات اللوحة بالجنيه. الشغل بعملات تانية بيتجمع لكل عملة لوحدها في fx (من غير تحويل)
  const revIn = (o, cur) => (o.c_cur === cur ? N(o.client_price) : 0) + (o._kx && o.k_cur === cur ? N(o.commission_amt) : 0), costIn = (o, cur) => o.s_cur === cur ? N(o.supplier_price) : 0;
  const profitIn = (o, cur) => (o.c_cur === cur && o.s_cur === cur ? N(o.margin) : 0) + (o._kx && o.k_cur === cur && o.c_cur === o.s_cur ? N(o.commission_amt) : 0);   // نقلة بعملتين مختلفتين: ربحيتها مش محسوبة
  const cinvIn = (o, cur) => (o.c_cur === cur ? N(o.cinv) : 0) + (o._kx && o.k_cur === cur ? N(o.kinv) : 0), sinvIn = (o, cur) => o.s_cur === cur ? N(o.sinv) : 0; const balIn = (p, cur) => { const f = p._cur && p._cur.get(cur); return f ? f.balance : (cur === BASE ? N(p.balance) : 0); };
  const cashProfitAll = round2(sum(R.ledger, l => l.type === 'تحصيل من عميل' && l.cur === BASE ? l.payment : 0) - sum(R.ledger, l => l.type === 'سداد لمورد' && l.cur === BASE ? l.payment : 0) - sum(R.operations.filter(act), o => o.s_cur === BASE ? o.other_costs : 0));   // المصاريف الأخرى بعملة حساب المورد على النقلة
  const methods = {}; for (const l of R.ledger) if (l.payment && !l._wht && l.cur === BASE) methods[l.method || 'غير محدد'] = round2((methods[l.method || 'غير محدد'] || 0) + N(l.payment));
  const empRows = R.employees.map(e => ({ code: e.code, name: e.name, role: e.role, as_sales: cnt(R.operations, o => o.sales_emp === e.code), as_ops: cnt(R.operations, o => o.ops_emp === e.code) }));
  return {
    totals: { trucks: R.trucks.length, drivers: R.drivers.length, parties: R.parties.length, clients: cnt(R.parties, p => String(p.type || '').startsWith('عميل')), suppliers: cnt(R.parties, p => !String(p.type || '').startsWith('عميل')), offers: R.offers.length, operations: R.operations.length, trucks_incomplete: cnt(R.trucks, t => t.missing > 0), drivers_incomplete: cnt(R.drivers, d => d.missing > 0), alerts_offers: cnt(R.offers, o => o.flag !== 'سليم'), alerts_ops: cnt(R.operations, o => o.flag !== 'سليم'), shortages_pending: cnt(R.shortages, x => x.status === 'بانتظار القرار'), incidents_open: cnt(R.incidents, x => x._open) },
    offers_by_status: byKey(R.offers, 'status', M.FIXED.offer_status), ops_by_status: byKey(R.operations, 'status', M.FIXED.op_status),
    trucks_by_status: byKey(R.trucks, 'status', M.FIXED.truck_status), trucks_by_type: byKey(R.trucks, 'type', c.S.lists.truck_types).filter(x => x.n), trucks_by_license: byKey(R.trucks, 'license_status', ['ساري', 'ينتهي قريباً', 'منتهي', 'غير مسجل']),
    parties_by_type: byKey(R.parties, 'type', M.FIXED.party_types),
    finance: { sales: round2(sum(R.operations.filter(act), o => revIn(o, BASE))), cost: round2(sum(R.operations.filter(act), o => costIn(o, BASE))), expected_profit: round2(sum(R.operations.filter(act), o => profitIn(o, BASE))), cash_profit: cashProfitAll, invoiced_clients: round2(sum(R.operations.filter(act), o => cinvIn(o, BASE))), invoiced_suppliers: round2(sum(R.operations.filter(act), o => sinvIn(o, BASE))),
      fx: (() => { const cs = new Set(); for (const o of R.operations) if (act(o) && o._fx) for (const k of [o.c_cur, o.s_cur, o._kx ? o.k_cur : null]) if (k && k !== BASE) cs.add(k); for (const p of R.parties) for (const f of p._fx || []) cs.add(f.cur);
        return [...cs].sort().map(cur => ({ cur, sales: round2(sum(R.operations.filter(act), o => revIn(o, cur))), cost: round2(sum(R.operations.filter(act), o => costIn(o, cur))), profit: round2(sum(R.operations.filter(act), o => profitIn(o, cur))), receivable: round2(sum(cl, p => pos(balIn(p, cur)))), payable: round2(sum(sup, p => pos(balIn(p, cur)))), mixed: cnt(R.operations, o => act(o) && o.c_cur !== o.s_cur && (o.c_cur === cur || o.s_cur === cur)) })); })(),
      receivable: round2(sum(cl, p => pos(p.balance))), payable: round2(sum(sup, p => pos(p.balance))), client_credits: round2(sum(cl, p => neg(p.balance))), supplier_advances: round2(sum(sup, p => neg(p.balance))),
      overdue_clients: round2(sum(cl, p => p.overdue)), overdue_suppliers: round2(sum(sup, p => p.overdue)),
      pending_settlement: round2(sum(R.operations.filter(o => act(o) && !o._spay), o => sinvIn(o, BASE))), ready_to_settle: cnt(R.operations, o => o.settle_status === ST.ready), missing_pod: cnt(R.operations, o => o.settle_status === ST.pod), over_credit: cnt(cl, p => p.credit_status === 'تجاوز الحد'), warn_credit: cnt(cl, p => p.credit_status === 'تحذير'), weak_commit: cnt(R.parties, p => p.commit_label === 'ضعيف'), on_time: cnt(R.operations, o => o._fin && o.on_time === 'نعم'), late: cnt(R.operations, o => o._fin && o.on_time === 'لا') },
    payment_methods: Object.entries(methods).map(([label, n]) => ({ label, n })), employees: empRows,
    expenses: (() => {
      const ok = R.expenses.filter(x => x.status === 'معتمد'), pend = R.expenses.filter(x => x.status === 'بانتظار الاعتماد');
      const opsProfit = round2(sum(R.operations.filter(act), o => profitIn(o, BASE))), cashProfit = cashProfitAll, total = round2(sum(ok, x => x.amount));
      const cats = {}; for (const x of ok) cats[x.category || 'غير محدد'] = round2((cats[x.category || 'غير محدد'] || 0) + N(x.amount));
      const months = []; for (let i = 5; i >= 0; i--) { const d = new Date(Date.parse(c.today.slice(0, 7) + '-01')); d.setUTCMonth(d.getUTCMonth() - i); months.push(d.toISOString().slice(0, 7)); }
      const monthly = months.map(m => { const op = round2(sum(R.operations.filter(o => act(o) && (o.start_date || '').startsWith(m)), o => profitIn(o, BASE))), ex = round2(sum(ok.filter(x => (x.date || '').startsWith(m)), x => x.amount)); return { month: m, ops_profit: op, expenses: ex, net: round2(op - ex) }; });
      return { approved: total, pending: round2(sum(pend, x => x.amount)), pending_n: pend.length, net_profit: round2(opsProfit - total), net_cash: round2(cashProfit - total), by_category: Object.entries(cats).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n), monthly };
    })(),
    expiring_trucks: R.trucks.filter(t => ['منتهي', 'ينتهي قريباً'].includes(t.license_status)).sort((a, b) => a.days_left - b.days_left).slice(0, 15).map(t => ({ code: t.code, plate: t.head_plate, status: t.license_status, days: t.days_left, date: t.nearest_exp, supplier: t.supplier_name })),
    expiring_drivers: R.drivers.filter(d => ['منتهية', 'تنتهي قريباً'].includes(d.license_status)).slice(0, 15).map(d => ({ code: d.code, name: d.name, status: d.license_status, date: d.license_exp, supplier: d.last_supplier_name || '' })),
    flagged_ops: R.operations.filter(o => o.flag !== 'سليم').slice(0, 15).map(o => ({ code: o.code, client: o.client_name, flag: o.flag })),
    top_balances: R.parties.filter(p => p.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 10).map(p => ({ code: p.code, name: p.name, type: p.type, balance: p.balance, overdue: p.overdue, credit_status: p.credit_status })),
    pending_requests: cnt(R.supplier_change_requests, r => r.status === 'قيد المراجعة'),
    crm: (() => {
      const open = R.leads.filter(l => !M.CLOSED_STAGES.includes(l.stage)); const conv = cnt(R.leads, l => l.stage === 'تم الفوز'), lost = cnt(R.leads, l => l.stage === 'مفقودة');
      const items = [...R.parties.filter(p => ['متأخرة', 'اليوم'].includes(p.followup_status)).map(p => ({ kind: 'عميل', code: p.code, name: p.name, date: p.next_followup, action: p.next_action, status: p.followup_status, sales: p.sales_name })),
        ...R.leads.filter(l => ['متأخرة', 'اليوم'].includes(l.followup_status)).map(l => ({ kind: 'عميل محتمل', code: l.code, name: l.name, date: l.next_followup, action: l.next_action, status: l.followup_status, sales: l.sales_name }))].sort((a, b) => a.date.localeCompare(b.date));
      return { leads_open: open.length, leads_by_stage: byKey(R.leads, 'stage', M.FIXED.lead_stages), converted: conv, lost, conversion: conv + lost ? conv / (conv + lost) : null,
        pipeline_trucks: sum(open, l => l.expected_trucks), pipeline_value: round2(sum(open, l => l.expected_value)), overdue: items.filter(x => x.status === 'متأخرة').length, today: items.filter(x => x.status === 'اليوم').length,
        idle_clients: cnt(R.parties, p => p.followup_status === 'خامل' || p.followup_status === 'لم يتم التواصل'), followups: items.slice(0, 20),
        quality_bad: cnt(R.leads, l => l.data_quality === 'محتاجة تصحيح'), quality_weak: cnt(R.leads, l => l.data_quality === 'ناقصة'),
        // حجوزات الموقع (النقل الدولي): بتتسجل عميل محتمل مصدره "الموقع"، والخط والسعر في أول سطرين من الملاحظات
        ...(() => { const web = R.leads.filter(l => l.source === 'الموقع' || l.tag === 'نقل دولي').sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
          const line = (n, re) => { const m = String(n || '').match(re); return m ? m[1].trim() : ''; };
          return { web_new: cnt(web, l => l.stage === 'جديدة'), web_total: web.length, web_bookings: web.slice(0, 10).map(l => ({ code: l.code, name: l.name, phone: l.phone, stage: l.stage, at: l.created_at,
            route: line(l.notes, /طلب نقل دولي من الموقع:\s*([^\n]+)/), price: line(l.notes, /السعر من شيت الأسعار:\s*([^\n]+)/) })) }; })() };
    })(),
  };
}

// ---------- التنبيهات: تُحسب من البيانات الحالية لكل مستخدم حسب دوره ----------
function alerts(u, Rv) {
  const c = computeAll(); const { today } = c; const R = Rv || c.R; const out = []; const mgr = M.MANAGERS.includes(u.role); const fin = M.FINANCE.includes(u.role) || u.role === 'sales';
  const month = today.slice(0, 7); const mineSales = (p) => !!Rv || u.role !== 'sales' || !u.employee || p.sales_emp === u.employee;   // Rv متفلترة بالفعل على شغل المستخدم
  const add = (key, kind, level, title, detail, link, extra) => out.push(Object.assign({ key, kind, level, title, detail: detail || '', link: link || null }, extra || {}));
  if (['admin', 'executive', 'sales'].includes(u.role)) {
    for (const p of R.parties) { if (!p.type.startsWith('عميل') || !mineSales(p)) continue;
      if (['متأخرة', 'اليوم'].includes(p.followup_status)) add(`fu:${p.code}:${p.next_followup}`, 'متابعات العملاء', p.followup_status === 'متأخرة' ? 'bad' : 'warn', `متابعة ${p.followup_status}: ${p.name}`, `${p.next_action || 'متابعة'} — الموعد ${p.next_followup}`, '#/party/' + p.code, { phone: p.phone, name: p.name });
      else if (['خامل', 'لم يتم التواصل'].includes(p.followup_status)) add(`idle:${p.code}:${month}`, 'متابعات العملاء', 'info', `عميل بلا متابعة: ${p.name}`, p.followup_status === 'خامل' ? `لا تواصل منذ ${p.days_idle} يوم` : 'لم يُسجَّل أي تواصل', '#/party/' + p.code, { phone: p.phone, name: p.name }); }
    { const n = R.leads.filter(l => mineSales(l) && l.data_quality === 'محتاجة تصحيح').length; if (n) add(`dq:${today}`, 'متابعات العملاء', 'warn', `${n} فرصة بياناتها محتاجة تصحيح`, 'افتح العملاء المحتملين واضغط (⚠ المحتاج تصحيح بس)', '#/leads'); }   // تنبيه واحد في اليوم بدل تنبيه لكل فرصة
    for (const l of R.leads) { if (!mineSales(l)) continue; if (['متأخرة', 'اليوم'].includes(l.followup_status)) add(`fu:${l.code}:${l.next_followup}`, 'متابعات العملاء', l.followup_status === 'متأخرة' ? 'bad' : 'warn', `متابعة ${l.followup_status}: ${l.name} (عميل محتمل)`, `${l.next_action || 'متابعة'} — الموعد ${l.next_followup}`, '#/leads/' + l.code, { phone: l.phone, name: l.name }); }
  }
  // عطلات سجّلها الأوبريشن ومستنية اعتماد مدير التشغيل (أو الإدارة)
  if (mgr || (u.role === 'operations' && u.lead)) for (const o of R.operations) if (o._det_wait && o._due) add(`det:${o.code}:${o.det_at || ''}`, 'العطلات', 'warn', `عطلة بانتظار الاعتماد: ${o.code}`, `${o.det_days} يوم محتسب${o.det_by ? ' — سجّلها ' + o.det_by : ''}`, '#/operations/' + o.code);
  if (['admin', 'executive', 'operations', 'data'].includes(u.role)) {
    for (const t of R.trucks) if (['منتهي', 'ينتهي قريباً'].includes(t.license_status) && t.status !== 'خارج الخدمة') add(`lic:${t.code}:${t.nearest_exp}`, 'التراخيص', t.license_status === 'منتهي' ? 'bad' : 'warn', `ترخيص شاحنة ${t.license_status}: ${t.code} (${t.head_plate})`, t.days_left < 0 ? `انتهى منذ ${-t.days_left} يوم (${t.nearest_exp})` : `باقي ${t.days_left} يوم (${t.nearest_exp})`, '#/trucks/' + t.code);
    for (const d of R.drivers) if (['منتهية', 'تنتهي قريباً'].includes(d.license_status) && d.status !== 'غير نشط') add(`dlic:${d.code}:${d.license_exp}`, 'التراخيص', d.license_status === 'منتهية' ? 'bad' : 'warn', `رخصة سائق ${d.license_status}: ${d.name}`, `تاريخ الانتهاء ${d.license_exp}`, '#/drivers/' + d.code, { phone: d.phone, name: d.name });
  }
  if (fin) for (const p of R.parties) { if (!p.type.startsWith('عميل') || !mineSales(p)) continue;
    if (p.overdue > 0) add(`ovd:${p.code}:${month}`, 'المستحقات', 'bad', `مستحقات متأخرة على ${p.name}`, `المتأخر ${p.overdue.toLocaleString('en-US')} من رصيد ${p.balance.toLocaleString('en-US')} جنيه`, '#/party/' + p.code, { phone: p.phone, name: p.name });
    if (p.credit_status === 'تجاوز الحد') add(`crd:${p.code}:${month}`, 'المستحقات', 'bad', `تجاوز حد الائتمان: ${p.name}`, `الرصيد ${p.balance.toLocaleString('en-US')} والحد ${N(p.credit_limit).toLocaleString('en-US')} جنيه`, '#/party/' + p.code); }
  if (M.FINANCE.includes(u.role)) for (const p of R.parties) if (!p.type.startsWith('عميل') && p.overdue > 0) add(`pay:${p.code}:${month}`, 'المستحقات', 'warn', `مستحق متأخر للطرف ${p.name}`, `المتأخر ${p.overdue.toLocaleString('en-US')} جنيه`, '#/party/' + p.code);
  for (const t of R.tasks) {
    const mine = u.employee && t.assignee === u.employee, owner = t.created_by === u.username;
    if (mine && ['جديدة', 'قيد التنفيذ'].includes(t.status)) { if (['متأخرة', 'اليوم'].includes(t.due_status)) add(`tk:${t.code}:${t.due}`, 'المهام', t.due_status === 'متأخرة' ? 'bad' : 'warn', `مهمة ${t.due_status}: ${t.title}`, `الموعد ${t.due} — من ${t.requested_by || ''}`, '#/tasks/' + t.code); else if (t.status === 'جديدة') add(`tknew:${t.code}`, 'المهام', 'info', `مهمة جديدة لك: ${t.title}`, `من ${t.requested_by || ''}${t.due ? ' — الموعد ' + t.due : ''}`, '#/tasks/' + t.code); }
    if (t.status === 'بانتظار الاعتماد' && (owner || mgr) && !(mine && !mgr)) add(`tkap:${t.code}:${t.done_at}`, 'المهام', 'warn', `مهمة بانتظار اعتمادك: ${t.title}`, `أنهاها ${t.assignee_name}`, '#/tasks/' + t.code);
  }
  for (const x of R.expenses) {
    if (mgr && x.status === 'بانتظار الاعتماد') add(`ex:${x.code}`, 'المصروفات', 'warn', `مصروف بانتظار الاعتماد: ${N(x.amount).toLocaleString('en-US')} جنيه (${x.category})`, `طلبه ${x.requested_by || ''} — ${x.details || ''}`, '#/expenses/' + x.code);
    if (x.status === 'مرفوض' && x.created_by === u.username) add(`exrej:${x.code}`, 'المصروفات', 'bad', `تم رفض مصروف ${x.code}`, x.decision_note || '', '#/expenses/' + x.code);
  }
  if (mgr || (u.role === 'data' && u.lead)) for (const r of R.supplier_change_requests) if (r.status === 'قيد المراجعة') add(`sc:${r.code}`, 'طلبات الإدارة', 'warn', `طلب تغيير مورد الشاحنة ${r.truck}`, `إلى ${r.new_name} — طلبه ${r.requested_by || ''}`, '#/supplier_change_requests');
  if (['admin', 'executive', 'operations'].includes(u.role)) for (const o of R.operations) if (o.flag !== 'سليم' && o.status !== 'ملغاة') add(`opf:${o.code}:${o.flag}`, 'العمليات', 'warn', `عملية بها تنبيه: ${o.code}`, `${o.flag} — ${o.client_name}`, '#/operations/' + o.code);
  if (u.role === 'admin') { try { const b = require('./backup').status(); if (b.late) add(`bk:${today}`, 'النظام', 'bad', 'النسخ الاحتياطي على جوجل درايف متوقف', `آخر نسخة اتحفظت من ${Math.round(b.hours / 24)} يوم. راجع السكريبت على حساب جوجل.`, '#/settings'); } catch {} }
  const rank = { bad: 0, warn: 1, info: 2 }; out.sort((a, b) => rank[a.level] - rank[b.level]);
  const seen = new Set(D.db.prepare('SELECT key FROM alert_seen WHERE user_id=?').all(u.id).map(r => r.key));
  for (const a of out) a.seen = seen.has(a.key);
  return { items: out, unseen: out.filter(a => !a.seen).length };
}

// العطلة كما يراها طرف خارجي (عميل / مورد / سائق): الشرط دائماً، والأيام بعد الاعتماد فقط (السائق يرى حالتها)، والمبالغ لجانبه هو ولمن له صلاحية الحسابات
function detView(o, side, money, all) { if (!o.det_terms && !o.det_status) return null; const ok = !!o._det_on, show = ok || (all && !!o.det_status); const sup = side === 'supplier';
  const v = { terms: (sup ? o.det_terms_s : o.det_terms) || '', status: show ? o.det_status : '', load_days: show ? o.det_load_days ?? null : null, unload_days: show ? o.det_unload_days ?? null : null, days: show ? (sup ? o.det_days_s : o.det_days) : null };
  if (money && side) { v.rate = (side === 'client' ? o.c_det_rate : o.s_det_rate) ?? null; v.amount = ok ? (side === 'client' ? o.c_det : o.s_det) : null; } return v; }
module.exports = { BASE, curOf, isPeriodic, addMonths, rentNext, calcBasis, calcUnit, calcTerms, calcView, detView, detTerms, detDays, detHas, dayTxt, computeAll, statement, dashboard, alerts, todayISO, N, blank, round2, mul, classOf, FLEX_CLASSES, POD_KIND, ST, FIN_OP, ACTIVE, CU_WAIT, CU_NO };
