const AP = require('./approval');
// TEST-FILTER-ALL: محرك الحساب بيقرا سجلات بالكود (WHERE code IN) — قرار إظهار/إخفاء الصفوف التجريبية للشاشات اللي بتعرض، مش للحساب
const NM = require('./names');
const AS = require('./approvalstate');   // حالة الاعتماد ومستحقيتها — مصدر واحد
'use strict';
// 2026-12-19 (أمر main): نوع الطرف الفاضي ميتخفاش — الحساب يكمل بس كل صف من غير نوع يتسجل بالكود والاسم
const _noTypeSeen = new Set();
function _noteNoType(p) { try { const k = String((p && p.code) || '?'); if (!_noTypeSeen.has(k)) { _noTypeSeen.add(k);
  try { require('./procsafe').note('party_type_missing', new Error('طرف من غير نوع: ' + k + ' — ' + String((p && p.name) || '')), { where: 'compute.js', code: k }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:9' }); /* تسجيل best-effort */ }
  try { console.warn('[compute] party without type: ' + k + ' — ' + String((p && p.name) || '')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:10' }); /* console غير متاح */ } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:10' }); /* حماية */ } return ''; }

const M = require('./meta'); const D = require('./db'); const CG = require('./cargo'); const PS = require('./paysched');
require('./stages');   // 2026-12-11: يضمن إن جدول op_stage_events موجود قبل أي computeAll — الأتمتة كانت بتقراه قبل ما stages يتحمّل

const todayISO = require('./cairoday').todayISO;   // PL-575: تاريخ القاهرة مش UTC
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
const FLEX_CLASSES = ['مقاول', 'مكتب'];   // تصنيفات العميل التي ضريبتها اختيارية وعمولتها منفصلة عن النولون
const classOf = (p) => p ? (p.tax_class || (p.type === 'عميل باطن' ? 'مقاول' : 'شركة')) : '';   // تصنيف العميل الحالي (الفارغ: الباطن مقاول، والمباشر شركة)
const POD_KIND = 'إثبات تسليم (POD)';
const LOAD_KIND = 'صور التحميل';   // D36: صور التحميل — إثبات مرحلة التحميل
const ST = { bol: 'ناقص البوليصة', owner: 'ناقص حساب مالك معتمد', client: 'ناقص موافقة العميل', none: '', wait: 'غير مستحق بعد', price: 'ناقص نولون المورد', pod: 'ناقص إثبات التسليم', qty: 'ناقص اعتماد الكمية', ready: 'جاهز للتسوية', ok: 'معتمد للصرف', rent: 'فواتير إيجار دورية' };   // مراحل استحقاق المورد

let cache = null, cacheV = -1, cacheDay = '', cacheBump = null;
// TEST-VIEW-WIRING (٢ يناير ٢٠٢٧): الكاش كان بيتبني برؤية اللي جه أول — فطلب أدمن بـ?show_test=1
//   بيدخّل صفوف التيست في الكاش المشترك، والطلب العادي بعده ياخدها. الكاش بيتسجل برؤية التيست،
//   وأي طلب برؤية مختلفة بيبني نسخته (مفيش تسريب بين الجلسات، ومفيش تغيير في أرقام برود).
let cacheVis = null;
const CU_WAIT = 'بانتظار الاعتماد', CU_NO = 'مرفوضة';
// ---- العطلات: أيام تعطيل السيارة في التحميل أو التعتيق بعد أيام السماح ----
const dayTxt = (n) => { n = +n || 0; return n === 0 ? 'بدون سماح' : n === 1 ? 'يوم' : n === 2 ? 'يومين' : n === 0.5 ? 'نصف يوم' : `${n} أيام`; };
// DETENTION-NO-STORED-EXPLICITLY (أمر main ١ يناير ٢٠٢٧): «العميل قال مفيش عطلة» ⇒ مفيش غرامة عطلة.
// القرار الصريح بيقفل بند العطلة حتى لو فيه سعر يوم أو أيام مسجّلة — التحصيل على جواب العميل يبقى غلط.
const detHas = (x) => !!x && String(x.det_declared || '').trim() !== 'لا' && (!!x.det_on || N(x.det_rate) > 0 || N(x.c_det_rate) > 0 || N(x.det_rate_s) > 0 || N(x.s_det_rate) > 0 || !blank(x.det_free_load) || !blank(x.det_free_unload));
const detOn = (x) => x.det_on || M.DET_PLACES[0];
// نص الشرط من غير أسعار: يتعرض لكل الأطراف
// سماح المورد منفصل عن سماح العميل. الخانة الفاضية = نفس سماح العميل
const detFree = (x, side) => side === 's' ? { load: blank(x.det_free_load_s) ? N(x.det_free_load) : N(x.det_free_load_s), unload: blank(x.det_free_unload_s) ? N(x.det_free_unload) : N(x.det_free_unload_s) } : { load: N(x.det_free_load), unload: N(x.det_free_unload) };
function detTerms(x, side) { if (!detHas(x)) return ''; const on = detOn(x), fr = detFree(x, side); const parts = []; if (on.includes('التحميل')) parts.push('التحميل: ' + (fr.load ? 'سماح ' + dayTxt(fr.load) : 'بدون سماح')); if (on.includes('التعتيق')) parts.push('التعتيق: ' + (fr.unload ? 'سماح ' + dayTxt(fr.unload) : 'بدون سماح')); return parts.join(' • '); }
// الأيام المحتسبة = (أيام الانتظار − السماح) في كل مكان تُحسب فيه العطلة. أي كسر من يوم جديد بعد السماح يُحسب يومًا كاملًا
const dayUp = (n) => n <= 0 ? 0 : Math.ceil(n - 1e-9);
// العطلة بالساعات: لكل مكان محسوب فيه العطلة. null = نوع العربية ناقص
// العطلة بالساعات (قرارات المالك 3 ديسمبر):
//  • نوع العربية من سجل الشاحنة (تريلا… / جامبو). det_kind على النقلة تعديل يدوي بسبب. أي نوع تاني = ناقص، ما بنخمّنش
//  • كل مكان تحميل أو تعتيق له بروفايل (places.det_profile): سماح وشرائح وبيات وعملة. المكان من غير بروفايل = البروفايل المحلي الافتراضي (det_hourly)
//  • العميل قد يكون له بروفايل خاص (parties.det_profile_c) يحدد مبلغه هو فقط. من غيره: مبلغ العميل = مبلغ العربية × (1 + الإدارية) ÷ (1 − العمولة)
//  • لا تحويل عملة إطلاقًا: العطلة بعملة مكانها حتى لو مختلفة عن عملة حساب الطرف، ولا «ناقص» بسبب اختلاف عملة
const parseProf = (v) => { if (!v) return null; try { const p = typeof v === 'string' ? JSON.parse(v) : v; return p && typeof p === 'object' ? p : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:51' }); return null; } };
let PLACE_PROF = new Map();
// قرار المالك 54765421 (3 ديسمبر 2026): أي زيادة في وقت التحميل/التعتيق فوق 10% من الوقت المجاني
// تروح «مراجعة أوبريشن» تلقائيًا. القفل على الفاتورة بس — النقلة نفسها ما تتقفلش.
const DET_REVIEW_PCT = 0.10;
function detHoursCalc(x, ctx) { const S = (ctx && ctx.S) || D.getSettings(), par = ctx && ctx.par, trk = ctx && ctx.trk, places = (ctx && ctx.places) || PLACE_PROF;
  const on = detOn(x), miss = [], tk = trk ? trk.get(x.truck) : null, auto = tk ? M.detKindOf(tk.type) : null, kind = M.DET_KINDS.includes(x.det_kind) ? x.det_kind : auto;
  if (!kind) miss.push(tk ? `نوع الشاحنة (${tk.type || 'فاضي'}) ليس جامبو ولا شاحنة` : 'نوع العربية ناقص');
  const local = Object.assign(M.detHourly(S), { currency: BASE, intl: false, src: 'المحلي الافتراضي' });
  const sites = []; for (const [k, l, h, pl] of [['load', 'التحميل', x.det_load_hours, x.from_place_id], ['unload', 'التعتيق', x.det_unload_hours, x.to_place_id]]) { if (!on.includes(l) || !(N(h) > 0)) continue;
    const pp = pl ? places.get(pl) : null; const prof = pp ? Object.assign(M.detHourly({ det_hourly: pp }), { currency: pp.currency || BASE, intl: !!pp.intl, terms: pp.terms || '', src: 'مكان ' + pl }) : local; const _fh = N(prof.free_hours), _ov = _fh > 0 ? (N(h) - _fh) / _fh : null;   // prof = بروفايل المكان أو المحلي
    sites.push({ site: k, label: l, hours: N(h), free_hours: _fh || null, over_pct: _ov, over_review: _ov != null && Math.round(_ov * 1e6) / 1e6 > DET_REVIEW_PCT, place: pl || null, prof }); }
  // عملة العطلة = عملة مكان العطلة نفسه (قرار المالك 55275840): تُحسب وتُعرض بعملة المكان، من غير أي تحويل ومن غير أي مقارنة بعملة حساب المورد أو العميل
  // بروفايل العميل يحدد مبلغه هو فقط، لا العملة. لو مكانان بعملتين: كل مكان بند مستقل بعملته (groups)، ولا رفض بسبب اختلاف العملة
  const pty = par ? par.get(x.client) : null, ov = pty ? parseProf(pty.det_profile_c) : null, cProf = ov ? Object.assign(M.detHourly({ det_hourly: ov }), { currency: ov.currency || BASE, src: 'بروفايل العميل' }) : null;   // بروفايل العميل بيحدد المبلغ بس وبعملته هو — ما ينفعش يتطبق على مكان بعملة تانية
  if (miss.length) return { kind, kindSrc: M.DET_KINDS.includes(x.det_kind) ? 'يدوي' : auto ? 'الشاحنة' : null, missing: miss, sites };
  const mk = M.quoteMarkup(S); let nights = 0; const gs = new Map(), gc = new Map();
  let cpUsed = false;
  for (const t of sites) { const a = M.detHoursAmount(t.hours, kind, t.prof); nights += a.nights; t.amount = a.amount; t.nights = a.nights;
    const useCP = cProf && (cProf.currency || BASE) === (t.prof.currency || BASE); if (useCP) cpUsed = true;   // بروفايل العميل للمكان الذي عملته عملة البروفايل فقط — مكان دولي يُحسب من بروفايل المكان نفسه
    const cRaw = useCP ? M.detHoursAmount(t.hours, kind, cProf).amount : a.amount * (1 + mk); t.c_amount = round2(cRaw);
    const cur = t.prof.currency || BASE; gs.set(cur, (gs.get(cur) || 0) + a.amount); gc.set(cur, (gc.get(cur) || 0) + cRaw); }
  const grp = (m) => [...m.entries()].map(([cur, amt]) => ({ cur, amt: round2(amt) }));
  const groups = grp(gs), c_groups = grp(gc), one = groups.length === 1 ? groups[0] : null, oneC = c_groups.length === 1 ? c_groups[0] : null;
  const _overSites = sites.filter((t) => t.over_review);
  return { kind, kindSrc: M.DET_KINDS.includes(x.det_kind) ? 'يدوي' : 'الشاحنة', review_required: _overSites.length > 0, review_sites: _overSites.map((t) => ({ site: t.label, hours: t.hours, free_hours: t.free_hours, over_pct: round2(t.over_pct * 100) })), missing: [], sites, groups, c_groups, mixed: groups.length > 1, amount: one ? one.amt : null, nights, s_cur: one ? one.cur : null, c_amount: oneC ? oneC.amt : null, c_cur: oneC ? oneC.cur : null, c_src: cpUsed ? 'بروفايل العميل' : 'معادلة النقلة', markup: mk }; }
// للتوافق: نفس الدالة القديمة بترجع المبلغ أو null
function detHours(x, load, unload, S) { const r = detHoursCalc(Object.assign({}, x, { det_load_hours: load, det_unload_hours: unload }), { S }); return r.missing.length ? null : { amount: r.amount, nights: r.nights }; }
const detHoursRec = (o) => N(o.det_load_hours) > 0 || N(o.det_unload_hours) > 0;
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
// ---- فحص موحّد: كل البنود المعلّقة على نقلة (قرار المالك 55366279) — لا إصدار فاتورة قبل أن تُحسم كل القرارات. أي نوع موافقة جديد يُضاف لهذه القائمة فقط ----
// 2026-12-15 (main، مراجعة): التجاوز يلغي الحجب للمرحلة التي تم عليها فقط، لا للنقلة كلها.
const overrideStages = (o) => String((o && o.stage_override_stages) || '').split(',').map((x) => x.trim()).filter(Boolean);
const PENDING_RULES = [
  { key: 'det_ops', when: (o) => !!o._det_wait, label: 'العطلة', who: 'اعتماد مدير التشغيل' },
  { key: 'det_client', when: (o) => !!o._det_client_wait, label: 'العطلة بالساعات', who: 'موافقة العميل' },
  { key: 'qty', when: (o) => !!o._qty_wait, label: 'الكمية الفعلية بعد التحميل', who: 'اعتماد مدير التشغيل أو الحسابات' },
  { key: 'weigh', when: (o) => !!o._weigh_wait, label: 'مطابقة كمية التحميل والتفريغ', who: 'تأكيد العميل وموافقة التشغيل' },   // قرار محمد ٩ ديسمبر ٢٠٢٦: الفرق خارج السماح بيمنع القفل والفاتورة لحد موافقة التشغيل بسبب
  { key: 'stage_review', when: (o) => !!o.stage_review_reason && !overrideStages(o).includes(String(o.stage_review_stage || '')), label: 'مرحلة تحتاج مراجعة', who: 'التشغيل' },
  { key: 'rent', when: (o) => N(o._rent_wait) > 0, label: 'فاتورة إيجار', who: 'اعتماد الحسابات' },
  { key: 'custody', when: (o) => N(o._cu_wait) > 0, label: 'عهدة', who: 'اعتماد الحسابات' },
];
function pendingItems(o) { return PENDING_RULES.filter(r => o && r.when(o)).map(r => ({ key: r.key, label: r.label, who: r.who })); }
const pendingMsg = (o) => { const p = pendingItems(o); return p.length ? 'مينفعش إصدار الفاتورة قبل ما كل البنود المعلّقة على النقلة تتحسم: ' + p.map(x => x.label + ' (مستني ' + x.who + ')').join('، ') + '.' : null; };

// 2026-12-21 (ذاكرة، بند main): نطاق اختياري — الموديل الكامل لكل الطلبات مش بيعيش سنة.
// النداء من غير opts زي ما هو بالحرف (نفس الكاش ونفس النتيجة). النداء بنطاق بيجهّز الصفوف المطلوبة
// والمرجعيات اللي بتخصها بس. الحساب نفسه هو نفسه — مفيش مسار تاني للحساب.
const SCOPE_REF = ['parties', 'trucks', 'drivers', 'employees', 'trailers', 'partners', 'partner_shares', 'partner_meetings', 'partner_distributions', 'partner_withdrawals'];
const SCOPE_LINK = ['custody', 'shortages', 'rent_bills', 'expenses', 'incidents', 'tax_payments'];
function _scopeLoad(sc) {
  const ent = String((sc && sc.entity) || 'operations');
  if (!M.entities[ent]) throw new Error('computeAll scope: كيان غير معروف: ' + ent);
  const lim = Math.max(1, Math.min(+((sc && sc.limit) || 50), 2000));
  const off = Math.max(0, +((sc && sc.offset) || 0));
  const where = []; const params = [];
  const w = (sc && sc.where) || {};
  // ٢٢ ديسمبر ٢٠٢٦ (طلب main): عمود مش موجود في where = طلب غلط من المستخدم (٤٠٠) مش خطأ سيرفر (٥٠٠).
  // قبل كده `?where={"foo":"x"}` كان بيوصل كـno such column — واللي بيدوّر على عيب في السيرفر بيضيّع وقت.
  const _have = (() => { try { return new Set(D.db.prepare('PRAGMA table_info("' + String(ent).replace(/"/g, '""') + '")').all().map((r) => r.name)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:136' }); return new Set(); } })();
  for (const k of Object.keys(w)) {
    const col = String(k).replace(/[^\w]/g, '');
    if (!col) { const e = new Error('اسم عمود غير صالح في where: ' + String(k).slice(0, 40)); e.status = 400; throw e; }
    if (_have.size && !_have.has(col)) { const e = new Error('عمود غير معروف: ' + col); e.status = 400; throw e; }
    const val = w[k];
    if (Array.isArray(val)) { if (!val.length) continue; where.push('"' + col + '" IN (' + val.map(() => '?').join(',') + ')'); params.push(...val); }
    else if (val !== null && val !== undefined) { where.push('"' + col + '" = ?'); params.push(val); }
  }
  const page = D.db.prepare('SELECT * FROM "' + ent + '"' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id LIMIT ? OFFSET ?').all(...params, lim, off);
  const R = {}; for (const e of Object.keys(M.entities)) R[e] = [];
  R[ent] = page;
  for (const e of SCOPE_REF) if (M.entities[e] && e !== ent) { try { R[e] = D.allRows(e); } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'compute.js:148' }); R[e] = []; } }
  const codes = page.map((r) => String(r.code || '')).filter(Boolean);
  const inList = (tbl, col) => (codes.length ? D.db.prepare('SELECT * FROM "' + tbl + '" WHERE "' + col + '" IN (' + codes.map(() => '?').join(',') + ') ORDER BY id').all(...codes) : []);
  if (ent === 'operations') {
    const ofs = [...new Set(page.map((o) => o.offer).filter(Boolean))];
    R.offers = ofs.length ? D.db.prepare('SELECT * FROM offers WHERE code IN (' + ofs.map(() => '?').join(',') + ') ORDER BY id').all(...ofs) : [];
    R.ledger = inList('ledger', 'operation');
    for (const e of SCOPE_LINK) if (M.entities[e]) { try { R[e] = inList(e, 'operation'); } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'compute.js:155' }); R[e] = []; } }
  } else if (ent === 'offers') {
    const ocode = [...new Set(page.map((f) => String(f.code || '')).filter(Boolean))];
    R.operations = ocode.length ? D.db.prepare('SELECT * FROM operations WHERE offer IN (' + ocode.map(() => '?').join(',') + ') ORDER BY id').all(...ocode) : [];
    R.ledger = inList('ledger', 'offer');
  } else {
    R.ledger = inList('ledger', 'party');
  }
  return R;
}
// UJ-CP-6.1: سطور الإشعارات الدائنة كمصادر منطقية لعرض الدفتر (مفيش كتابة في ledger).
// الملغى مابيدخلش. السطر متوسم _credit_note عشان journal.js يتخطاه (القيد متسجل عنده من credit_notes).
let _cnSkipped = null;   // اخر قراءة اتخطت لغياب الجدول (للشفافية)
function creditNotesSkipped() { return _cnSkipped; }
function creditNoteLedgerRows() {
  const out = [];
  let rows = [];
  // CREDIT-NOTES-SILENT-SKIP: كان `catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:172' }); return out; }` — أي فشل في قراءة الإشعارات
  // بيمسحها من رصيد العميل بصمت. الجدول اللي لسه مش موجود = مفيش إشعارات (مش خطأ، وبيتسجل مرة).
  // أي فشل تاني = الأرقام غلط => بيطلع للمستدعي مش بيتاكل.
  try { rows = D.db.prepare("SELECT code, party, currency, issue_date, subtotal, vat_amount, total FROM credit_notes WHERE COALESCE(status,'')<>'ملغاة'" + D.noTest('credit_notes')).all(); }
  catch (e) {
    // ٣١ ديسمبر ٢٠٢٦ (LAZY-TABLES-SILENT-EMPTY): «الجدول مش موجود» مش معناه «مفيش إشعارات» —
    // الجداول بتتعمل كسول، فكانت إشعارات دائنة بتختفي من الدفتر بصمت لحد أول فتح للشاشة.
    // بنعمل الجدول بنفس مسار المنتج (creditnotes.ensure) ونقرا تاني مرة واحدة. فشل تاني = ملاحظة مسجّلة.
    try { require('./creditnotes').ensure(); } catch (e2) { try { require('./procsafe').note('credit_notes ensure: ' + String((e2 && e2.message) || e2)); } catch (e3) { require('./procsafe').note('swallowed_read', e3, { where: 'compute.js:180' }); } }
    try { rows = D.db.prepare("SELECT code, party, currency, issue_date, subtotal, vat_amount, total FROM credit_notes WHERE COALESCE(status,'')<>'ملغاة'" + D.noTest('credit_notes')).all(); }
    catch (e4) {
      // ١ يناير ٢٠٢٧ (قرار محمد عبر main): لو قراية الإشعارات الدائنة فشلت، **الدفتر يقف** —
      // ممنوع الدفتر يطلع بأرقام ناقصة في السكوت. قبل كده كان بيرجع قايمة فاضية ودفتر اليومية
      // بيكمّل من غير الإشعارات، فالعميل يشوف رصيد مش مطابق.
      _cnSkipped = _cnSkipped || { where: 'credit_notes', message: String((e4 && e4.message) || e4 || '').slice(0, 120) };
      try { require('./procsafe').note('credit_notes: ' + _cnSkipped.message); } catch (e5) { require('./procsafe').note('swallowed_read', e5, { where: 'compute.js:185' }); }
      // MSA-0101 (١ يناير ٢٠٢٧): قالب واحد بمتغيّره بدل لزق نص + قيمة (حارس النصوص الملزوقة).
      // النص الجاهز زي ما هو للمستهلكين اللي مش شاشة، وبنضيف msg_key/msg_args للشاشة تعرضه مترجم.
      const _cnTpl = 'دفتر اليومية واقف: قراية الإشعارات الدائنة فشلت ({m}). الأرقام مش هتطلع ناقصة من غير الإشعارات.';
      const _cnArgs = { m: String(_cnSkipped.message || '') };
      const err = new Error(_cnTpl.replace(/\{(\w+)\}/g, (mm, kk) => (_cnArgs[kk] == null ? mm : String(_cnArgs[kk]))));
      err.code = 'CREDIT_NOTES_UNREADABLE'; err.cause = e4; err.msg_key = _cnTpl; err.msg_args = _cnArgs; throw err;
    }
  }
  for (const n of rows) {
    out.push({ code: n.code, date: n.issue_date, type: 'فاتورة عميل', party: n.party, operation: null, net: -N(n.subtotal), vat: -N(n.vat_amount), total: -N(n.total), cur: String(n.currency || BASE), payment: 0, review: 'معتمد', _void: false, void: null, _credit_note: n.code });
  }
  return out;
}
// CACHE-REBUILD-COUNTER (١ يناير ٢٠٢٧، طلب main): رقم واحد يقول الكاش بيتبني كام مرة — من غيره
//   مش بنعرف إن إعادة الحساب بقت كتير إلا بعد ما الأداء يقع. بيظهر في /api/health.
// سقف كتابة audit للتحذير: صف واحد في الدقيقة على الأكثر + مرة لكل (نقلة · رقمين) في عمر العملية.
//   كتابة جوه computeAll على مسار القراءة هي بالظبط الحلقة اللي اتصلحت النهاردة — فممنوع تتحول لنبض.
const _divSeen = new Set(); let _divLastAudit = 0;
function _divNote(code, d) {
  const k = String(code) + '|' + d.hand + '|' + d.agreed;
  if (_divSeen.has(k)) return;
  if (Date.now() - _divLastAudit < 60000) return;
  _divSeen.add(k); _divLastAudit = Date.now();
  try { D.audit('النظام (تلقائي)', (d.pct != null && d.pct > 10) ? 'price_hand_vs_offer_alert' : 'price_hand_vs_offer', 'operations', code, { hand: d.hand, agreed: d.agreed, diff: d.diff, pct: d.pct, message: d.message }); } catch (e) { }
}
function priceDivergences() {
  try {
    const ops = (cache && cache.R && cache.R.operations) || [];
    const items = ops.filter((o) => o && o.price_divergence).map((o) => Object.assign({ op: o.code }, o.price_divergence));
    return { count: items.length, over_10pct: items.filter((x) => x.pct != null && x.pct > 10).length, items };
  } catch (e) { return { count: 0, over_10pct: 0, items: [] }; }
}
let _rebuilds = 0, _hits = 0, _deferred = 0, _lastBuildAt = 0, _lastBuildMs = 0;
// CACHE-DEBOUNCE (١ يناير ٢٠٢٧، أمر main): أي كتابة كانت بتسقّط الكاش والبناء ٦ ثواني، ومع ١٦ كتابة/ثانية
//   (حلقة bol_issue_blocked) كان بيبني كل طلب ⇒ السيرفر يقع. الحد الأدنى بين بناءين: DIZIEL_CACHE_MIN_MS
//   (افتراضي ٣٠٠٠ms). جوه النافذة بنخدم النسخة القديمة **السليمة** بدل ما نبني تاني، والبناء بيحصل على
//   أول قراءة بعد النافذة. الرقم ظاهر في /api/health: cache_deferred + cache_last_ms.
const CACHE_MIN_MS = (() => { const n = Number(process.env.DIZIEL_CACHE_MIN_MS); return Number.isFinite(n) && n >= 0 ? n : 3000; })();
function cacheStats() { return { rebuilds: _rebuilds, hits: _hits, deferred: _deferred, has_cache: !!cache, cache_day: cacheDay || null, last_ms: Math.round(_lastBuildMs), min_gap_ms: CACHE_MIN_MS, last_at: _lastBuildAt || null }; }
function computeAll(opts) {
  const _t0 = process.hrtime.bigint();
  const v = D.getVersion(), day = todayISO();
  // القناة التانية (APP-WRITE-IMMEDIATE، ١ يناير ٢٠٢٧، أمر main): getVersion بيرجّع
  //   «عدّاد settings (bump)|data_version». عدّاد الـbump بيتحرك لما **التطبيق** يكتب، وdata_version
  //   لما **اتصال تاني** يكتب. التأجيل اتعمل عشان الكتابة الخارجية (سكربت/عملية تانية)، مش عشان
  //   كتابة التطبيق نفسها: تطبيق التأجيل على كتابة التطبيق بيخلي العميل يعمل طلب ويقرا بعده
  //   فيشوف «مفيش طلبات» — نفس عيب REQ-GET-CACHE-ONLY اللي اتقفل. فـbump ⇒ إبطال فوري.
  const _bumpPart = String(v).split('|')[0];
  const sc = (opts && opts.scope) || null;
  const _vis = !!(D.showTest && D.showTest());
  if (!sc && cache && cacheV === v && cacheDay === day && cacheVis === _vis) { _hits++; return cache; }
  const _appWrite = !!(cache && cacheDay === day && cacheBump !== _bumpPart);
  // نسخة قديمة سليمة + جوه نافذة الـdebounce **وكتابة خارجية** ⇒ بنخدمها؛ البناء بعد النافذة
  if (!sc && cache && cacheDay === day && cacheVis === _vis && !_appWrite && (Date.now() - _lastBuildAt) < CACHE_MIN_MS) { _deferred++; _hits++; return cache; }
  if (!sc) _rebuilds++;
  const S = D.getSettings(); const today = day;
  const R = sc ? _scopeLoad(sc) : (() => { const o = {}; for (const e of Object.keys(M.entities)) o[e] = D.allRows(e); return o; })();
  // 2026-12-19: صف واحد في parties نوعه NULL كان بيوقّع computeAll كله (p.type.startsWith) وكل الشاشات 500.
  // التطبيع قبل أي استخدام — الديف الأصغر الآمن.
  for (const _p of (R.parties || [])) _p.type = String(_p.type || '');
  const by = (arr) => new Map(arr.map(r => [r.code, r]));
  const emp = by(R.employees), par = by(R.parties), trk = by(R.trucks), drv = by(R.drivers), off = by(R.offers), ops = by(R.operations);
  // 2026-12-08: المؤرشف يبقى في الخرائط (حتى تبقى أسماء السائقين ترد داخل النقلات) ويُزال من قوائم الكيانات
  // الرقم القومي المؤقت: علم واضح لكل صف حتى تفرّقه الشاشات والمستندات عن الحقيقي
  try { const NG = require('./nidguard'); for (const _e of ['drivers', 'persons', 'employees']) for (const r of (R[_e] || [])) r.nid_placeholder = NG.isPh(r) ? 1 : 0; } catch (e) { console.error('compute nid flag: ' + (e && e.message)); }
  for (const _e of ['drivers', 'trucks', 'operations', 'offers', 'leads']) if (Array.isArray(R[_e])) R[_e] = R[_e].filter((r) => !r.is_archived);

  // ---- الشركاء (WP-27): اسم الشريك على السطور، والحصة الحالية = الافتتاحية + حركة الحصص ----
  {
    const prt = by(R.partners || []);
    for (const p of (R.partners || [])) { p.share_moved = 0; }
    for (const m of (R.partner_shares || [])) {
      const sign = (m.kind === 'تخفيض' || m.kind === 'استرداد') ? -1 : 1;
      if (prt.has(m.partner)) prt.get(m.partner).share_moved = round2(N(prt.get(m.partner).share_moved) + sign * N(m.pct));
      if (m.kind === 'نقل' && m.from_partner && prt.has(m.from_partner)) prt.get(m.from_partner).share_moved = round2(N(prt.get(m.from_partner).share_moved) - N(m.pct));
      const pn = prt.get(m.partner); m.partner_name = pn ? pn.name : (m.partner ? 'كود غير موجود' : '');
      const fn = prt.get(m.from_partner); m.from_partner_name = fn ? fn.name : '';
    }
    for (const p of (R.partners || [])) p.share_now = round2(N(p.share_pct) + N(p.share_moved));
    for (const d of (R.partner_distributions || [])) { const pn = prt.get(d.partner); d.partner_name = pn ? pn.name : (d.partner ? 'كود غير موجود' : ''); }
  }

  // UJ-CP-6.1 (2026-12-22): الإشعارات الدائنة بتدخل عرض الدفتر كسطور سالب — من غير كتابة في جدول ledger.
  // المنطق في creditNoteLedgerRows() عشان التيستات تستخدم نفس الدالة مش نسخة منها.
  // ١ يناير ٢٠٢٧ (قرار محمد عبر main): ممنوع بلع فشل الإشعارات الدائنة هنا — كان بيرجّع دفتر ناقص بصمت.
  // الجدول الغايب بيتعمل في creditNoteLedgerRows بنفسه؛ أي فشل بعده = الدفتر يقف بالرسالة.
  try { for (const _cn of creditNoteLedgerRows()) R.ledger.push(_cn); }
  catch (e) {
    if (e && e.code === 'CREDIT_NOTES_UNREADABLE') throw e;
    require('./procsafe').note('swallowed_read', e, { where: 'compute.js:227' });
  }
  // ---- ledger ----
  for (const r of R.ledger) {
    const p = par.get(r.party); const inv = r.type === 'فاتورة عميل' || r.type === 'فاتورة مورد'; const wht = M.WHT_TYPES.includes(r.type); r._wht = wht; const pay = r.type === 'تحصيل من عميل' || r.type === 'سداد لمورد' || wht;   // الخصم الضريبي ينقص الرصيد كالدفعة، لكنه ليس نقدية
    r.party_name = p ? p.name : (r.party ? 'كود غير موجود' : ''); r.party_name_en = p ? (p.name_en || '') : (r.party ? 'unknown code' : ''); r.party_type = p ? p.type : ''; r.cur = curOf(r.currency); r.currency = r.cur;
    // VAT-RATE-ONE-SOURCE (٢ يناير ٢٠٢٧): نفس دالة المسارات التانية — مفيش ٠٫١٤ بصمت.
    r.vat = inv ? mul(r.net, blank(r.vat_rate) ? require('./vatrate').rate({}) : r.vat_rate) : null;
    r.total = blank(r.net) ? null : round2(N(r.net) + N(r.vat));
    r._hold = r.void !== 'نعم' && (r.review === 'بانتظار الاعتماد' || r.review === 'مرفوض'); r._void = r.void === 'نعم' || r._hold; r.state = r.void === 'نعم' ? 'ملغى' : r._hold ? r.review : 'سارٍ';   // PH-10-F03: القيد اليدوي لا يُرحَّل (لا يدخل أي حساب) قبل اعتماد شخص آخر                 // القيد الملغى يبقى في السجل لكنه لا يدخل في أي حساب
    r.invoice = inv && !r.merged && !r._void ? r.total : null; r.payment = pay && !r._void ? r.total : null;   // الفاتورة القديمة المدمجة في حساب النقلة لا تُحسب مرتين
    r.due = inv && r.date && p ? addDays(r.date, N(p.credit_days)) : null;
    const isCl = r.type === 'فاتورة عميل' || M.PAY_C.includes(r.type);
    r.check = blank(r.date) || blank(r.type) || blank(r.net) ? 'ناقص (تاريخ/نوع/مبلغ)' : !p ? 'كود الطرف غير موجود'
      : isCl && !String(p.type || _noteNoType(p)).startsWith('عميل') ? 'النوع لا يناسب الطرف (ليس عميلاً)' : !isCl && String(p.type || _noteNoType(p)).startsWith('عميل') ? 'النوع لا يناسب الطرف (عميل)'
      : pay && !wht && blank(r.method) ? 'اختر طريقة الدفع' : r.operation && !ops.has(r.operation) ? 'كود العملية غير موجود' : 'سليم';
    if (r.merged) r.check = 'سليم'; if (r._void) r.check = r._hold ? r.review : 'ملغى';
  }
  const ledByParty = new Map(), ledByOp = new Map();
  for (const r of R.ledger) { if (r._void) continue; (ledByParty.get(r.party) || ledByParty.set(r.party, []).get(r.party)).push(r); if (r.operation) (ledByOp.get(r.operation) || ledByOp.set(r.operation, []).get(r.operation)).push(r); }

  // ---- المقطورات وربطها بالقاطرات ----
  const trl = by(R.trailers); const trlTruck = new Map(); for (const t of R.trucks) if (t.trailer && !trlTruck.has(t.trailer)) trlTruck.set(t.trailer, t);
  for (const x of R.trailers) { x.dims = [x.len_m, x.width_m, x.height_m].some(v => !blank(v)) ? [x.len_m, x.width_m, x.height_m].map(v => blank(v) ? '؟' : String(+v)).join(' × ') + ' م' : ''; const sp = par.get(x.supplier); x.supplier_name = sp ? sp.name : (x.supplier ? 'كود غير موجود' : ''); x.supplier_name_en = sp ? (sp.name_en || '') : ''; const ow = par.get(x.owner); x.owner_name = ow ? ow.name : (x.owner ? 'كود غير موجود' : ''); x.owner_name_en = ow ? (ow.name_en || '') : ''; const tk = trlTruck.get(x.code); x.truck = tk ? tk.code : ''; x.truck_plate = tk ? tk.head_plate : '';
    const ds = [x.license_exp, x.insurance_exp].filter(v => !blank(v)).sort(); x.days_left = ds.length ? dayDiff(ds[0], today) : null; x.license_status = !ds.length ? 'غير مسجل' : x.days_left < 0 ? 'منتهي' : x.days_left <= S.alert_days ? 'ينتهي قريباً' : 'ساري'; x.approval = AP.of(x); }
  // ---- trucks ----
  const _docsMap = (() => { try { return require('./docsgate').loadAll(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:251' }); return new Map(); } })();
  const _docsGate = (() => { try { return require('./docsgate'); } catch (e) { console.error('compute docsgate load: ' + (e && e.message)); return null; } })();
  const cat = (t) => { if (blank(t)) return ''; let c = ''; for (const [n, m] of M.LOAD_CATS) if (+t >= m) c = n; return c; };
  for (const t of R.trucks) {
    const sp = par.get(t.supplier), o1 = par.get(t.owner1), o2 = par.get(t.owner2), oe = emp.get(t.ops_emp);
    t.supplier_name = sp ? sp.name : (t.supplier ? 'كود غير موجود' : ''); t.supplier_name_en = sp ? (sp.name_en || '') : ''; t.owner1_name = o1 ? o1.name : (t.owner1 ? 'كود غير موجود' : ''); t.owner2_name = o2 ? o2.name : (t.owner2 ? 'كود غير موجود' : '');
    t.ops_name = oe ? oe.name : (t.ops_emp ? 'كود غير موجود' : ''); t.load_cat = cat(t.tons);
    t.payload_allowed = Number(t.payload_tons) > 0 ? Number(t.payload_tons) : null;   // 2026-12-14: الحمولة المسموحة = الرقم المطبوع في الرخصة، لا فرق محسوب
    t.data_missing = [Number(t.tare_tons) > 0 ? null : 'وزن', Number(t.payload_tons) > 0 ? null : 'حمولة'].filter(Boolean);
    { const _ax = require('./axleload').resolve(t.axle_config); t.legal_tons = _ax ? _ax.printed_tons : null; t.axle_desc = _ax ? _ax.title : ''; }
    if (!t.trailer) { try { const _tc = D.db.prepare("SELECT trailer FROM trip_combination WHERE tractor=? AND COALESCE(trailer,'')<>'' ORDER BY COALESCE(attached_at,'') DESC, id DESC LIMIT 1").get(t.code); if (_tc && _tc.trailer) { t.trailer = _tc.trailer; t.trailer_source = 'combination'; } } catch (e) { console.error('compute trailer combination ' + String(t && t.code) + ': ' + (e && e.message)); } }
    const tl = trl.get(t.trailer); t.trailer_plate = (tl ? String(tl.plate || '').trim() : '') || String(t.trailer_plate || '').trim();   // TRUCK-TWO-PLATES: لو مفيش سجل مقطورة مربوط، الرقم المكتوب على العربية نفسه هو المصدر t.trailer_exp = tl ? tl.license_exp || null : null;
    const ds = [t.head_exp, t.trailer_exp, t.insurance_exp].filter(x => !blank(x)); t.nearest_exp = ds.length ? ds.sort()[0] : null; t.days_left = t.nearest_exp ? dayDiff(t.nearest_exp, today) : null;
    t.license_status = !t.nearest_exp ? 'غير مسجل' : t.days_left < 0 ? 'منتهي' : t.days_left <= S.alert_days ? 'ينتهي قريباً' : 'ساري';
    const trailer = /تريلا|جرار/.test(String(t.type || ''));   // 2026-12-15 (قرار محمد): تريلا وجرار لازم مقطورة مربوطة — من غيرها العربية ناقصة
    t.missing = ['type', 'status', 'brand', 'year', 'chassis', 'motor', 'tons', 'supplier', 'head_exp', 'insurance_exp', 'ops_emp'].filter(k => blank(t[k])).length + (trailer ? ['trailer', 'trailer_exp'].filter(k => blank(t[k])).length : 0);
    t.completeness = t.missing === 0 ? 'مكتمل' : `ناقص (${t.missing})`; t.approval = AP.of(t);
    { const _st = _docsGate ? _docsGate.stateFrom(_docsMap.get(t.code) || [], t) : null;
      t.docs_status_code = _st ? _st.status_code : '';
      t.docs_state = _st ? _st.label.ar : '';
      t.docs_missing = _st && _st.status_code === 'no_doc' ? 'رخصة العربية' : _st && _st.missing_fields.length ? _st.missing_fields.map((f) => f.ar).join('، ') : ''; }
    t.body_std = (CG.codeOfBody(t.body_type) || CG.codeOfBody(t.type) || (tl ? CG.codeOfBody(tl.type) : '')) ? 'معياري' : 'غير معياري';   // h53b: تنبيه أن نوع الجسم حر لا معياري
    // المورد هو المسؤول عن إجمالي حساب الشاحنة. المالك بيان اختياري، والنظام لا يسجّل نسب ملكية
    t.own_check = blank(t.supplier) ? 'ناقص المالك' : !sp || (!blank(t.owner1) && !o1) || (!blank(t.owner2) && !o2) ? 'كود غير موجود' : !blank(t.owner1) && t.owner1 === t.owner2 ? 'المالكان متطابقان' : (sp.type !== 'مورد' && !(sp.type === 'مالك فرد' && sp.agent)) ? 'الكود ليس مورداً' : 'سليم';   // بند 36: المالك المسجّل عبر وكيل بيقف في خانة المورد — حركاته تمر عبر وكيله
    { const dm = (x) => x && [x.len_m, x.width_m, x.height_m].some(v => !blank(v)) ? [x.len_m, x.width_m, x.height_m].map(v => blank(v) ? '؟' : String(+v)).join(' × ') + ' م' : ''; t.dims = dm(tl) || dm(t); }   // أبعاد المقطورة المربوطة لو متسجلة، وإلا أبعاد الشاحنة نفسها
  }
  // ---- drivers ----
  for (const d of R.drivers) {
    const sp = par.get(d.supplier); d.supplier_name = sp ? sp.name : (d.supplier ? 'كود غير موجود' : ''); d.supplier_name_en = sp ? (sp.name_en || '') : '';
    const dl = blank(d.license_exp) ? null : dayDiff(d.license_exp, today);
    d.license_status = dl === null ? 'غير مسجل' : dl < 0 ? 'منتهية' : dl <= S.alert_days ? 'تنتهي قريباً' : 'سارية';
    d.missing = ['national_id', 'phone', 'license_no', 'license_class', 'license_exp', 'status'].filter(k => blank(d[k])).length;
    d.completeness = d.missing === 0 ? 'مكتمل' : `ناقص (${d.missing})`; d.approval = AP.of(d);
  }
  //   ---- العُهد والعجز: مجموع العُهد السارية والعجز المعتمد لكل نقلة (هو الذي يُخصم في حسابها) ----
  const custC = new Map(), custS = new Map(), shC = new Map(), shS = new Map(), custW = new Map(); const addTo = (m, k, v) => { if (N(v)) m.set(k, round2((m.get(k) || 0) + N(v))); };
  for (const x of R.custody) { x._void = x.void === 'نعم'; x._wait = !x._void && x.review === CU_WAIT; x._no = !x._void && x.review === CU_NO; x.state = x._void ? 'ملغاة' : x._wait ? CU_WAIT : x._no ? CU_NO : 'سارية'; x._on = !x._void && !x._wait && !x._no;
    if (x._wait && x.operation) custW.set(x.operation, (custW.get(x.operation) || 0) + 1);
    if (!x._on) continue;   // المعلّقة والمرفوضة والملغاة لا تدخل حساب النقلة
    if (x.side !== 'المورد فقط') addTo(custC, x.operation, x.amount); if (x.side !== 'العميل فقط') addTo(custS, x.operation, x.amount); }
  for (const x of R.shortages) { if (x.status !== 'معتمد') continue; addTo(shC, x.operation, x.c_amount); addTo(shS, x.operation, x.s_amount); }
  // ---- operations ----
  let payOwners = new Set(); try { payOwners = new Set(D.db.prepare("SELECT DISTINCT owner_code FROM owner_pay_accounts WHERE active=1 AND approved_at IS NOT NULL").all().map(r => r.owner_code)); } catch (e) { console.error('compute payOwners: ' + (e && e.message)); }
  let validBols = new Set(); try { validBols = new Set(D.db.prepare("SELECT op_code FROM bols WHERE status='valid'").all().map(r => r.op_code)); } catch (e) { console.error('compute validBols: ' + (e && e.message)); }
  // SIGN-POD-NOT-LINKED-TO-CLOSE (٢ يناير ٢٠٢٧): الإثبات بقى بييجي من تلات مداخل (بورتال · سواق · مستلم)
  //   والأنواع مختلفة — العدّاد بيقرا الاتنين عشان مفيش إثبات يختفي من الشاشة بعد التوحيد.
  const pods = new Map(D.db.prepare("SELECT ref_code, COUNT(*) c FROM attachments WHERE entity='operations' AND kind IN (?, 'pod_partner') GROUP BY ref_code").all(POD_KIND).map(r => [r.ref_code, r.c]));
  // EX-126: جلسة القيادة — الحركة والفجوات لكل نقلة (آخر جلسة)، لتظهر في شاشة العمليات
  let drvSess = new Map();
  try { drvSess = new Map(D.db.prepare("SELECT op, moving_sec, unknown_gap_minutes, started_at, status FROM drv_sessions WHERE id IN (SELECT MAX(id) FROM drv_sessions GROUP BY op)").all().map(r => [r.op, r])); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:298' }); drvSess = new Map(); }
  const loadPhotos = require('./loadphotos').mapAll();   // DRIVER-PHOTO-TWO-PATHS-SILENT: مرفق «صور التحميل» + صور مرحلة التحميل من أحداث المراحل (كان بيقرا مكان واحد)
  // D26: أول وقت بداية فعلية مسجل على النقلة — أساس رسوم الإلغاء (وإن لم يوجد، نستخدم الحالة)
  const movedAt = new Map(D.db.prepare("SELECT op, MIN(event_at) t FROM op_stage_events WHERE COALESCE(void,0)=0 GROUP BY op").all().map(r => [r.op, r.t]));
  // D25: نوع العربية لكل نقلة — للمعادلة (المسافة × الوقت × نوع العربية × المعامل)
  const ttOf = new Map(D.db.prepare("SELECT o.code c, COALESCE(f.truck_type, t.type, '') tt FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN trucks t ON t.code=o.truck").all().map(r => [r.c, r.tt]));   // إثباتات التسليم المرفوعة لكل نقلة
  const rentBy = new Map(); for (const b of R.rent_bills || []) { b._void = b.void === 'نعم'; b._wait = !b._void && b.review === M.RB_WAIT; b._no = !b._void && b.review === M.RB_NO; b._on = !b._void && !b._wait && !b._no; b.state = b._void ? M.RB_VOID : b._wait ? M.RB_WAIT : b._no ? M.RB_NO : M.RB_OK; (rentBy.get(b.operation) || rentBy.set(b.operation, []).get(b.operation)).push(b); }
  try { PLACE_PROF = new Map(D.db.prepare('SELECT code, det_profile FROM places WHERE det_profile IS NOT NULL').all().map(r => [r.code, parseProf(r.det_profile)]).filter(r => r[1])); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:305' }); PLACE_PROF = new Map(); }
  const PLACE_NM = new Map(D.db.prepare('SELECT code, name FROM places').all().map(r => [r.code, r.name]));   // 2026-12-14: اسم مكان التحميل من from_place_id لما النقلة ملهاش عرض
  const opsByOffer = new Map(); const activeByTruck = new Map();   // فهارس بتتبني مرة واحدة: كل حسبة بعدها بتاخد من الفهرس بدل ما تلف على كل النقلات
  for (const o of R.operations) { (opsByOffer.get(o.offer) || opsByOffer.set(o.offer, []).get(o.offer)).push(o); if (ACTIVE.has(o.status)) activeByTruck.set(o.truck, (activeByTruck.get(o.truck) || 0) + 1); }
  // 2026-12-21 (أداء، بند main): تاريخ السعر كان استعلام COUNT على price_log لكل نقلة — ٥٤٠٠ استعلام في computeAll واحدة.
  // بقى استعلام تجميع واحد على مستوى الجدول، والقراءة من خريطة. نفس النتيجة بالحرف: صفوف NULL مكان لا تطابق ''.
  const _histKey = (a, b) => String(a == null ? '' : a) + '\u0000' + String(b == null ? '' : b);
  const priceHist = new Map();
  try { for (const r of D.db.prepare('SELECT from_place, to_place, COUNT(*) c FROM price_log GROUP BY from_place, to_place').all()) { if (r.from_place == null || r.to_place == null) continue; priceHist.set(_histKey(r.from_place, r.to_place), +r.c || 0); } }
  catch (e) { console.error('compute price history: ' + (e && e.message)); }
  for (const o of R.operations) {
    const of_ = off.get(o.offer); const cl = of_ ? par.get(of_.client) : null; const t = trk.get(o.truck); const d = drv.get(o.driver);
    o.c_custody = custC.get(o.code) ?? null; o.s_custody = custS.get(o.code) ?? null; o._cu_wait = custW.get(o.code) || 0; o.c_short = shC.get(o.code) ?? null; o.s_short = shS.get(o.code) ?? null;
    o.client = of_ ? of_.client : ''; o.client_name = cl ? cl.name : ''; o.client_type = cl ? cl.type : ''; o.from_place = of_ ? of_.from_place : (PLACE_NM.get(o.from_place_id) || ''); o.to_place = of_ ? of_.to_place : '';
    const se = cl ? emp.get(cl.sales_emp) : null; o.sales_emp = cl ? cl.sales_emp || '' : ''; o.sales_emp_name = se ? se.name : '';
    // UJ-ORDER-20: شاشة العمليات تفرّق طلب الوكيل/المالك بمصدره وبشروطه (نفس حقول العرض، مفيش مسار تاني)
    o.requester_role = of_ ? String(of_.requester_role || '') || (of_.client ? 'client' : '') : '';
    o.requester_label = o.requester_role === 'agent' ? 'وكيل' : o.requester_role === 'owner' ? 'مالك' : o.requester_role === 'client' ? 'عميل' : '';
    o.requester_terms = of_ ? { pay_terms: of_.pay_terms || null, pay_method: of_.pay_method || null, credit_days: of_.credit_days ?? null, advance_pct: of_.advance_pct ?? null, price_basis: of_.price_basis || null, special_terms: of_.special_terms || null } : null;
    o.plate = t ? t.head_plate : ''; o.supplier = o.supplier_snap || (t ? (t.supplier || t.owner1 || '') : '');   /* TRIP-SUPPLIER-NOT-SET-ON-ASSIGN (٣٠/١٢): لو العربية مالهاش مورد، المالك هو المورّد — من غيره البوليصة مستحيلة (operator.name) */ const osp = par.get(o.supplier); o.supplier_name = osp ? osp.name : (o.supplier ? 'كود غير موجود' : '');
    // OPS-EMP-UNASSIGNED (٢٩ ديسمبر ٢٠٢٦): الحقل المسجّل على النقلة هو المصدر — كود العربية كان بيطمسه
    // (o.ops_emp = t.ops_emp)، فأي موظف أوبريشن مسند على النقلة كان يظهر «غير مسندة».
    const _oeCode = String((o.ops_emp == null ? '' : o.ops_emp) || (t && t.ops_emp) || '').trim();
    const oe = _oeCode ? emp.get(_oeCode) : null; o.ops_emp = _oeCode; o.ops_emp_name = oe ? oe.name : 'غير مسندة';   // PH-07-F15
    o.driver_name = d ? d.name : '';
    o._o1 = o.owner1_snap || (t ? t.owner1 : ''); o._o2 = o.owner2_snap || (t ? t.owner2 : '');
    // ---- حساب النقلة بالطريقة المعتمدة ----
    //   الإجمالي للعميل  = الوزن × نولون العميل + بياتات + عطلات + رسوم طريق + عمولة ديزل
    //   الإجمالي للمورد  = الوزن × نولون المورد + بياتات + عطلات + رسوم طريق + إكرامية
    //   القيمة النهائية = الإجمالي (+ الضريبة للعميل) − (عهدة + خصم مكتب + عجز)   |   الرصيد = مجموع القيم النهائية − الدفعات
    // الكمية: نقلة قديمة من غير طريقة حساب = الوزن لو مكتوب وإلا مبلغ مقطوع. نقلة بطريقة حساب بالكمية = الكمية الفعلية بعد اعتمادها، وقبل الاعتماد الحساب تقديري بالكمية المتفق عليها. المبلغ المقطوع = 1
    const basis = calcBasis(o), qAct = N(o.tons) > 0 ? N(o.tons) : null, qPlan = N(o.qty_plan) > 0 ? N(o.qty_plan) : null;
    o.qty_status = !basis ? '' : qAct == null ? M.QTY_NONE : (o.qty_review || M.QTY_OK); o._qty_ok = basis && o.qty_status === M.QTY_OK; o._qty_wait = basis && o.qty_status === M.QTY_WAIT; o._qty_need = basis && !o._qty_ok;
    const qty = !o.calc ? (qPlan ?? 1) : !basis ? 1 : o._qty_ok ? qAct : (qPlan ?? 1);   // 2026-12-10: نقلة من غير طريقة حساب = سعر نقلة (qty_plan لو متسجل) — لا أطنان
    o._qty_unknown = !o.calc && qPlan == null;   // كمية غير محددة: بنحسبها نقلة واحدة والعلامة ظاهرة
    const qtyS = o.calc && o.s_calc === M.CALC_LUMP ? 1 : qty;      // المورد بمبلغ مقطوع والعميل بالكمية
    o.qty = !o.calc ? qty : qty; o.calc_terms = calcTerms(o, true); o._qc = !o.calc ? qty : basis ? qty : null; o._qs = !o.calc ? qty : basis && o.s_calc !== M.CALC_LUMP ? qty : null;   // 2026-12-10: الكمية المعروضة = الكمية التي حُسب بها السعر، حتى لا يتناقض الكشف   // الكمية الظاهرة في كشف كل جانب
    const hasC = !blank(o.c_rate), hasS = !blank(o.s_rate);
    // العملات: حساب العميل، حساب المورد، والعمولة (الفاضي = نفس عملة العميل). العمولة بعملة مختلفة لها حساب منفصل (kinv) ومش بتدخل إجمالي العميل
    const cc = curOf(o.c_cur), sc = curOf(o.s_cur), kc = curOf(o.k_cur || o.c_cur); o.c_cur = cc; o.s_cur = sc; o.k_cur = kc; const kx = hasC && kc !== cc; o._kx = kx; o._fx = cc !== BASE || sc !== BASE || kc !== BASE;
    o.cargo = o.cargo || (of_ ? of_.cargo || '' : '');
    // TRUCK-TWO-PLATES-ALL-DOCS (٢٩ ديسمبر ٢٠٢٦): كل نقلة بتحمل رقمين — لوحة القاطرة (head_plate/plate) ولوحة المقطورة (trailer_plate).
    //   الأولوية: سجل المقطورة المربوط على النقلة (trailer_code) ← الرقم المكتوب على النقلة نفسها ← مقطورة العربية المربوطة.
    //   قبل كده الرقم المكتوب على النقلة كان بيتمسح لو مفيش trailer_code، والنقلة كانت تطلع بلا مقطورة.
    const _trlCode = String(o.trailer_code || (t ? t.trailer || '' : '') || '').trim();
    const _otl = _trlCode ? trl.get(_trlCode) : null;
    o.head_plate = String(o.plate || '').trim();
    const _storedTrl = String(o.trailer_plate == null ? '' : o.trailer_plate).trim();   // الرقم المكتوب على النقلة نفسها (عمود trailer_plate — migration ٢٩ ديسمبر)
    o.trailer_plate = (_otl ? String(_otl.plate || '').trim() : '') || _storedTrl || (t ? String(t.trailer_plate || '').trim() : '');
    o.trailer = o.trailer_plate;
    // العمولة: مبلغ مكتوب، أو نسبة من النولون (الوزن × نولون العميل). للمقاول والمكتب فقط، والشركة عمولتها داخل النولون (الخادم بيرفض إدخالها)
    const periodic = isPeriodic(o); o._periodic = periodic; o._rent_all = periodic ? (rentBy.get(o.code) || []) : []; o._bills = o._rent_all.filter(b => b._on); o.rent_billed = null; o.rent_status = ''; o.rent_until = null; o._rent_due = false; o._rent_wait = 0;
    if (periodic) { o.qty_status = ''; o._qty_ok = o._qty_wait = o._qty_need = false; }   // الكمية في الإيجار الدوري تأتي من الفواتير، لا من خانة الوزن
    const nolonC = mul(qty, o.c_rate);
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main — بناء السعر): «سعر العميل = سعر المورد + مصاريف الطريق + العطلات +
    //   مصاريف التحميل + عمولة ديزل + التأمين + المصاريف الإدارية + الضرائب»، والعمولة سطر جوه سعر العميل
    //   ومحسوبة على **سعر المورد** (مش على الفرق بين السعرين). الأساس إعداد (settings.commission_base)
    //   أو تجاوز على النقلة (op_split.commission_base)؛ من غير سعر مورد بنرجع لنولون العميل.
    const _rvEarly = (() => { try { return require('./tripsplit').resolve(o.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:363' }); return null; } })();
    const _commBasis = (_rvEarly && _rvEarly.basis) || 'client';
    const _commBaseAmt = (_commBasis === 'supplier' && hasS) ? mul(qtyS, o.s_rate)
      : (_commBasis === 'client_minus_insurance' && N(o.ins_price) > 0 ? Math.max(0, nolonC - N(o.ins_price)) : nolonC);
    o.commission_base_kind = _commBasis; o.commission_base_amt = round2(_commBaseAmt);
    // ١ يناير ٢٠٢٧ (قرار محمد): العمولة = الباقي اللي بيتحسب في clientprice — ومفيش نسبة بديلة. على المسار
    //   ده (clientprice مش قادرة تحسب) مفيش عمولة غير المبلغ المكتوب بإيد، ومن غير سعر مورد ⇒ null.
    { const _hasCost = hasS || N(o.supplier_price) > 0;
      o.commission_amt = (!hasC || !_hasCost) ? null : (N(o.commission) ? N(o.commission) : null); }
    // 2026-12-22 (UJ-PRICE-COMM-1): العمولة المكتوبة على النقلة أساسها نولون العميل. ولو النولون ده جاي من عرض
    // مورد قبله العميل، فجوّه سعره هامش ديزل أصلًا (clientPrice = سعر الوكيل × (1+العمولة)) — يعني أساس العمولة فيه عمولة.
    // تنبيه ظاهر على النقلة (مش رفض: أساس عمولة الشريك التجاري قرار محمد لسه معلّق)، ومعه المبلغ لو كان الأساس سعر الوكيل.
    o._comm_base_warn = null; o._comm_base_alt = null; o._comm_base_diff = null;
    if (hasC && (N(o.commission_pct) !== 0 || N(o.commission) !== 0)) {
      try {
        const _cq = D.db.prepare("SELECT 1 FROM supplier_quotes WHERE offer=? AND COALESCE(accepted_via,'')='العميل' AND client_price IS NOT NULL AND COALESCE(status,'')<>'ملغى' LIMIT 1").get(String(o.offer || ''));
        if (_cq) {
          o._comm_base_warn = 'العمولة محسوبة على نولون جاي من عرض مورد قبله العميل — سعره فيه هامش ديزل، فأساس العمولة فيه عمولة';
          o._comm_base_alt = round2(mul(mul(qtyS, o.s_rate), N(o.commission_pct)));   // نفس العمولة لو أساسها سعر الوكيل
          o._comm_base_diff = round2(N(o.commission_amt) - o._comm_base_alt);
        }
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:381' }); o._comm_base_warn = null; }
    }
    // العطلات: الأيام المسجلة تدخل الحساب بعد اعتماد مدير التشغيل فقط. عطلة العميل = الأيام المحتسبة × سعر يوم العميل، وللمورد بسعر يومه
    // بعد الاعتماد المبلغ يُقرأ من المتخزّن على النقلة (لا من الإعدادات الحية)، فتغيير الأسعار لا يغيّر عطلات معتمدة
    // بعد اعتماد التشغيل المبلغ بيتقرا من المتخزّن على النقلة. وما يدخلش الحساب غير بعد موافقة العميل
    const hRec = detHoursRec(o), hSnap = hRec && o.det_review === M.DET_OK && !blank(o.det_hours_cfg);   // التثبيت بالـcfg: يشمل حالة مكانين بعملتين (المبلغ المفرد وقتها null)
    const hc = hRec ? detHoursCalc(o, { S, par, trk }) : null; o.det_kind_eff = hRec ? hc.kind || null : (M.DET_KINDS.includes(o.det_kind) ? o.det_kind : (trk.get(o.truck) ? M.detKindOf(trk.get(o.truck).type) : null)); o.det_kind_src = hc ? hc.kindSrc : null;
    const cfg0 = hSnap ? parseProf(o.det_hours_cfg) : null;
    const grpOf = (cfg, ck) => { const m = new Map(); for (const t of (cfg && cfg.sites) || []) { const cur = (t.prof && t.prof.currency) || BASE; const v = ck ? (t.c_amount != null ? N(t.c_amount) : N(t.amount) * (1 + N(cfg.markup))) : N(t.amount); m.set(cur, (m.get(cur) || 0) + v); } return [...m.entries()].map(([cur, amt]) => ({ cur, amt: round2(amt) })).filter(g => g.amt !== 0); };
    const dgS = !hRec ? [] : hSnap ? grpOf(cfg0, false) : (hc.missing.length ? [] : hc.groups);
    const dgC = !hRec ? [] : hSnap ? grpOf(cfg0, true) : (hc.missing.length ? [] : hc.c_groups);
    const dh = !hRec ? null : hSnap ? { amount: dgS.length === 1 ? dgS[0].amt : null, nights: N(o.det_hours_nights), client: dgC.length === 1 ? dgC[0].amt : null } : hc.missing.length ? null : { amount: hc.amount, nights: hc.nights, client: hc.c_amount };
    o.det_nights = hRec && dh ? dh.nights : null; o.det_missing = hRec && !hSnap && hc.missing.length ? hc.missing.join(' • ') : null; o._det_kind_missing = !!o.det_missing; o._det_conflict = hRec && (N(o.det_load_days) > 0 || N(o.det_unload_days) > 0);
    const dRec = hRec || N(o.det_load_days) > 0 || N(o.det_unload_days) > 0; const dd = detDays(o, o.det_load_days, o.det_unload_days), ds = detDays(o, o.det_load_days, o.det_unload_days, 's');
    o.det_days = dRec ? dd.total : null; o.det_days_s = dRec ? ds.total : null; o.det_terms_s = detTerms(o, 's'); o.det_status = dRec ? (o.det_review || M.DET_OK) : ''; o._det_on = dRec && o.det_status === M.DET_OK; o._det_wait = dRec && o.det_status === M.DET_WAIT; o.det_terms = detTerms(o);
    o._det_over_review = !!(hRec && !hSnap && hc && hc.review_required); o.det_over_pct = o._det_over_review ? (hc.review_sites[0] || {}).over_pct : null;
    if (o._det_over_review && o.det_status === M.DET_OK) { o.det_status = M.DET_WAIT; o._det_on = false; o._det_wait = true; }   // بند 463: مفيش اعتماد تلقائي لزيادة فوق 10%
    if (o._det_kind_missing) { o.det_status = M.DET_WAIT; o._det_on = false; o._det_wait = true; }   // بيانات ناقصة: ما تدخلش الحساب، وتستنى الاعتماد بعد ما تتكمّل
    if (hRec && hSnap) { const cd = o.det_client || ''; o._det_client_wait = cd !== M.DETC_OK && cd !== M.DETC_NO; if (cd === M.DETC_OK) { o.det_status = M.DET_OK; o._det_on = true; } else { o.det_status = cd === M.DETC_NO ? M.DET_CNO : M.DET_CWAIT; o._det_on = false; } }   // استرشادية: لازم موافقة العميل
    o._det_hours_hit = !!(hRec && hSnap && dgS.some(g => g.amt > 0));   // للتقييم: العربية اتعطلت فعلاً (اعتماد التشغيل) بغض النظر عن قرار العميل
    if (hRec) { const cfg = cfg0, sites0 = (cfg && cfg.sites) || hc.sites || [], pr = (sites0[0] && sites0[0].prof) || M.detHourly(S);
      const trms = [...new Set(sites0.map(t => t.prof && t.prof.terms).filter(x => x && String(x).trim()))];   // بنود كل مكان بتظهر في نص البند وللعميل
      o.det_terms = o.det_terms_s = `${detOn(o)}: أول ${pr.free_hours} ساعات سماح، بعدها بالساعة لحد ${pr.band2_end} ساعة، وبعدها بيات لكل 24 ساعة (استرشادية لحد موافقة العميل)` + (trms.length ? ' • بنود المكان: ' + trms.join(' • ') : '');
      o.det_days = o.det_days_s = null; o.det_amount_s = dh ? dh.amount : null; o.det_amount_c = dh ? dh.client : null;
      const cc0 = curOf(o.c_cur), sc0 = curOf(o.s_cur);
      o.s_det = hasS ? (o._det_on ? round2(sum(dgS.filter(g => g.cur === sc0), g => g.amt)) : 0) : null; o._det_sx = o._det_on ? dgS.filter(g => g.cur !== sc0) : [];   // العطلة بعملة المكان: الذي بعملة غير عملة النقلة بند مستقل بعملتها
      o.c_det = hasC ? (o._det_on ? round2(sum(dgC.filter(g => g.cur === cc0), g => g.amt)) : 0) : null; o._det_cx = o._det_on ? dgC.filter(g => g.cur !== cc0) : []; o._det_gc = dgC; }   // بالساعات: المبلغين من المتثبّت وقت الاعتماد
    else { o.c_det = hasC ? (o._det_on ? mul(dd.total, o.c_det_rate) : 0) : null; o.s_det = hasS ? (o._det_on ? mul(ds.total, o.s_det_rate) : 0) : null; }
    // DWELL-SINGLE-SOURCE — قرار محمد ٢٨ ديسمبر ٢٠٢٦ (٧:٤٧م، عبر main): شاشة العطلة (dwell_fee)
    // هي المعتمد، والقديم c_det المكتوب بإيد بيتشال — **بس** لما فيه سطر عطلة معتمد فعلاً للنقلة دي.
    // ممنوع يتحسبوا الاتنين. ولو مفيش معتمد على الشاشة، c_det بيفضل زي ما هو وبيتعلم للمراجعة
    // (dwell_no_approved_screen) — عشان ما نضيّعش مبلغ نقلة لسه مااتعتمدتش.
    if (String(o.dwell_system || '') === 'dwell_fee' && N(o.c_det) > 0) {
      const _dwellOk = String(o.dwell_fee_review || '') === 'معتمد' && N(o.dwell_fee_approved_egp) > 0;
      if (_dwellOk) { o.c_det_legacy = round2(N(o.c_det)); o.c_det = 0; o.dwell_single_source = 'dwell_fee'; }
      else { o.dwell_no_approved_screen = true; }
    }
    o.supplier_price = hasS ? round2(mul(qtyS, o.s_rate) + N(o.s_overnight) + N(o.s_det) + N(o.s_road) + N(o.s_div)) : null;
    // CLIENT-PRICE-SINGLE-SOURCE (قرار محمد 282180975): «سعر المورد وعمولتنا وكل الإضافات».
    //   سعر العميل بقى من الدالة الواحدة clientprice — و`c_rate` fallback للقراءة فقط لنقلة قديمة من غير مكوّنات.
    // سعر العرض المقبول مقدّس (قرار محمد عبر main ٢٨ ديسمبر): بنمرّر سعر النقلة المكتوب بإيد كـhand_price،
    // والدالة بتقرر: عرض مقبول ⇒ سعره، مكتوب بإيد ⇒ هو الأساس + العمولة، مفيش سعر ⇒ المكوّنات.
    const _cp = (() => { try { return require('./clientprice').fromOperation(Object.assign({}, o, { supplier_price: o.supplier_price, hand_price: hasC ? round2(nolonC) : null, negotiated: (!blank(o.agreed_reason) || (N(o.agreed_price) > 0 && hasC && N(o.agreed_price) < round2(nolonC))) }), {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:423' }); return null; } })();
    const _cpOk = !!(_cp && _cp.ok);
    o.client_price_source = _cpOk ? (_cp.source === 'agreed_offer' ? 'agreed_offer' : (_cp.source === 'hand_price' ? 'hand_price' : 'clientprice')) : 'c_rate_fallback';
    o.client_price_origin = _cpOk ? _cp.source : 'c_rate_fallback';
    // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ١٢:٥٦ · بند ٦): التحويلة محتاجة **موافقة العميل على السعر الجديد**.
    //   فرق التحويلة (c_div) مايدخلش سعر العميل غير لما يكون معتمد (c_div_approved = نعم).
    //   قبل الموافقة بيتحسب ويظهر كاقتراح بس، ومابيتحاسبش على العميل.
    const _divOk = String(o.c_div_approved || '').trim() === 'نعم';
    o.c_div_pending = (!_divOk && N(o.c_div) !== 0) ? round2(N(o.c_div)) : 0;
    const _cDiv = _divOk ? N(o.c_div) : 0;
    // AGREED-OFFER-PRICE-NOT-CARRIED (١ يناير ٢٠٢٧، أمر main — قياس على التيست): سعر العرض المقبول كان
    //   بيتحسب (`_cp.source === 'agreed_offer'`) ويتشال لو النقلة مفيش عليها `c_rate` مكتوب بإيد ⇒
    //   نقلة مسلَّمة بعرض مقبول و«سعر العميل = null» (لا فاتورة ولا بوليصة). السعر مقدّس بقرار محمد
    //   ٢٨ ديسمبر: عرض مقبول ⇒ سعره هو السعر، مش محتاج حد يكتبه تاني على النقلة.
    const _agreedOk = !!(_cpOk && _cp.source === 'agreed_offer');
    o.client_price = _agreedOk ? round2(_cp.client_price)
      : hasC ? (_cpOk ? round2(_cp.client_price) : round2(nolonC + N(o.c_overnight) + N(o.c_det) + N(o.c_road) + _cDiv + (kx ? 0 : o.commission_amt))) : null;   // WP-09: + فرق التحويلة للعميل (c_div) — بموافقة العميل بس
    // PRICE-HAND-VS-OFFER (١ يناير ٢٠٢٧، قرار main): قرار محمد ٢٨ ديسمبر بيمنع أي حد يغيّر سعر عرض
    //   مقبول — فالسعر بيفضل سعر العرض. بس `c_rate` المكتوب بإيد مايتجاهلش **بصمت**: لو مختلف،
    //   التحذير بيظهر على النقلة نفسها (للشاشة) وفي /api/health وفي audit. الفلوس بتضيع في الفرق
    //   اللي محدش شافه، مش في القاعدة.
    if (_agreedOk) {
      const _handTotal = hasC ? round2(nolonC) : null;
      const _agreedTotal = round2(_cp.client_price);
      if (_handTotal != null && Math.abs(_handTotal - _agreedTotal) > 0.5) {
        const _diff = round2(_handTotal - _agreedTotal);
        const _pct = _agreedTotal > 0 ? round2(Math.abs(_diff) / _agreedTotal * 100) : null;
        // MSA-0101 (١ يناير ٢٠٢٧): قالب واحد بمتغيّراته بدل لزق نص + قيم — وmsg_key/msg_args للشاشة.
        const _pdTpl = (_pct != null)
          ? 'سعر مكتوب بإيد {h} مختلف عن سعر العرض المقبول {a} — العرض هو السارٍ (فرق {p}%)'
          : 'سعر مكتوب بإيد {h} مختلف عن سعر العرض المقبول {a} — العرض هو السارٍ';
        const _pdArgs = { h: _handTotal, a: _agreedTotal };
        if (_pct != null) _pdArgs.p = _pct;
        o.price_divergence = {
          hand: _handTotal, agreed: _agreedTotal, diff: _diff, pct: _pct,
          level: (_pct != null && _pct > 10) ? 'تنبيه محاسب' : 'تحذير',
          message: _pdTpl.replace(/\{(\w+)\}/g, (mm, kk) => (_pdArgs[kk] == null ? mm : String(_pdArgs[kk]))),
          msg_key: _pdTpl, msg_args: _pdArgs,
        };
        _divNote(o.code, o.price_divergence);
      }
    }
    if (_cpOk) { o.cp_components = _cp.components; o.cp_warnings = _cp.warnings; o.cp_admin = _cp.admin; o.cp_admin_pct = _cp.components.find((c) => c.key === 'admin').pct;
      // ٢٨ ديسمبر ٢٠٢٦ (قرار main): رقم العمولة في الدفتر = العمولة اللي جوّه سعر العميل بالظبط — مفيش صفر مضلِّل
      o.commission_amt = _cp.commission; o.commission_pct_eff = _cp.commission_pct;
      // ١ يناير ٢٠٢٧: العمولة مش محسوبة (ناقص سعر مورد) ⇒ null وعلم ظاهر — مش صفر صامت في الضريبة والحصص.
      o._comm_missing = (_cp.commission == null);
      o._comm_missing_reason = (_cp.commission == null) ? (_cp.below_cost_loss > 0 ? 'BELOW_COST' : 'NO_SUPPLIER_PRICE') : null;
      // ١ يناير ٢٠٢٧ (قرار main): الباقي السالب = خسارة تحت التكلفة، مش عمولة سالبة ومش صفر.
      //   بتتسجل موجبة هنا، وبتظهر في كشف النقلة وفي تقرير «نقلات تحت التكلفة»، ومش بتدخل ضريبة/حصص/دفتر كإيراد.
      o.below_cost_loss = _cp.below_cost_loss != null ? _cp.below_cost_loss : null;
      // وعاء العمولة المعروض لازم يقول الحقيقة: عرض مقبول / سعر مكتوب بإيد / سعر المورد
      if (_cp.source === 'hand_price') { o.commission_base_kind = 'hand_price'; o.commission_base_amt = round2(nolonC); }
      else if (_cp.source === 'agreed_offer') { o.commission_base_kind = 'agreed_offer'; o.commission_base_amt = round2(_cp.agreed_price || 0); }
      // التنبيه (UJ-PRICE-COMM-1) بيتحسب تاني بعد ما العمولة النهائية اتحددت — فرق الأساس لازم يطابق الرقم اللي في الدفتر
      if (o._comm_base_warn) { o._comm_base_alt = round2(mul(mul(qtyS, o.s_rate), N(o.commission_pct))); o._comm_base_diff = round2(N(o.commission_amt) - N(o._comm_base_alt)); } }   // 2026-12-17 (قرار محمد): الإكرامية ليست من مستحق المورد — لا s_tip هنا · WP-09: + فرق التحويلة للمورد (s_div)
    // أجرة السواق (قرار محمد ٢٤ ديسمبر ٢٠٢٦: «أجرة السواق ١٥٪ من النولون» + «المالك بيكتب الأجر بنفسه»).
    //   الأساس = نولون المالك/المورد (مش سعر العميل): الأجرة بتخرج من فلوس المالك.
    //   لو المالك كتب رقم على النقلة (operations.driver_wage) هو اللي يمشي والـ١٥٪ ما بتظهرش كأنها محسوبة.
    //   رقم تكلفة مسجّل: مابيزوّدش سعر العميل ومابيقللش نصيب المالك ومابيدخلش التقسيم.
    o.driver_pct_eff = require('./pricelayer').driverPct();
    o.driver_wage_manual = N(o.driver_wage) > 0 ? round2(N(o.driver_wage)) : null;
    o.driver_wage_source = o.driver_wage_manual != null ? 'manual' : 'pct';
    o.driver_wage_eff = !hasS ? null : (o.driver_wage_manual != null ? o.driver_wage_manual : round2(mul(o.supplier_price || 0, o.driver_pct_eff)));
      // ١ يناير ٢٠٢٧: الحارس — الدالة الواحدة بترجع null لما ترمي، والقراءة المباشرة كانت بتكسر مسار الإشعار الدائن
      if (_cp) { o.cp_client_source = _cp.client_price_source; o.cp_agreed_client = _cp.agreed_client; }   // سطور «قيمة النقل المتفق عليها» في invoices.js بتقراهم
    // تصنيف العميل ونسبة الضريبة بيتثبتوا على النقلة وقت إنشائها: تغيير تصنيف العميل أو نسبة الضريبة بعدين لا يغيّر حساب النقلات القديمة
    const tc = o.c_class || classOf(cl); o.c_class = tc; const vr = blank(o.c_vat_rate) ? N(S.vat_rate) : N(o.c_vat_rate); o.c_vat_rate = hasC || !blank(o.c_vat_rate) ? vr : null;
    // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 323618708: «يبقو واحد مفيش مسارين»): الضريبة ليها مسار واحد — vatguard.vatApplies.
    //   المسار البديل اللي كان في الـcatch اتشال: كان بيعيد كتابة القاعدة ويحسب بطريقة تانية لو vatguard رمت.
    //   وشرط «مش لا» اللي كان قبل النداء اتشال كمان — vatApplies بتتعامل مع «لا» بنفسها.
    //   دلوقتي: vatguard رمت ⇒ الحساب يقف بصوت (VAT_GUARD_FAILED) + صف تدقيق. مفيش تخمين.
    o._vat = hasC && (() => {
      try { return require('./vatguard').vatApplies(o, require('./db').getSettings()); }
      catch (e) {
        try { require('./db').audit('system', 'vat_guard_failed', 'operations', o.code || null, { err: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'compute.js:460' }); }
        const x = new Error('تعذّر تحديد تفعيل الضريبة على الطلب — الحساب موقوف لحد ما المشكلة تتصلّح.');
        x.code = 'VAT_GUARD_FAILED'; x.status = 409; throw x;
      }
    })();     // الأسعار قبل الضريبة لكل العملاء: الضريبة تدخل الحساب بعد ما الحسابات تأكدها على الفاتورة فقط، وبتتحسب على إجمالي الفاتورة
    // 2026-12-14 (قرار محمد عبر main): وعاء الضريبة اختيار على النقلة — value (افتراضي = سلوك النهاردة) أو commission
    let _vbmRaw = String(o.vat_base_mode || '').trim();
    // ٢٩ ديسمبر ٢٠٢٦ (قرار محمد 300111282): قاعدة الضريبة **سؤال إجباري على كل طلب** — «إجمالي» أو «عمولة».
    //   مفيش افتراضي تلقائي: طلب من غير اختيار يفضل null مع vat_base_unset=true، وبوابات الطباعة (بوليصة/فاتورة) بترفض.
    //   الحساب نفسه بيفضل على الإجمالي زي قبل كده عشان الأرقام ماتتحركش قبل القرار.
    // ٣١ ديسمبر ٢٠٢٦ (قرار main): وعاء النقلة هو الحاكم، والـNULL بياخد الإعداد العام.
    //   'total' كانت بتسقط على 'value' بالصدفة — بقت مرادف صريح في القايمة.
    //   مفيش رقم بيتغيّر: value و'total' نفس النتيجة، والـNULL بياخد الإعداد ('total') ⇒ 'value'.
    const _VBM_VALUE = ['value', 'total', 'الإجمالي', 'اجمالي'];
    const _VBM_COMM = ['commission', 'العمولة فقط', 'عمولة'];
    const _vbm = _VBM_COMM.includes(_vbmRaw) ? 'commission' : (_VBM_VALUE.includes(_vbmRaw) ? 'value' : (_vbmRaw ? 'value' : null));   // 2026-12-14 (قرار محمد عبر main): وعاءان بس — value و commission. أي قيمة تانية (ومنها القيمة القديمة الملغاة) بتترجم لـ value.
    o.vat_base_mode = _vbm; o.vat_base_unset = !_vbm;
    o._vat_base_missing = !!(o._vat && _vbm === 'commission' && !(N(o.commission_amt) > 0));
    // قرار محمد ٢١ ديسمبر: أساس الضريبة = الريت + قسط التأمين (القسط جزء من إجمالي العميل قبل الضريبة)
    // قرار محمد ٢٨ ديسمبر: الإداري **جوّه** الوعاء الضريبي — الوعاء = سعر العميل + التأمين + الإداري
    const _adminVat = (() => { try { return N(require('./adminfee').feeOf(o)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:480' }); return 0; } })();
    // قرار محمد ٢٨ ديسمبر: الوعاء الضريبي = سعر العميل + الإداري (بدون أي قسط تأمين)
    // EXPENSES-ON-INVOICE (قرار محمد ٢٨ ديسمبر 285218500): مصاريف الطلب اللي على العميل جوّه الوعاء الضريبي — زي سطورها على الفاتورة
    const _cexp = (() => { try { const r = require('./db').db.prepare("SELECT COALESCE(SUM(amount),0) s FROM request_expenses WHERE offer_code=? AND lower(trim(bearer))='customer'").get(o.offer || ''); return round2(+((r && r.s) || 0)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:483' }); return 0; } })();
    // M-436 · وعاء الضريبة = T (قرار main ١ يناير ٢٠٢٧): الإداري بقى **جوّه** سعر العميل، فإضافته للوعاء
    //   كانت بتضريبة مبلغ مش داخل في الفاتورة (٦١٬٥٠٠ + ١٬٨٠٠ = ٦٣٬٣٠٠ ⇒ ضريبة ٨٬٨٦٢ بدل ٨٬٦١٠).
    //   الوعاء = سعر العميل + مصاريف الطلب اللي على العميل (دي سطور بتتضاف على T فعلًا).
    //   كان: N(o.client_price) + _adminVat + _cexp.
    const _vbAmt = _vbm === 'commission' ? N(o.commission_amt) : round2(N(o.client_price) + _cexp);
    o.vat_base_amt = o._vat ? round2(_vbAmt) : null;
    o.c_vat_amt = o._vat ? (o._vat_base_missing ? null : mul(_vbAmt, vr)) : (hasC ? 0 : null); o.k_vat_amt = kx && o._vat ? mul(o.commission_amt, vr) : 0;
    if (periodic) {   // كل فاتورة بسعرها (المثبّت وقت الاعتماد، وقبله سعر النقلة الحالي). إجماليات النقلة = مجموع الفواتير المعتمدة + الإضافات
      const pct = kx ? 0 : N(o.commission_pct); let cN = 0, cC = 0, cV = 0, sT = 0, q = 0; const u = calcUnit(o);
      for (const b of o._rent_all) { const cr = blank(b.c_rate) ? o.c_rate : b.c_rate, sr = blank(b.s_rate) ? o.s_rate : b.s_rate; b.unit = u; b.c_rate = blank(cr) ? null : N(cr); b.s_rate = blank(sr) ? null : N(sr);
        b._c_net = b.c_rate == null ? null : mul(b.qty, b.c_rate); b._c_comm = b._c_net != null && pct !== 0 ? mul(b._c_net, pct) : 0; b.c_total = b._c_net == null ? null : round2(b._c_net + b._c_comm); b.c_vat = b.c_total == null ? null : b.vat === 'نعم' ? mul(_vbm === 'commission' ? N(b._c_comm) : b.c_total, vr) : 0;   // كل فاتورة إيجار ضريبتها بتتأكد لوحدها
        b.c_inv = b.c_total == null ? null : round2(b.c_total + b.c_vat);
        b.s_total = b.s_rate == null ? null : mul(b.qty, b.s_rate);
        if (b._on) { cN = round2(cN + N(b._c_net)); cC = round2(cC + b._c_comm); cV = round2(cV + N(b.c_vat)); sT = round2(sT + N(b.s_total)); q = round3(q + N(b.qty)); } }
      const xC = round2(N(o.c_overnight) + N(o.c_det) + N(o.c_road) + N(o.c_div) + (pct !== 0 || kx ? 0 : N(o.commission))), xS = round2(N(o.s_overnight) + N(o.s_det) + N(o.s_road) + N(o.s_div));   // WP-09: فرق التحويلة داخل الإضافات في الإيجار الدوري · الإكرامية ليست من مستحق المورد
      if (o._vat && _vbm === 'commission' && !(cC > 0)) o._vat_base_missing = true;   // عمولة صفر = لا وعاء → النقلة تُحظر بسبب مسمّى
      o.commission_amt = !hasC ? null : pct !== 0 ? cC : N(o.commission); o.client_price = hasC ? round2(cN + cC + xC) : null; o.supplier_price = hasS ? round2(sT + xS) : null; o.c_vat_amt = hasC ? (o._vat_base_missing ? null : round2(cV + (o._vat && _vbm !== 'commission' ? mul(xC, vr) : 0))) : null;
      o.qty = q; o._qc = q; o._qs = q; o.rent_billed = q; o._xc = hasC ? xC : 0; o._xcv = o._vat && _vbm !== 'commission' ? mul(xC, vr) : 0; o._xs = hasS ? xS : 0; o.calc_terms = calcTerms(o, true);
      const nx = rentNext(o, o._rent_all, today); o._rent_next = nx; o._rent_wait = o._rent_all.filter(b => b._wait).length; o.rent_until = o._rent_all.filter(b => !b._void && !b._no).reduce((m, b) => b.to_date && b.to_date > (m || '') ? b.to_date : m, null);
    }
    o._cded = round2(N(o.c_custody) + N(o.c_office) + N(o.c_short)); o._sded = round2(N(o.s_custody) + N(o.s_office) + N(o.s_short));
    o.weight_diff = !blank(o.load_weight) && !blank(o.unload_weight) && isFinite(N(o.load_weight)) && isFinite(N(o.unload_weight)) ? round2(N(o.load_weight) - N(o.unload_weight)) : null;
    // OPS-WEIGHT-DIFF-SIGN: موجب = نقص في التفريغ (عجز) · سالب = زيادة وزن عند التفريغ.
    // وفرق أكبر من نص وزن التحميل (وبحد أدنى ٥ طن) = أرقام مش منطقية (١٥ تحميل / ٤٥ تفريغ) — بتوقف الفواتير لحد المراجعة.
    // WEIGHT-IMPLAUSIBLE-THRESHOLD (قرار محمد ١ يناير ٢٠٢٧): العمود بالكيلو، فالعتبة الدنيا ٥٠٠٠ كجم (٥ طن)
    //   بدل ٥ (اللي كانت ٥ كجم بالغلط) — العتبة كانت بتخفّف كشف الأرقام غير المنطقية ١٠٠٠ مرة.
    o.weight_implausible = (o.weight_diff != null && Math.abs(o.weight_diff) > Math.max(5000, 0.5 * Math.abs(N(o.load_weight) || 0)));   // قيمة ليست رقمًا (تاريخ/نص) = غير متسجل، لا عجز
    // مطابقة كمية التحميل مع التفريغ (قرار محمد ٩ ديسمبر ٢٠٢٦): الحالة دي بتمنع قفل النقلة وإصدار الفاتورة لحد ما التأكيد والموافقة يتحسموا
    // الوزنين متسجلين والفرق خارج السماح ومحدش طلب تأكيد: برضه معلّقة (وإلا القفل والفاتورة بيعدّوا)
    const wTol = N(o.weigh_tol) > 0 ? N(o.weigh_tol) : N(of_ && of_.weigh_tol) > 0 ? N(of_.weigh_tol) : 0.003;
    const wOff = (a, b) => !blank(a) && !blank(b) && Math.abs(N(a) - N(b)) > N(a) * wTol + 1e-9;
    const weighOut = (o.weigh_basis !== 'وحدات' && wOff(o.load_weight, o.unload_weight)) || (o.weigh_basis !== 'وزن' && wOff(o.load_units, o.unload_units));
    o.weigh_state = o.weigh_state || ''; o._weigh_wait = (!!o.weigh_verify_open || (o.weigh_on != null ? !!o.weigh_on : S.weigh_gate === true)) && !(o.weigh_skip && String(o.weigh_skip) !== '0') && (!!o.weigh_verify_open || ['بانتظار تأكيد العميل', 'مرفوضة من العميل', 'بانتظار موافقة التشغيل', 'مرفوضة من التشغيل'].indexOf(o.weigh_state) >= 0 || (o.weigh_state === '' && weighOut));   // البوابة خلف إعداد weigh_gate — مقفولة افتراضياً، لكن طلب التحقق من العميل (weigh_verify_open) بيفتحها للنقلة دي لوحدها (W1 — 2026-12-09)
    o.ins_margin = (!blank(o.ins_price) || !blank(o.ins_cost)) ? round2(N(o.ins_price) - N(o.ins_cost)) : null;   // تأمين البضاعة: بنشتريه من شركة التأمين وبنبيعه للعميل، والفرق ربح الخدمة
    // MULTI-CURRENCY-PER-DOC (قرار محمد ٢٩ ديسمبر ٢٠٢٦): عملتان مختلفتان بتتحوّل بسعر الصرف المسجَّل
    // **بتاريخ العملية** (مصدره البنك المركزي، walletrules.js). مفيش سعر ⇒ margin = null مش صفر، والسبب في fx_state.
    // الرقم بالجنيه دايمًا (report_currency) — والتحويل للتقارير إجباري.
    o.margin = null; o.margin_egp = null; o.fx_state = null; o.fx_rate_date = null;
    if (hasC && hasS) {
      if (cc === sc) {
        o.margin = round2(o.client_price - o.supplier_price - N(o.other_costs));
        o.margin_egp = cc === BASE ? o.margin : null;
        o.fx_state = cc === BASE ? 'جنيه' : 'عملة واحدة';
      } else {
        const _fd = String(o.date || o.pickup_date || o.start_date || o.delivery_date || o.created_at || '').slice(0, 10);
        const _R = require('./walletrules');
        const _cE = _R.toEGP(o.client_price, cc, _fd, o.is_test === 1 || o.is_test === '1'), _sE = _R.toEGP(o.supplier_price, sc, _fd, o.is_test === 1 || o.is_test === '1');
        if (_cE != null && _sE != null) {
          o.margin_egp = round2(_cE - _sE - N(o.other_costs));
          o.margin = o.margin_egp;               // الربح بالجنيه — التقارير بالجنيه إجباريًا
          o.fx_rate_date = _fd || null;
          o.fx_state = 'محوّل للجنيه';
        } else {
          o.margin = null; o.margin_egp = null;
          o.fx_state = 'مفيش سعر صرف';
        }
      }
    }
    o.margin_pct = o.margin === null || o.supplier_price === 0 ? null : o.margin / o.supplier_price;
    o.tip_amt = N(o.s_tip); o.tip_same_cur = cc === sc;   // 2026-12-17: الإكرامية بتتحصّل من العميل وبتتدفع للسواق — مش تكلفة ومش ربح
    o.approval = AS.normalizeOp(o); o._due = AS.dueOfOp(o);   // 1491 (٢٥ ديسمبر): العملية بلا approval = «بانتظار الموافقة» ⇒ _due=false ⇒ صفر مستحقات على العميل/المورد/ضريبة      // ٢٢ ديسمبر ٢٠٢٦ (أمر محمد عبر main): الحقل الفاضي = «معتمد» زي 6b4d42c0 — السجلات الأقدم من نظام الموافقات مستحقاتها بتتحسب. النقلة الجديدة بتاخد «بانتظار الموافقة» من approve.js (stampNew) وقت الإنشاء، وأي صف مكتوب عليه «بانتظار» = صفر مستحقات على العميل · صفر مستحق للمورد · صفر ضريبة (218064477)      // لا مستحقات على عملية معلّقة أو ملغاة
    o._fin = FIN_OP.has(o.status);
    // ---- استحقاق المورد: لا يصبح مستحقاً للصرف إلا بعد التسليم + إثبات التسليم + اعتماد التسوية من الحسابات ----
    o._pod = pods.get(o.code) || 0; { const _sc = String(o.trip_scope || '').trim(); o.scope = _sc || ''; if (_sc === 'دولي' || _sc === 'رفح') { o.scope_warn = !String(o.to_place_id || '').trim() ? 'النطاق «' + _sc + '» مكتوب يدويًا وغير مبني على مكان وجهة — اربط النقلة بمكان الوجهة حتى يُحسب النطاق.' : null; } else o.scope_warn = null; } { const _ds = drvSess.get(o.code); if (_ds) { const _mv = Number(_ds.moving_sec) || 0, _gp = Number(_ds.unknown_gap_minutes) || 0; o.drv_moving_h = +( _mv / 3600).toFixed(2); o.drv_gap_h = +(_gp / 60).toFixed(2); o.drv_eff_h = +((_mv + _gp * 60) / 3600).toFixed(2); o.drv_session_status = _ds.status; o.drv_session_started = _ds.started_at; o.drv_over12 = _mv >= 12 * 3600; } } o._load_photos = loadPhotos.get(o.code) || 0; o._bol = validBols.has(o.code) ? 1 : 0; o.bol_state = o._bol ? 'صادرة وسارية' : 'غير صادرة'; o.waybill_status = o._bol ? 'صادرة وسارية' : 'غير صادرة'; o._owner_ok = ([o._o1, o._o2].filter(Boolean).length && [o._o1, o._o2].some((c) => payOwners.has(c))) ? 1 : 0; o.owner_pay_state = o._owner_ok ? 'حساب معتمد' : 'ناقص حساب معتمد'; { const _scOk = (String(o.settle_client_ok || '') === 'موافق' && o.settle_client_at && o.settle_client_by);   // D24: موافقة الصرف مستقلة عن موافقة السيارة
      // EX-117 (2026-12-12): موافقة الصرف يجب أن تكون موافقة تسوية مسجلة — لا مفتاح إلغاء،
      // وموافقة «حجز المركبة» (client_ok) ليست بديلًا عنها.
      o._client_ok = _scOk ? 1 : 0; }
    { const _mt = movedAt.get(o.code) || null;
      const _moved = !!_mt || ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'].includes(String(o.status || ''));
      o.moved_at = _mt;
      o.cancel_fee_basis = !_moved ? 'قبل تحرك الشاحنة — لا رسوم إلغاء'
        : ('بعد تحرك الشاحنة' + (_mt ? ' (' + String(_mt).slice(0, 16).replace('T', ' ') + ')' : ' (الحالة: ' + String(o.status || '') + ')'));
      const _cf = +o.cancel_fee || 0;
      o.cancel_fee_state = !_moved ? 'غير مستحقة' : (_cf > 0 ? 'مستحقة' : 'مستحقة — لم تُحدَّد القيمة بعد'); }
    { const _km = +o.distance_km || 0, _hh = +o.trip_hours || 0; const _tt = ttOf.get(o.code) || '';
      const _hasTf = !!(S.truck_type_factor && Number.isFinite(+S.truck_type_factor[_tt]));
      const _tf = _hasTf ? +S.truck_type_factor[_tt] : 1;
      o.calc_price_state = !_tt ? 'نوع غير محدد — السعر غير مؤكد' : (_hasTf ? '' : 'نوع غير مسعر — السعر غير مؤكد');
      const _k = (S.pricing_factor != null && Number.isFinite(+S.pricing_factor)) ? +S.pricing_factor : 1;
      o.calc_price = Math.round(_km * _hh * _tf * _k * 100) / 100;
      o.calc_price_formula = _km + ' كم × ' + _hh + ' ساعة × ' + _tf + ' (' + (_tt || 'نوع غير محدد') + ') × ' + _k; } o.client_ok_state = o._client_ok ? 'موافق' : 'ناقص موافقة العميل'; o.pod = o._pod ? `مرفوع (${o._pod})` : (o._fin ? 'ناقص' : '');
    o.vat_status = !hasC || !o._due ? '' : periodic ? (o._bills.length && o._bills.every(b => b.vat === 'نعم') ? M.VAT_YES : o._bills.some(b => blank(b.vat)) || !o._bills.length ? M.VAT_OPEN : o._bills.some(b => b.vat === 'نعم') ? M.VAT_YES : M.VAT_NO) : o.c_vat === 'نعم' ? M.VAT_YES : o.c_vat === 'لا' ? M.VAT_NO : M.VAT_OPEN;
    o._settled = o._due && o.settled === 'نعم'; o._spay = o._settled || (periodic && o._due);   // _spay: مستحق المورد داخل رصيده (تسوية معتمدة، أو إيجار دوري بفواتيره المعتمدة)
    if (periodic) { o._rent_due = o._due && o.status !== 'مقفلة مالياً' && !o._rent_wait && !!o._rent_next && o._rent_next.due; o.rent_status = !o._due ? '' : o._rent_wait ? M.RENT_WAIT : o._rent_due ? M.RENT_DUE : o._bills.length ? M.RENT_OK : M.RENT_NONE; }
    o.settle_status = !o._due ? ST.none : periodic ? ST.rent : o._settled ? ST.ok : !o._fin ? ST.wait : !hasS ? ST.price : !o._pod ? ST.pod : !o._bol ? ST.bol : o._qty_need ? ST.qty : !o._client_ok ? ST.client : !o._owner_ok ? ST.owner : ST.ready;
    // 2026-12-14 (قرار محمد عبر main): اقتراح تسعير للقراءة فقط — محرك × معامل المعايرة + زيادة سيناء. ما بيكتبش على c_rate ولا بيطبع على بوليصة.
    o.price_suggest = (() => { try {
      const km = N(o.distance_km) > 0 ? N(o.distance_km) : 0;
      if (!(km > 0)) return null;                       // لا مسافة = لا اقتراح (لا صفر)
      const PR = require('./pricing'); const pc = PR.get();
      const cal = pc.calib && +pc.calib.factor > 0 ? +pc.calib.factor : 1;
      const sur = (pc.sinai_surcharge && +pc.sinai_surcharge.amount > 0 && /بئر العبد|العريش|رفح|الشيخ زويد|سيناء/.test(String(o.to_place || ''))) ? +pc.sinai_surcharge.amount : 0;
      const tons = N(o.tons) > 0 ? N(o.tons) : (+pc.base_tons || 30);
      const q = PR.quote(pc, { km, tons });
      const step = +pc.round_to || 500;   // بند 543: التقريب الافتراضي لأقرب ٥٠٠
      const price = Math.round((q.price * cal + sur) / step) * step;
      const hist = priceHist.get(_histKey(o.from_place, o.to_place)) || 0;
      return { km: km, tons: tons, engine: q.price, factor: cal, surcharge: sur, price: price, history: hist, provisional: !!(pc.sinai_surcharge && pc.sinai_surcharge.provisional && sur) };
    } catch (e) { console.error('compute price suggestion ' + String(o && o.code) + ': ' + (e && e.message)); return null; } })();
    const lg = ledByOp.get(o.code) || []; const paid = (types, f) => round2(sum(lg.filter(x => types.includes(x.type) && f(x)), x => x.total));
    o.cinv = o._due && hasC ? round2(o.client_price + o.c_vat_amt - o._cded + (require('./pricelayer').premiumOf(o)) + _cexp)   /* M-436: الإداري جوّه سعر العميل — مابيتضافش على المستحق */ : 0;   // + مصاريف الطلب اللي على العميل (285218500) — الفاتورة هي المرجع   // + الإداري من نفس مصدر الفاتورة (قرار محمد ٢٥ ديسمبر)   // + الإداري (قرار محمد ٢٥ ديسمبر · منقول من فرع التسعير): المستحق = الفاتورة   // قرار محمد ٢١ ديسمبر (نهائي): العميل بيدفع الريت + قسط التأمين مدفونًا (سطر واحد) + الضريبة لو معلّمة   // تأمين البضاعة بيدخل الفاتورة بعد اعتماد المحاسب القانوني (مرة واحدة) 
    // 2026-12-21: نسبة النقلة الخاصة (op_split) بتدخل حساب النصيب — مش العرض بس.
    try { const _rv = _rvEarly || require('./tripsplit').resolve(o.code); o.rates_source = _rv.source; o.rates_pct = _rv.pct_text;
      if (hasC) { const _ovp = _rv.source === 'trip' ? { admin_pct: _rv.pct.admin_fee_pct, comm_pct: _rv.pct.diesel_margin_pct, agent_pct: _rv.pct.agent_commission_pct } : null;
        // COMMISSION-SETTINGS (٢٨ ديسمبر ٢٠٢٦): أساس العمولة (إعداد المالك أو تجاوز النقلة) بيدخل حساب النصيب.
        // سعر المورد بيتدخل كتكلفة بس لما الأساس يكون «سعر المورد» — غير كده مفيش تغيير في أي رقم.
        const _basis = _rv.basis || 'client';
        // SPLIT-SINGLE-SOURCE (٢٨ ديسمبر ٢٠٢٦): التوزيع بيتحسب في مكان واحد — tripsplit.splitOf —
        // نفس الدالة اللي /api/trip-split بينده عليها، فمفيش رقمين لنفس النقلة حسب المسار.
        const _sp = require('./tripsplit').splitOf(o, _rv);
        // CURRENCY_MISMATCH (قرار محمد ١ يناير ٢٠٢٧): الرفض بيتسجل على النقلة عشان الشاشة تعرض
        //   السبب بدل ما أرقام التوزيع تطلع فاضية من غير تفسير. مفيش أرقام بتتحسب في الحالة دي.
        if (_sp && _sp.ok === false && _sp.code) o.split_blocked = { code: _sp.code, message: _sp.message || null };
        if (_sp && _sp.ok) { o.truck_take = _sp.cost_budget; o.dizel_take = _sp.dizel_take; o.agent_take = _sp.agent;
          // ٣١ ديسمبر ٢٠٢٦ (قرار محمد: التأمين pass-through): المحجوز بيوصل للدفتر من هنا — مصدر واحد (tripsplit.splitOf)
          o.insurance_reserved = round2(_sp.insurance_reserved || 0); o.owner_net = round2(_sp.owner_net != null ? _sp.owner_net : _sp.cost_budget);
          o.split_admin = round2(_sp.admin); o.split_client_account = round2(_sp.invoice); o.split_base = round2(_sp.base);
          // 2026-12-25 (قرار محمد 250146681): عمولة الوكيل بقت من نصيب ديزل، فخرجت من أساس فاتورة المورد.
          // قبل كده كانت نصيب العربية + الوكيل. الفرق ضريبة مدخلات ~٤٤ جنيه على النقلة ١٣٬٧٧٥.
          o.s_inv_base = round2(_sp.cost_budget);
          o.s_vat_amt = String(o.s_vat || '') === 'نعم' ? round2(o.s_inv_base * (N(o.c_vat_rate) > 0 ? N(o.c_vat_rate) : N(S.vat_rate))) : 0; } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:595' }); }
    // FIX(camt-live): o.camt كان داخل تعليق فلم يكن يُحسب
    o._clinked = paid(M.PAY_C, x => x.party === o.client && x.cur === cc); o.camt = o._clinked;
    o.kinv = o._due && kx ? round2(o.commission_amt + o.k_vat_amt) : (kx ? 0 : null); o._klinked = kx ? paid(M.PAY_C, x => x.party === o.client && x.cur === kc) : 0; o.kamt = kx ? o._klinked : null;
    o.sinv = o._due && hasS ? round2(o.supplier_price - o._sded) : 0;
    // أمر-٢٨٠/أ: مستحق الناقل بيحجز لو فيه شكوى مفتوحة على النقلة — sinv مابيتغيرش
    try { const _h = require('./claimhold').holdFor(o.code); if (_h) { o.held = true; o.hold_reason = _h; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:601' }); } o._slinked = paid(M.PAY_S, x => x.party === o.supplier && x.cur === sc); o.samt = o._slinked;
    o.s_payable = o._spay ? o.sinv : 0;                                                          // المستحق للصرف فعلاً (بعد اعتماد التسوية)
    o._others = paid(M.PAY_S, x => x.party !== o.supplier);                                    // دفعات لملاك أو بروكر على نفس النقلة
    const busy = ACTIVE.has(o.status) && (activeByTruck.get(o.truck) || 0) > 1;
    const live = ACTIVE.has(o.status);   // تنبيهات التراخيص وتبعية السائق تخص العمليات الجارية فقط، لا العمليات المنتهية
    o.flag = o.approval === 'بانتظار الموافقة' ? '⏳ بانتظار موافقة الإدارة' : o.approval === 'مرفوض' ? 'مرفوضة من الإدارة' : o.status === 'جاري التنفيذ' && o.client_ok === 'بانتظار موافقة العميل' ? '⏳ بانتظار موافقة العميل على السيارة' : o.status === 'جاري التنفيذ' && o.client_ok === 'مرفوض' ? '⚠ العميل رفض السيارة' : o.weight_implausible ? '⚠ أرقام وزن غير منطقية (فرق أكبر من نص وزن التحميل) — راجع التحميل والتفريغ' : (!of_ && !hasC) || (of_ && of_.status !== 'تم الاتفاق' && !hasC) ? '⚠ العرض ليس في حالة تم الاتفاق' :   // OPS-OFFER-STATUS-CONFLICT: لو النقلة عليها سعر عميل متفق (c_rate) فالعرض اتحوّل فعلًا — حالة العرض بعد كده تسمية مسار مبيعات، مش حقيقة النقلة
       !t ? 'كود الشاحنة غير موجود' : live && t.license_status === 'منتهي' ? '⚠ ترخيص الشاحنة منتهي' : busy ? '⚠ الشاحنة في عملية أخرى جارية'
      : !d ? 'كود السائق غير موجود' : live && d.license_status === 'منتهية' ? '⚠ رخصة السائق منتهية'
      : o.margin != null && o.margin < 0 ? '⚠ خسارة على النقلة (التكلفة أكبر من سعر العميل)' : hasS && !hasC ? '⚠ تكلفة المالك مسجلة بدون سعر عميل' : o.weight_diff != null && o.weight_diff > 0 && !N(o.c_short) && !N(o.s_short) ? '⚠ عجز وزن بين التحميل والتفريغ' : !o.ops_emp ? '⚠ الشاحنة بلا موظف أوبريشن' : o._fin && blank(o.on_time) ? 'حدد: تمت في الميعاد؟' : o._fin && blank(o.c_rate) ? '⚠ منتهية ولم يُسجَّل نولون العميل' : o._qty_wait ? '⏳ الكمية الفعلية بانتظار الاعتماد' : o._fin && o._qty_need ? '⚠ الكمية الفعلية بعد التحميل لم تُعتمد' : o._rent_wait ? '⏳ فاتورة إيجار بانتظار اعتماد الحسابات' : o._rent_due ? '⏳ فاتورة إيجار مستحقة عن فترة انتهت' : o._fin && o._due && !o._spay && !o._pod ? '⚠ ناقص إثبات التسليم' : 'سليم';
  }
  // ---- REQ-1161: عدادات المراحل لموظف الأوبريشن (عدد النقلات الجارية الآن، مقسّمة حسب الحالة) ----
  { const byEmp = new Map();
    for (const o of R.operations) { if (!o.ops_emp || !ACTIVE.has(o.status)) continue; const m = byEmp.get(o.ops_emp) || byEmp.set(o.ops_emp, new Map()).get(o.ops_emp); m.set(o.status, (m.get(o.status) || 0) + 1); }
    for (const e of R.employees) { if (e.role !== 'أوبريشن') { e.ops_stage_counts = ''; continue; } const m = byEmp.get(e.code); e.ops_stage_counts = m ? [...m].map(([st, n]) => st + ' ' + n).join(' · ') : 'لا نقلات جارية'; }
  }
  // ---- السائق مستقل عن المورد: آخر شاحنة ومورد عمل معهما (للعلم)، وسائقو كل مورد = الذين سجّلهم من تطبيقه + الذين عملوا على شاحناته ----
  const supDrivers = new Map(); const addSD = (s, d) => { if (s && d) (supDrivers.get(s) || supDrivers.set(s, new Set()).get(s)).add(d); };
  { const lastOf = new Map(), nOf = new Map(); for (const o of R.operations) { if (o.status === 'ملغاة' || !o.driver) continue; nOf.set(o.driver, (nOf.get(o.driver) || 0) + 1); addSD(o.supplier, o.driver); const cur = lastOf.get(o.driver); if (!cur || (o.start_date || '') > (cur.start_date || '') || ((o.start_date || '') === (cur.start_date || '') && o.id > cur.id)) lastOf.set(o.driver, o); }
    for (const d of R.drivers) { const o = lastOf.get(d.code); d.last_plate = o ? o.plate || '' : ''; d.last_supplier_name = o ? o.supplier_name || '' : ''; d._last_truck = o ? o.truck : ''; d.trips = nOf.get(d.code) || 0; addSD(d.supplier, d.code); } }
  // ---- سجلات العُهد والعجز والنزاعات: بيانات النقلة المرتبطة ----
  const opInfo = (x) => { const o = ops.get(x.operation); x.route = o ? [o.from_place, o.to_place].filter(Boolean).join(' ← ') : ''; x.client_name = o ? o.client_name : ''; x.supplier_name = o ? o.supplier_name : ''; x.plate = o ? o.plate : ''; x.driver_name = o ? o.driver_name : ''; x.c_cur = o ? o.c_cur : BASE; x.s_cur = o ? o.s_cur : BASE; };
  for (const x of R.custody) { opInfo(x); x.cur = x.side === 'المورد فقط' ? x.s_cur : x.c_cur; }   // العهدة بعملة حساب الطرف الذي تُخصم منه
  for (const x of R.tax_payments || []) { x._void = x.void === 'نعم'; x._wait = !x._void && x.review === 'بانتظار الاعتماد'; x._no = !x._void && x.review === 'مرفوض'; x.state = x._void ? 'ملغى' : x._wait ? 'بانتظار الاعتماد' : x._no ? 'مرفوض' : 'ساري'; }
  for (const x of R.rent_bills || []) { opInfo(x); const o = ops.get(x.operation); const cl = o ? par.get(o.client) : null; if (!o || !o._periodic) { x.unit = o ? calcUnit(o) : ''; x.c_total = x.c_vat = x.c_inv = x.s_total = null; } x.c_due = x._on && cl && x.c_inv != null ? addDays(x.date, N(cl.credit_days)) : null; }
  for (const x of R.shortages) opInfo(x);
  for (const x of R.incidents) { opInfo(x); const p = par.get(x.party), e = emp.get(x.owner); x.party_name = p ? p.name : ''; x.party_name_en = p ? (p.name_en || '') : ''; x.owner_name = e ? e.name : ''; x._open = !['تم الحل', 'مغلق بدون حل'].includes(x.status); x.age = x._open && x.date ? Math.max(0, dayDiff(today, x.date)) : null; }
  // ---- offers ----
  const rounds = new Map(D.db.prepare('SELECT offer, COUNT(*) c FROM offer_prices GROUP BY offer').all().map(r => [r.offer, r.c]));
  const leadOf = by(R.leads);
  for (const f of R.offers) { f.pay_schedule = PS.schedule(f); f.price_rounds = rounds.get(f.code) || 0; f.currency = curOf(f.currency); f.s_currency = curOf(f.s_currency); f.comm_currency = curOf(f.comm_currency || f.currency); f._fx = f.currency !== BASE || f.s_currency !== BASE || f.comm_currency !== BASE;
    const cl = par.get(f.client); const ld = !f.client && f.lead ? leadOf.get(f.lead) : null; const se = emp.get(String(f.sales_emp || (cl ? cl.sales_emp : (ld ? ld.sales_emp : '')) || '')) || null; /* ORDER-FLOW-2026-12-29: مسؤول المبيعات المسند على الطلب نفسه قبل موظف العميل */ const oc = (opsByOffer.get(f.code) || []).length; const ocLive = (opsByOffer.get(f.code) || []).filter(o => o.status !== 'ملغاة').length;   // بدون الملغاة   // عرض لفرصة (عميل محتمل) لم يتحول بعد إلى عميل
    // UJ-ORDER-20 (٢٠ ديسمبر ٢٠٢٦): مصدر الطلب — عميل / وكيل / مالك — ظاهر على الطلب وعلى نقلته
    f.requester_role = String(f.requester_role || '') || (f.client ? 'client' : '');
    f.requester_label = f.requester_role === 'agent' ? 'وكيل' : f.requester_role === 'owner' ? 'مالك' : f.requester_role === 'client' ? 'عميل' : '';
    f.client_name = cl ? cl.name : ld ? ld.name : (f.client ? 'كود غير موجود' : ''); f.client_type = cl ? cl.type : ld ? 'عميل محتمل' : ''; f.client_appr = cl ? (cl.approval || 'معتمد') : ''; f.sales_name = se ? se.name : '';
    f.total = blank(f.trucks_needed) || blank(f.price) ? null : round2(N(f.trucks_needed) * N(f.price)); f.ops_count = oc;
    f.det_terms = detTerms(f); f.det_terms_s = detTerms(f, 's'); f.calc_terms = calcTerms(f);
    f.approval = AP.of(f);
    // فاتورة أمر الشغل: أول ما العرض يتحول لأمر شغل (تم الاتفاق ومعتمد) بتنزل في كشف العميل بإجمالي (الشاحنات × سعر الشاحنة). كل نقلة بتتفتح بتاخد مكان شاحنة بفاتورتها الفعلية،
    //   فالمتبقي هنا = الشاحنات التي لم تُنفَّذ بعد (لا شيء يُحسب مرتين). النقلة الملغاة تخرج من الفاتورة. الإيجار بفاتورة كل شهر له فواتيره، فلا يدخل هنا. السعر قبل الضريبة
    { const need = N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1; const _fops = (opsByOffer.get(f.code) || []); const taken = _fops.filter(o => o._due).length;   // 2026-12-14 (أمر المالك): النقلة الملغاة لا تأكل مكانًا — العربية تلغي وتفتح مكانها
      f._wo = f.status === 'تم الاتفاق' && f.approval === 'معتمد' && !!cl && String(cl.type || '').startsWith('عميل');   // 2026-12-20: طرف نوعه NULL كان بيوقّع computeAll كله (نفس عطل 18-19 ديسمبر) f.wo_left = f._wo ? Math.max(0, need - taken) : 0;
      f.wo_quote = f._wo && !isPeriodic(f) && N(f.price) > 0 ? mul(f.wo_left, f.price) : 0;   // PH-10-F01: قبل تعيين السيارة والسائق يستلم العميل عرض سعر فقط (لا فاتورة)، والفاتورة تُصدر مع كل نقلة بعد التعيين
      f.wo_inv = 0; }
    { const last =String(f.updated_at || f.created_at || f.date || '').slice(0, 10); f.idle_days = /^\d{4}-\d{2}-\d{2}$/.test(last) ? Math.max(0, dayDiff(today, last)) : null; }   // أيام من آخر حركة على العرض (للمتابعة)
    f.flag = f.approval === 'بانتظار الموافقة' ? (String(f.approval_note || '').startsWith('SELF|') ? '⏳ محتاج معتمد تاني — كلّم المالك' : '⏳ بانتظار موافقة الإدارة') : f.approval === 'مرفوض' && f.status !== 'مرفوض' ? 'مرفوض من الإدارة' : !cl && ld ? (f.status === 'تم الاتفاق' ? '⏳ حوّل العميل المحتمل لعميل قبل التشغيل' : 'سليم') : !cl ? 'كود العميل غير موجود' : !String(cl.type || '').startsWith('عميل') ? 'الكود المُدخل ليس عميلاً' : f.status === 'تم الاتفاق' && cl.approval && cl.approval !== 'معتمد' ? (cl.approval === 'مرفوض' ? '⚠ العميل مرفوض من الإدارة ولا يبدأ تشغيل' : '⏳ كمّل بيانات العميل واعتمده قبل التشغيل') : f.status === 'تم الاتفاق' && oc === 0 ? '⚠ تم الاتفاق ولم يُنشأ كود تنفيذ'
      : (f.status === 'مرفوض' || f.status === 'ملغي') && blank(f.reason) ? 'اكتب سبب الرفض / الإلغاء' : oc > 0 && f.status !== 'تم الاتفاق' ? '⚠ توجد عمليات والحالة ليست تم الاتفاق'
      : ocLive > N(f.trucks_needed) && !blank(f.trucks_needed) ? '⚠ عدد العمليات أكبر من الشاحنات المطلوبة' : 'سليم';
  }
  // ---- parties ----
  // فهرس نقلات كل طرف (بنفس ترتيب النقلات الأصلي): المستحقة للعميل، المستحقة للمورد، والمسلّمة لأي طرف له علاقة بالنقلة
  const dueByClient = new Map(), dueBySupplier = new Map(), finByParty = new Map(); const pushTo = (m, k, o) => { if (k) (m.get(k) || m.set(k, []).get(k)).push(o); };
  for (const o of R.operations) { if (o._due) { pushTo(dueByClient, o.client, o); pushTo(dueBySupplier, o.supplier, o); } if (o._fin) for (const k of new Set([o.client, o.supplier, o._o1, o._o2, o.broker])) pushTo(finByParty, k, o); }
  const woByClient = new Map(); for (const f of R.offers) if (f.wo_inv) pushTo(woByClient, f.client, f);   // فواتير أوامر العمل (الشاحنات التي لم تُنفَّذ بعد)
  for (const p of R.parties) {
    const lg = ledByParty.get(p.code) || []; const se = emp.get(p.sales_emp); const isCl = String(p.type || _noteNoType(p)).startsWith('عميل');
    p.sales_name = se ? se.name : ''; p.approval = AP.of(p);   // APPROVAL-DEFAULT-1227: القديم اتثبت في البيانات بالترحيل، والجديد بانتظار الموافقة
    if (isCl && !p.tax_class) p.tax_class = p.type === 'عميل باطن' ? 'مقاول' : 'شركة';
    // المستحق = القيم النهائية لنقلات الطرف + أي مستحقات يدوية غير مرتبطة بنقلة. المدفوع = الدفعات.
    const mineT = ((isCl ? dueByClient : dueBySupplier).get(p.code) || []).slice().sort((a, b) => (a.start_date || '').localeCompare(b.start_date || '') || a.id - b.id);
    const trips = isCl ? mineT : mineT.filter(o => o._spay); p._trips = trips; const amt = (o) => isCl ? o.cinv : o.sinv;
    // قرار main ٢٢ ديسمبر ٢٠٢٦: كشف المزود بيتفلتر بالحالة المحاسبية مش بالموافقة الإدارية.
    // النقلة اللي لسه بانتظار الموافقة (_due=false) كانت بتختفي من الكشف تماما (مش _trips ومش _pending)،
    // فكشف المزود كان بيطلع فاضي. بقت تظهر «تحت التسوية» بقيمتها الحقيقية (supplier_price) ومش داخلة الرصيد.
    const pendT = isCl ? [] : (R.operations || []).filter((o) => String(o.supplier || '') === p.code && !o._due && String(o.status || '') !== 'ملغاة' && !blank(o.s_rate));
    p._pending = isCl ? [] : mineT.filter(o => !o._spay && !blank(o.s_rate)).concat(pendT);   // نقلات المورد التي لم تُعتمد بعد للصرف
    // الإيجار الدوري: كل فاتورة لها تاريخ استحقاقها، والإضافات والخصومات على النقلة نفسها بتاريخ بدء التشغيل
    const bAmt = (b) => N(isCl ? b.c_inv : b.s_total); const units = (o) => !o._periodic ? [[isCl ? o.start_date : (o.settled_at || o.start_date), amt(o)]] : [...o._bills.map(b => [b.date, bAmt(b)]), [o.start_date, round2(amt(o) - sum(o._bills, bAmt))]];
    // كل عملة رصيدها وحدها: المستحق = نقلات الطرف بهذه العملة (+ العمولة التي بعملة مختلفة عن النقلة) + المستحقات اليدوية. المدفوع = دفعات نفس العملة. لا تحويل بين العملات
    const tcur = (o) => isCl ? o.c_cur : o.s_cur; const linkedKey = isCl ? '_clinked' : '_slinked', paidKey = isCl ? 'camt' : 'samt'; const cdays = N(p.credit_days);
    const wos = isCl ? woByClient.get(p.code) || [] : []; p._wo = wos;
    const dfx = (o) => isCl ? (o._det_cx || []) : (o._det_sx || []);   // عطلة بعملة مكانها (غير عملة النقلة): بند مستقل في كشف عملتها، من غير تحويل
    const figures = (cur) => { const lgc = lg.filter(x => x.cur === cur), tr = trips.filter(o => tcur(o) === cur), kt = isCl ? trips.filter(o => o._kx && o.k_cur === cur) : [];
      const tipTr = isCl ? tr.filter(o => N(o.s_tip) > 0 && o.c_cur === o.s_cur) : [];   // 2026-12-17: الإكرامية مستحق على العميل بره فاتورة النقلة
      // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main — بند فلوس ١٩): «رسوم مستندات» سطر بيتولّد في الكشف نفسه
      // ومالوش `cinv`، فكان بيتعرض للعميل ويتحسب صفر في المستحق. التصليح **ضيق ومقصود**: رسم المستندات
      // لسه بيظهر كسطر مستقل في الكشف، وبيتحسب هنا مرة واحدة في مستحق نفس النقلة/العملة.
      const docsFee = (o) => N(o.c_docs_fee) > 0 ? N(o.c_docs_fee) : 0;
      const invoiced = round2(sum(lgc, x => x.invoice) + sum(tr, amt) + sum(trips.filter(o => tcur(o) === cur), docsFee) + sum(tipTr, o => N(o.s_tip)) + sum(kt, o => o.kinv) + sum(wos.filter(f => f.currency === cur), f => f.wo_inv) + sum(trips.filter(o => o._due).flatMap(dfx).filter(g => g.cur === cur), g => g.amt)), paid = round2(sum(lgc, x => x.payment));
      const fxPr = trips.filter(o => o._due).flatMap(o => dfx(o).filter(g => g.cur === cur).map(g => [o, g]));   // عطلة بعملة المكان: تدخل كل تجميعات عملتها (متأخرات وتوزيع دفعات)، لا جمع عملتين في رقم واحد
      const overdue = round2(Math.max(0, sum(lgc.filter(x => x.due && x.due < today), x => x.invoice) + sum([...tr.flatMap(units), ...tipTr.map(o => [o.start_date, N(o.s_tip)]), ...kt.map(o => [o.start_date, o.kinv]), ...fxPr.map(([o, g]) => [(isCl ? o.start_date : (o.settled_at || o.start_date)), g.amt])].filter(([d]) => addDays(d || today, cdays) < today), x => x[1]) - paid));
      // الدفعات غير المربوطة بنقلة (على الحساب) تُوزَّع للعرض فقط: تسدد المستحقات اليدوية أولاً ثم النقلات من الأقدم للأحدث. الرصيد نفسه لا يتأثر.
      let pool = round2(sum(lgc.filter(x => !x.operation), x => x.payment) - sum(lgc, x => x.invoice)); const parts = [...tr.map(o => [o, 0]), ...kt.map(o => [o, 1]), ...fxPr.map(([o, g]) => [o, 2, g])].sort((x, y) => (x[0].start_date || '').localeCompare(y[0].start_date || '') || x[0].id - y[0].id || x[1] - y[1]);
      for (const [o, k, g] of parts) { if (pool <= 0) break; if (k === 2) { const need2 = round2(g.amt - (g.paid || 0)); if (need2 <= 0) continue; const take2 = Math.min(need2, pool); g.paid = round2((g.paid || 0) + take2); pool = round2(pool - take2); continue; } const need = round2(k ? o.kinv - o._klinked : amt(o) - o[linkedKey]); if (need <= 0) continue; const take = Math.min(need, pool); if (k) o.kamt = round2(o._klinked + take); else o[paidKey] = round2(o[linkedKey] + take); pool = round2(pool - take); }
      const pending = isCl ? null : round2(sum(p._pending.filter(o => o.s_cur === cur), o => o.sinv) + sum(mineT.filter(o => o._periodic && o.s_cur === cur), o => sum(o._rent_all.filter(b => b._wait), b => b.s_total)) + sum(p._pending.flatMap(dfx).filter(g => g.cur === cur), g => g.amt));   // + فواتير الإيجار التي لا تزال بانتظار اعتماد الحسابات + عطلة بعملتها تحت التسوية
      return { cur, invoiced, paid, balance: round2(invoiced - paid), overdue, pending }; };
    const curs = new Set([BASE]); for (const x of lg) curs.add(x.cur); for (const f of wos) curs.add(f.currency); for (const o of mineT) { curs.add(tcur(o)); if (isCl && o._kx) curs.add(o.k_cur); for (const g of dfx(o)) curs.add(g.cur); }
    p._cur = new Map(); for (const cur of curs) p._cur.set(cur, figures(cur));
    { const f0 = p._cur.get(BASE); p.invoiced = f0.invoiced; p.paid = f0.paid; p.balance = f0.balance; p.overdue = f0.overdue; p.pending = f0.pending; }   // الخانات الأساسية بالجنيه، وباقي العملات في fx
    p._fx = [...p._cur.values()].filter(x => x.cur !== BASE && (x.invoiced || x.paid || x.pending)); p.fx_balance = p._fx.filter(x => x.balance).map(x => `${x.balance.toLocaleString('en-US')} ${x.cur}`).join(' • ');
    p.usage = isCl && N(p.credit_limit) > 0 ? p.balance / N(p.credit_limit) : null;
    p.credit_status = !isCl ? '' : N(p.credit_limit) <= 0 ? 'غير محدد' : p.usage > 1 ? 'تجاوز الحد' : p.usage >= S.credit_warn ? 'تحذير' : 'آمن';
    try {   // credit: قيمة أوامر الشغل التي لم تُنفَّذ بعد (توضيح فقط — الرصيد المستحق أصلًا شاملها)
      p.open_wo_value = round2(sum((R.offers || []).filter(f => f.client === p.code && N(f.wo_quote) > 0 && (!f.currency || f.currency === BASE)), f => N(f.wo_quote)));
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:695' }); p.open_wo_value = 0; }
    const mine = finByParty.get(p.code) || [];
    p.ops_finished = mine.length; p.ops_ontime = mine.filter(o => o.on_time === 'نعم').length;
    p.commit_pct = mine.length ? p.ops_ontime / mine.length : null;
    p.commit_label = p.commit_pct === null ? '' : p.commit_pct >= 0.9 ? 'ممتاز' : p.commit_pct >= 0.75 ? 'جيد' : p.commit_pct >= 0.5 ? 'متوسط' : 'ضعيف';
    // 2026-12-10 (قرار محمد): الحد الائتماني بيتكتب بالإيد من مدير النظام أو المدير المالي
    // لا ترشيح آلي ولا معاملات ثابتة (كان: الرصيد + ١٠٪ على خطوات ١٠ آلاف حسب نسبة التسليم)
    p.credit_suggest = null;
  }
  // ---- حالة التحصيل والسداد لكل نقلة (بعد توزيع الدفعات) ----
  for (const o of R.operations) { const hasC = !blank(o.c_rate), hasS = !blank(o.s_rate);
    o.crem = round2(o.cinv - o.camt); o.cst = !hasC ? 'لم يُسعَّر' : !o._due ? 'غير مستحق' : o.camt >= o.cinv ? 'محصّل بالكامل' : o.camt > 0 ? 'محصّل جزئياً' : 'لم يُحصّل';
    o.srem = round2(o.s_payable - o.samt); o.sst = !hasS ? 'لم يُسعَّر' : !o._due ? 'غير مستحق' : !o._spay ? (o.samt > 0 ? 'دفعة مقدمة (تحت التسوية)' : 'تحت التسوية') : o.samt >= o.sinv ? 'مسدد بالكامل' : o.samt > 0 ? 'مسدد جزئياً' : 'لم يُسدد';
    // أمر-٢٨٠/أ: المستحق الموقوف بشكوى مفتوحة. المستحق والرصيد ما بيقلّوش — القابل للصرف هو اللي بيقل.
    o.s_hold = o.held ? round2(Math.max(0, o.srem)) : 0;
    o.s_avail = round2(Math.max(0, o.srem - o.s_hold));
    o.krem = o._kx ? round2(o.kinv - o.kamt) : null;
    // نفس قاعدة العملتين: الكاش بيتحوّل بسعر تاريخ العملية، ومفيش سعر ⇒ null مش صفر
    if (o.c_cur === o.s_cur) o.cash = round2(o.camt - o.samt - o._others - N(o.other_costs));
    else { const _fd = String(o.date || o.pickup_date || o.start_date || o.delivery_date || o.created_at || '').slice(0, 10); const _R = require('./walletrules');
      const _cE = _R.toEGP(o.camt, o.c_cur, _fd, o.is_test === 1 || o.is_test === '1'), _sE = _R.toEGP(o.samt, o.s_cur, _fd, o.is_test === 1 || o.is_test === '1');
      o.cash = (_cE != null && _sE != null) ? round2(_cE - _sE - o._others - N(o.other_costs)) : null; } }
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
      : l.length === 0 ? 'لم يتم التواصل' : x.days_idle >= N(S.idle_days) ? 'خامل' : 'بدون موعد';   // ٢٨ ديسمبر ٢٠٢٦ (محمد 285264637): «الساكن = ٣٠ يوم من غير طلب» — يوم ٣٠ بيدخل، ٢٩ لأ
  };
  for (const p of R.parties) if (String(p.type || _noteNoType(p)).startsWith('عميل')) crmFill(p, p.code, p.status !== 'غير نشط', null);
  // أقرب تذكير مفتوح من النشاطات (activity.js) لكل فرصة ومهمة: يظهر في القائمة دون فتح السجل
  const remOf = (e) => { const m = new Map(); try { for (const r of D.db.prepare('SELECT ref_code c, MIN(remind_at) at FROM activities WHERE ref_e=? AND done=0 AND remind_at IS NOT NULL GROUP BY ref_code').all(e)) m.set(r.c, r.at); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:731' });} return m; };
  const remTxt = (iso) => { if (!iso) return ''; const d = new Date(iso); let s; try { s = d.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:732' }); s = iso.slice(5, 16).replace('T', ' '); } return (d < new Date() ? '⏰ فات: ' : '⏰ ') + s; };
  const remL = remOf('leads'), remT = remOf('tasks');
  for (const l of R.leads) l.next_reminder = remTxt(remL.get(l.code));
  for (const t of R.tasks || []) t.next_reminder = remTxt(remT.get(t.code));
  for (const l of R.leads) { const se = emp.get(l.sales_emp); l.sales_name = se ? se.name : (l.sales_emp ? 'كود غير موجود' : ''); crmFill(l, l.code, !M.CLOSED_STAGES.includes(l.stage), (l.created_at || '').slice(0, 10)); }
  // أقرب موعد على الفرصة (تذكير أو متابعة) بتوقيت القاهرة: نص يُرتَّب أبجديًا، من أجل ترتيب (المتأخر والأقرب أولًا) في الـCRM
  const cairo = (iso) => { try { return new Date(iso).toLocaleString('sv-SE', { timeZone: 'Africa/Cairo' }).slice(0, 16); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:738' }); return iso.slice(0, 16).replace('T', ' '); } };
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
      if (l.stage !== 'جديدة' && !l.contacts_count) bad(`مرحلتها (${l.stage}) ولا تواصل مسجل: سجّله من زر (تسجيل تواصل)، والتعليق لا يُحسب تواصلًا. أو أعدها (جديدة)`);
      if (l.stage === 'جديدة' && l.days_idle > 3) bad(`جديدة ومحدش كلمها من ${l.days_idle} يوم`);
      if (l.followup_status === 'متأخرة' || /فات/.test(l.next_reminder || '')) bad('ميعاد المتابعة فات');
      else if (l.contacts_count && !l.next_followup && !l.next_reminder) bad('لا يوجد موعد متابعة قادم: حدّد موعدًا أو تذكيرًا');
      if (DEAD.test(`${l.notes || ''} ${l.reason || ''}`)) bad('الملاحظات تقول إنها ليست فرصة (رقم خطأ أو غير محتاجين نقل): اقفلها (مفقودة)');
      if (['اجتماع ومعاينة', 'تم إرسال العرض', 'قيد التفاوض'].includes(l.stage) && !N(l.expected_trucks) && !N(l.expected_value)) warn('لا يوجد حجم متوقع (عدد شاحنات أو قيمة شهرية)');
    }
    if (l.stage === 'مفقودة' && String(l.reason || '').trim().length < 4) bad('سبب الخسارة غير واضح');
    if (l.stage === 'تم الفوز' && !offFor.has(l.client) && !offFor.has(l.code)) bad('اتحوّلت لعميل من غير عرض سعر');
    if (!l.source) warn('مصدر العميل فاضي');
    l.issues = iss.map(x => x[1]).join(' • '); l.data_quality = iss.some(x => x[0] === 'bad') ? 'محتاجة تصحيح' : iss.length ? 'ناقصة' : 'سليمة'; }
  // ---- مؤشر صحة العميل: دفع 40% + التزام تشغيلي 20% + تواصل 20% + نشاط 20% (العوامل غير المتاحة تُستبعد من المتوسط) ----
  const lastOpBy = new Map();
  for (const o of R.operations) if (o.status !== 'ملغاة' && o.client && o.start_date && (!lastOpBy.get(o.client) || o.start_date > lastOpBy.get(o.client))) lastOpBy.set(o.client, o.start_date);
  for (const p of R.parties) {
    p.health = null; p.health_label = ''; p._health = null; p.last_op = lastOpBy.get(p.code) || null;
    if (!String(p.type || _noteNoType(p)).startsWith('عميل') || p.status === 'غير نشط') continue;
    const fac = [];
    if (p.invoiced > 0) { let v = p.balance <= 0 ? 100 : p.overdue <= 0 ? 85 : Math.round(85 * (1 - Math.min(1, p.overdue / p.balance))); if (p.credit_status === 'تجاوز الحد') v = Math.max(0, v - 25); else if (p.credit_status === 'تحذير') v = Math.max(0, v - 10);
      fac.push({ k: 'pay', l: 'الدفع', w: 40, v, why: p.balance <= 0 ? 'لا يوجد رصيد مستحق' : p.overdue <= 0 ? 'رصيد مستحق لم يحل موعده' : 'عليه مبالغ متأخرة عن الاستحقاق' + (p.credit_status === 'تجاوز الحد' ? ' وتجاوز حد الائتمان' : '') }); }
    { const fxPays = [...p._cur.values()].filter(x => x.cur !== BASE && x.invoiced > 0);   // تقييم الدفع لكل عملة وحدها ويُعرض جنبًا إلى جنب — لا متوسط ولا ترجيح ولا جمع عملتين في رقم (قرار المالك عبر Main ٢١:٢٦)
      for (const x of fxPays) { const v2 = x.balance <= 0 ? 100 : x.overdue <= 0 ? 85 : Math.round(85 * (1 - Math.min(1, x.overdue / x.balance)));
        fac.push({ k: 'pay', cur: x.cur, l: 'الدفع (' + x.cur + ')', w: 40, v: v2, why: x.balance <= 0 ? 'لا يوجد رصيد مستحق بـ' + x.cur : x.overdue <= 0 ? 'رصيد مستحق بـ' + x.cur + ' لم يحل موعده' : 'عليه مبالغ متأخرة عن الاستحقاق: ' + x.overdue.toLocaleString('en-US') + ' ' + x.cur + ' من رصيد ' + x.balance.toLocaleString('en-US') }); }
      const pb = fac.find(f => f.k === 'pay' && !f.cur); if (pb && fxPays.length) pb.l = 'الدفع (' + BASE + ')'; }
    if (p.commit_pct !== null) fac.push({ k: 'commit', l: 'الالتزام التشغيلي', w: 20, v: Math.round(p.commit_pct * 100), why: `${p.ops_ontime} من ${p.ops_finished} عملية في الميعاد` });
    const fu = { 'متأخرة': [30, 'متابعة متأخرة عن موعدها'], 'خامل': [40, 'لا تواصل منذ مدة'], 'لم يتم التواصل': [40, 'لم يُسجَّل أي تواصل'], 'بدون موعد': [70, 'لا يوجد موعد متابعة قادم'], 'اليوم': [100, 'متابعة مجدولة اليوم'], 'هذا الأسبوع': [100, 'متابعة مجدولة هذا الأسبوع'], 'قادمة': [100, 'متابعة مجدولة'] }[p.followup_status];
    if (fu) fac.push({ k: 'contact', l: 'التواصل', w: 20, v: fu[0], why: fu[1] });
    const since = p.last_op ? dayDiff(today, p.last_op) : null; const isNew = !p.last_op && p.reg_date && dayDiff(today, p.reg_date) <= 30;
    if (!isNew) fac.push({ k: 'activity', l: 'النشاط', w: 20, v: since === null ? 10 : since <= 30 ? 100 : since <= 60 ? 70 : since <= 90 ? 40 : 10, why: since === null ? 'لا توجد عمليات منفذة' : `آخر عملية منذ ${since} يوم` });
    if (!p.last_op && !fac.some(f => f.k === 'pay' || f.k === 'commit')) continue;   // عميل بلا عمليات ولا فواتير: لا توجد بيانات كافية للحكم عليه
    const pays = fac.filter(f => f.k === 'pay'), oth = fac.filter(f => f.k !== 'pay');   // الدرجة النهائية = الأسوأ بين العملات، لا متوسط ولا مجموع؛ والعملة التي لا نشاط لها لا تدخل أصلًا (قرار المالك عبر Main ٢١:٢٨)
    const agg = oth.concat(pays.length ? [{ v: Math.min(...pays.map(f => f.v)), w: 40 }] : []);
    const tw = agg.reduce((a, f) => a + f.w, 0); p.health = Math.round(agg.reduce((a, f) => a + f.v * f.w, 0) / tw);
    p.health_label = p.health >= 80 ? 'ممتاز' : p.health >= 60 ? 'جيد' : p.health >= 40 ? 'معرّض للخطر' : 'حرج'; p._health = fac;
  }
  // ---- المشاريع والمهام والمصروفات ----
  const prj = by(R.projects); for (const pj of R.projects) { const m2 = emp.get(pj.manager); pj.manager_name = m2 ? m2.name : ''; const cl2 = par.get(pj.client); pj.client_name = cl2 ? cl2.name : ''; }
  // WP-06: اسم المشروع على صفوف فريق المشروع + مطابقة الحساب باسم الدخول
  for (const pm of (R.project_members || [])) { const pj2 = prj.get(pm.project); pm.project_name = pj2 ? pj2.name : ''; }
  for (const t of R.tasks) {
    const pj = prj.get(t.project); t.project_name = pj ? pj.name : '';
    const a = emp.get(t.assignee); t.assignee_name = a ? a.name : (t.assignee ? String(t.assignee) : '');
    t.due_status = ['مكتملة', 'منفذ', 'ملغاة'].includes(t.status) ? '' : blank(t.due) ? 'بدون موعد' : t.due < today ? 'متأخرة' : t.due === today ? 'اليوم' : 'قادمة';
    if (t.operation || t.party) t.link_state = 'مربوط';   // الربط بالشغل: رحلة أو طرف
  }
  // ---- change requests / moves ----
  for (const r of R.supplier_change_requests) { const t = trk.get(r.truck); r.plate = t ? t.head_plate : ''; const o_ = par.get(r.old_supplier); r.old_name = o_ ? o_.name : ''; const n = par.get(r.new_supplier); r.new_name = n ? n.name : ''; }
  for (const r of R.driver_moves) { const d = drv.get(r.driver); r.driver_name = d ? d.name : ''; }
  // ---- نوع الشغلانة والربح المتوقع ----
  //   مباشر: الشركة بتدفع للمورد وتحصّل من العميل، فرأس المال التشغيلي المطلوب = إجمالي المورد. باطن: العميل بيموّل ولينا العمولة (الفرق) فقط، ومفيش رأس مال.
  //   تكلفة المورد المتوقعة للعرض: نقلاته المنفذة ← عرض مورد مقبول ← أقل عرض مورد ← متوسط آخر نقلات على نفس الخط. نسبة الربح = الربح ÷ تكلفة المورد.
  { const nrm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' '); const rk = (x) => nrm(x.from_place) + '>' + nrm(x.to_place);
    const dealOf = (f) => f.deal || ((par.get(f.client) || {}).type === 'عميل باطن' ? M.DEALS[1] : M.DEALS[0]);
    const sq = new Map(); try { for (const q of D.db.prepare("SELECT offer,status,price,basis FROM supplier_quotes WHERE price IS NOT NULL AND status IN ('تم الرد','مقبول')").all()) (sq.get(q.offer) || sq.set(q.offer, []).get(q.offer)).push(q); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:803' });}
    const tripsBy = new Map(), routeCost = new Map();
    for (const o of R.operations) { if (!o._due || o.supplier_price == null) continue; (tripsBy.get(o.offer) || tripsBy.set(o.offer, []).get(o.offer)).push(o); if (o._fin) { const k = rk(o) + '|' + o.s_cur; (routeCost.get(k) || routeCost.set(k, []).get(k)).push(o); } }   // متوسط الخط بنفس عملة المورد فقط
    const avg = (a) => a.length ? round2(a.reduce((x, y) => x + y, 0) / a.length) : null;
    const histOf = new Map();
    // 2026-12-10: مفتاح متوسط الخط بقى فيه الحمولة — نفس الحمولة، وبعدها أقرب حمولة ±30%، وبعدها كل الحمولات
    const histFor = (f, cur) => {
      const k0 = rk(f) + '|' + cur + '|' + (N(f.tons) || 0);
      let hh = histOf.get(k0); if (hh) return hh;
      const all = routeCost.get(rk(f) + '|' + cur) || [];
      const t = N(f.tons);
      const last5 = (a) => a.slice().sort((x, y) => (y.start_date || '').localeCompare(x.start_date || '')).slice(0, 5);
      let rows = t > 0 ? all.filter((o) => N(o.tons) === t) : [];
      let src = 'متوسط آخر نقلات على الخط (نفس الحمولة)';
      if (!rows.length && t > 0) { rows = all.filter((o) => N(o.tons) != null && Math.abs(N(o.tons) - t) <= t * 0.3); src = 'متوسط آخر نقلات على الخط (أقرب حمولة)'; }
      if (!rows.length) { rows = []; src = 'لا توجد نقلة بنفس الحمولة'; }
      hh = { rows: last5(rows), src: rows.length ? src : '' };
      histOf.set(k0, hh); return hh;
    };   // آخر 5 نقلات على الخط: تتحسب مرة واحدة لكل خط
    for (const f of R.offers) { f.deal = dealOf(f); const perTruck = (q) => q.basis === 'للطن' ? (N(f.tons) > 0 ? round2(q.price * N(f.tons)) : null) : q.price; let cost = null, src = '';
      const tr = tripsBy.get(f.code) || [], qs0 = (sq.get(f.code) || []).map(q => ({ st: q.status, v: perTruck(q) })).filter(q => q.v != null), hist = histFor(f, f.s_currency);
      const _G = (() => { const g = D.getSettings().quote_guard || {}; return { pct: N(g.min_pct) > 0 ? N(g.min_pct) : 0.4, tkm: N(g.min_per_ton_km) > 0 ? N(g.min_per_ton_km) : 0.3 }; })();
      const _routeAvg = hist.rows.length ? avg(hist.rows.map(o => o.supplier_price)) : null; const _km = N(f.distance_km), _gTons = N(f.tons) || 0;
      const _suspect = (v) => v == null ? false : ((_routeAvg != null && v < _routeAvg * _G.pct) || (_km > 0 && _gTons > 0 && (v / (_km * _gTons)) < _G.tkm));
      const qs = qs0.filter(q => !_suspect(q.v)), acc = qs.filter(q => q.st === 'مقبول'); f.exp_suspect = qs0.length - qs.length;
      if (tr.length) { cost = avg(tr.map(o => o.supplier_price)); src = 'نقلات العرض المنفذة'; } else if (acc.length) { cost = avg(acc.map(q => q.v)); src = 'عرض مورد مقبول'; } else if (qs.length) { cost = Math.min(...qs.map(q => q.v)); src = 'أقل عرض مورد'; } else if (hist.rows.length && f.from_place && f.to_place) { cost = avg(hist.rows.map(o => o.supplier_price)); src = hist.src; }
      const _up = N(f.unit_price), _tn = N(f.tons), _tk = N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1;
      const price = (_up > 0 && (String(f.unit || '').trim() === 'طن' || String(f.unit || '').trim() === 'ton') && _tn > 0) ? round2(_up * (_tn / _tk)) : (N(f.price) > 0 ? N(f.price) : null);
      f.exp_price_truck = price; f.exp_cost = cost; f.exp_src = src; f.exp_profit = price != null && cost != null && f.currency === f.s_currency ? round2(price - cost) : null; f.exp_pct = f.exp_profit != null && price > 0 ? f.exp_profit / price : null; f.exp_pct_cost = f.exp_profit != null && cost > 0 ? f.exp_profit / cost : null;
      f.exp_capital = cost == null ? null : f.deal === M.DEALS[0] ? round2(cost * (N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1)) : 0; f.exp_profit_total = f.exp_profit == null ? null : round2(f.exp_profit * (N(f.trucks_needed) > 0 ? N(f.trucks_needed) : 1)); }
    for (const o of R.operations) { const f = off.get(o.offer); o.deal = f ? f.deal : M.DEALS[0]; o.capital = o.supplier_price == null ? null : o.deal === M.DEALS[0] ? o.supplier_price : 0; } }
  // الأرشيف: العملاء المؤرشفون يُحسبون كاملًا (حتى يبقى رصيدهم صحيحًا) ثم ينفصلون عن قائمة النشطين.
  // أرصدتهم بتظهر سطر منفصل في اللوحة (قرار محمد عبر Main 14:06) ومش بتدخل في إجماليات المستحقات.
  R.archived_parties = R.parties.filter(p => p.is_archived);
  R.parties = R.parties.filter(p => !p.is_archived);
  const out = { S, today, R, maps: { emp, par, trk, trl, drv, off, ops, lead: leadMap, supDrivers }, ledByParty };
  try { require('./rating').fill(out, { dayDiff, N }); } catch (e) { console.error('rating:', e.message); }
  // الموديل المنطّق مش بيتحط في كاش الموديل الكامل — عشان نداء عادي بعده ما ياخدش موديل ناقص
  if (!sc) { cache = out; cacheV = v; cacheDay = day; cacheBump = _bumpPart; cacheVis = _vis; _lastBuildAt = Date.now(); _lastBuildMs = Number(process.hrtime.bigint() - _t0) / 1e6; }
  else { out.scoped = true; out.scope = { entity: sc.entity || 'operations', limit: sc.limit || 50, offset: sc.offset || 0, where: sc.where || {} }; }
  return out;
}

// كشف الحساب بشكل الشيت المعتمد: سطر لكل نقلة بتفاصيلها، وسطر لكل دفعة، والرصيد = المطلوب سداده − الدفعات
// UJ-PAY-07-3 (2026-12-22): فلتر الفترة لكشف الحساب — بيرجع الحركات داخل الفترة والرصيد الافتتاحي من قبلها
function periodRows(rows, period) {
  const from = String((period && period.from) || '').slice(0, 10);
  const to = String((period && period.to) || '').slice(0, 10);
  const day = (r) => String((r && r.date) || '').slice(0, 10);
  const before = from ? rows.filter((r) => day(r) && day(r) < from) : [];
  const inRange = rows.filter((r) => (!from || (day(r) && day(r) >= from)) && (!to || (day(r) && day(r) <= to)));
  return { from: from || null, to: to || null, before, inRange };
}
function statement(code, curArg, period) {
  const c = computeAll(); const p = c.maps.par.get(code); if (!p) return null; const isCl = String(p.type || _noteNoType(p)).startsWith('عميل');
  const cur = curArg && p._cur.has(curArg) ? curArg : BASE; const fig = p._cur.get(cur); const tcur = (o) => isCl ? o.c_cur : o.s_cur;   // كشف لكل عملة لوحدها
  // سطر «تحت التسوية» لازم يحمل القيمة الحقيقية: cinv/sinv بيتصفّروا لحد الاعتماد الإداري (سطر 408)
  const line = (o, pending) => { if (isCl ? blank(o.c_rate) : blank(o.s_rate)) return null; const val = pending ? (isCl ? (N(o.cinv) || N(o.client_price)) : (N(o.sinv) || N(o.supplier_price))) : (isCl ? o.cinv : o.sinv);
    return { kind: 'trip', code: o.code, date: o.start_date, type: 'نقلة', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: o.company_permit || '', contractor_permit: o.contractor_permit || '',
      qty: isCl ? o._qc : o._qs, unit: o.unit || 'طن', unit_review: !!o.unit_review, unit_mismatch: (() => { try { const _f = D.getRow('offers', o.offer) || {}; return !!(_f.unit && o.unit && String(_f.unit) !== String(o.unit)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:862' }); return false; } })(), rate: N(isCl ? o.c_rate : o.s_rate), overnight: N(isCl ? o.c_overnight : o.s_overnight), detention: N(isCl ? o.c_det : o.s_det), det_days: o._det_on ? (isCl ? o.det_days : o.det_days_s) : null, road: N(isCl ? o.c_road : o.s_road), extra: isCl ? (o._kx ? 0 : (o.commission_amt == null ? null : N(o.commission_amt))) : 0, below_cost_loss: o.below_cost_loss != null ? N(o.below_cost_loss) : null, total: isCl ? o.client_price : o.supplier_price, vat: isCl ? o.c_vat_amt : 0,
      custody: N(isCl ? o.c_custody : o.s_custody), office: N(isCl ? o.c_office : o.s_office), short: N(isCl ? o.c_short : o.s_short), invoice: pending ? null : val, hold: pending ? val : null, pending: !!pending, settle_status: isCl ? '' : o.settle_status, payment: null,
      due: pending ? null : addDays((isCl ? o.start_date : (o.settled_at || o.start_date)) || c.today, N(p.credit_days)),
      notes: (isCl || !o.held) ? (o.notes || '') : ((o.notes ? String(o.notes) + ' • ' : '') + 'مستحق موقوف — شكوى ' + String(o.hold_reason || '')), _id: o.id,
      // أمر-٢٨٠/أ: المستحق الموقوف بشكوى مفتوحة — السطر بيفضل في الكشف بنفس القيمة، والقابل للصرف بيقل
      claim_hold: (!isCl && o.held) ? String(o.hold_reason || '') : null, hold_note: (!isCl && o.held) ? ('مستحق موقوف — شكوى ' + String(o.hold_reason || '')) : null, payable: (!isCl && o.held) ? 0 : null }; };
  // الإيجار الدوري: سطر لكل فاتورة إيجار (المعتمدة تدخل الرصيد، واللي بانتظار الاعتماد تظهر للمورد تحت التسوية)، وسطر للإضافات والخصومات على النقلة لو فيه
  const rentLines = (o) => { if (isCl ? blank(o.c_rate) : blank(o.s_rate)) return []; const cr = N(p.credit_days); const base = { kind: 'trip', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: o.company_permit || '', contractor_permit: o.contractor_permit || '', overnight: 0, detention: 0, det_days: null, road: 0, extra: 0, custody: 0, office: 0, short: 0, payment: null, settle_status: isCl ? '' : o.settle_status };
    const ls = []; let done = 0;
    for (const b of o._rent_all) { if (!(b._on || (!isCl && b._wait))) continue; const val = isCl ? b.c_inv : b.s_total; if (val == null) continue; const pend = !b._on; if (!pend) done = round2(done + val);
      ls.push(Object.assign({}, base, { code: b.code, bill: b.code, period: [b.from_date, b.to_date], date: b.date, type: 'فاتورة إيجار', qty: N(b.qty), rate: N(isCl ? b.c_rate : b.s_rate), extra: isCl ? N(b._c_comm) : 0, total: isCl ? b.c_total : b.s_total, vat: isCl ? b.c_vat : 0, invoice: pend ? null : val, hold: pend ? val : null, pending: pend, due: pend ? null : addDays(b.date, cr), notes: b.notes || '', _id: o.id + b.id / 1e7 })); }
    const rest = round2((isCl ? o.cinv : o.sinv) - done);
    if (rest !== 0) ls.push(Object.assign({}, base, { code: o.code, date: o.start_date, type: 'نقلة', qty: null, rate: 0, overnight: N(isCl ? o.c_overnight : o.s_overnight), detention: N(isCl ? o.c_det : o.s_det), det_days: o._det_on ? (isCl ? o.det_days : o.det_days_s) : null, road: N(isCl ? o.c_road : o.s_road), extra: isCl ? (N(o.commission_pct) !== 0 || o._kx ? 0 : N(o.commission)) : 0, total: isCl ? o._xc : o._xs, vat: isCl ? o._xcv : 0,
      custody: N(isCl ? o.c_custody : o.s_custody), office: N(isCl ? o.c_office : o.s_office), short: N(isCl ? o.c_short : o.s_short), invoice: rest, hold: null, pending: false, due: addDays(o.start_date || c.today, cr), notes: o.notes || '', _id: o.id }));
    return ls; };
  // العمولة بعملة غير عملة النقلة: سطر وحده في كشف عملتها
  const commLine = (o) => ({ kind: 'trip', code: o.code, date: o.start_date, type: 'عمولة', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: o.company_permit || '', contractor_permit: o.contractor_permit || '', qty: null, rate: 0, overnight: 0, detention: 0, det_days: null, road: 0, extra: N(o.commission_amt), total: N(o.commission_amt), vat: N(o.k_vat_amt), custody: 0, office: 0, short: 0, invoice: o.kinv, hold: null, pending: false, settle_status: '', payment: null, due: addDays(o.start_date || c.today, N(p.credit_days)), notes: '', _id: o.id + 0.5 });
  const tipLine = (o) => ({ kind: 'trip', code: o.code + '-TIP', date: o.start_date, type: 'إكرامية', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: '', contractor_permit: '', qty: null, rate: 0, overnight: 0, detention: 0, det_days: null, road: 0, extra: 0, tip: N(o.s_tip), total: N(o.s_tip), vat: 0, custody: 0, office: 0, short: 0, invoice: N(o.s_tip), hold: null, pending: false, settle_status: '', payment: null, due: addDays(o.start_date || c.today, N(p.credit_days)), notes: 'إكرامية محصّلة من العميل — مستحقة لسائق النقلة', _id: o.id + 0.75 });   // 2026-12-17: الإكرامية سطر مستقل على العميل
  // بنود 6/26 (الموانع — باتش 22 الأساسي، باتش 42 السطر المنفصل واعتماده): insLines تحت (compute.js:593-598)
  // بتعمل سطر "تأمين بضاعة" منفصل تمامًا في كشف العميل (مش مدموج في سطر النقلة)، ومجمّع في insurance.total
  // (سطر 603)، وما بيدخلش الرصيد الفعلي (invoice) إلا بعد اعتماد insurance_approval.ok من المحاسب القانوني —
  // قبل الاعتماد بيظهر pending:true و"بانتظار اعتماد المحاسب القانوني" وبرة الرصيد (hold مش invoice).
  const insOK = !!(D.getSettings().insurance_approval && D.getSettings().insurance_approval.ok);   // PH-07-F18: التأمين سطر منفصل في كشف العميل وتجميعه منفصل
  const dfx2 = (o) => isCl ? (o._det_cx || []) : (o._det_sx || []);
  const detFxLine = (o, g, pending) => ({ kind: 'trip', code: o.code, date: o.start_date, type: 'عطلة', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: '', contractor_permit: '', qty: null, rate: 0, overnight: 0, detention: g.amt, det_days: null, road: 0, extra: 0, total: g.amt, vat: 0, custody: 0, office: 0, short: 0, invoice: pending ? null : g.amt, hold: pending ? g.amt : null, pending: !!pending, settle_status: isCl ? '' : o.settle_status, payment: pending ? null : (N(g.paid) || null), due: addDays((isCl ? o.start_date : (o.settled_at || o.start_date)) || c.today, N(p.credit_days)), notes: 'عطلة بعملة مكان العطلة', _id: o.id + 0.25 });
  const detFxLines = [...(p._trips || []).filter(o => o._due).flatMap(o => dfx2(o).filter(g => g.cur === cur).map(g => detFxLine(o, g, false))), ...(p._pending || []).flatMap(o => dfx2(o).filter(g => g.cur === cur).map(g => detFxLine(o, g, true)))];
  // 2026-12-19 (قرار محمد، بند ٣): رسوم المستندات بند مستقل في فاتورة العميل — بتتحول عليه تلقائيًا لما الشحن كوريير/بريد
  const docsLine = (o) => { const fee = N(o.c_docs_fee); if (!(fee > 0)) return null;
    // بند فلوس ١٩: السطر لازم يحمل عملة نقلته، وإلا بيتشال من تجميع عملته (كان بيظهر وميتحسبش).
    return { kind: 'trip', c_cur: o.c_cur, code: o.code + '-DOCS', date: o.start_date, type: 'رسوم مستندات', operation: o.code, driver: o.driver_name, cargo: o.cargo, from_place: o.from_place || '', to_place: o.to_place || '', plate: o.plate, trailer: o.trailer, company_permit: '', contractor_permit: '', qty: null, rate: 0, overnight: 0, detention: 0, det_days: null, road: 0, extra: 0, total: fee, vat: 0, custody: 0, office: 0, short: 0, invoice: fee, hold: null, pending: false, settle_status: '', payment: null, due: addDays(o.start_date || c.today, N(p.credit_days)), notes: 'رسوم شحن المستندات الأصلية — ' + (o.odocs_method || 'شحن مستندات') + (o.odocs_ref ? ' (إرسالية ' + o.odocs_ref + ')' : ''), _id: o.id + 0.125 }; };
  const trips = [...(p._trips || []).filter(o => tcur(o) === cur).flatMap(o => o._periodic ? rentLines(o) : [line(o, false)]), ...(isCl ? (p._trips || []).filter(o => tcur(o) === cur && N(o.c_docs_fee) > 0).map(docsLine).filter(Boolean) : []), ...(isCl ? (p._trips || []).filter(o => tcur(o) === cur && N(o.s_tip) > 0 && o.c_cur === o.s_cur).map(tipLine) : []), ...(isCl ? (p._trips || []).filter(o => o._kx && o.commission_amt != null && o.k_cur === cur && o.kinv).map(commLine) : []), ...detFxLines, ...(p._pending || []).filter(o => tcur(o) === cur).map(o => line(o, true))].filter(Boolean);   // نقلات المورد غير المعتمدة للصرف تظهر "تحت التسوية" ولا تدخل الرصيد
  const moves = (c.ledByParty.get(code) || []).filter(r => !r.merged && r.cur === cur).map(r => ({ kind: r.payment ? 'pay' : 'charge', code: r.code, date: r.date, type: r.type, doc_no: r.doc_no, operation: r.operation, offer: r.offer || null, method: r.method, ref_no: r.ref_no, invoice: r.invoice, payment: r.payment, due: r.due, notes: r.notes, _id: r.id }));
  const wol = (p._wo || []).filter(f => f.currency === cur).map(f => ({ kind: 'charge', code: f.code, date: f.date, type: 'فاتورة أمر شغل', doc_no: f.code, offer: f.code, operation: null, from_place: f.from_place || '', to_place: f.to_place || '', invoice: f.wo_inv, payment: null, due: null,
    notes: `${f.wo_left} شاحنة × ${N(f.price).toLocaleString('en-US')} لم تُنفَّذ بعد (كل سيارة تُحمَّل تتحول إلى فاتورة النقلة الفعلية)`, _id: f.id / 1e7 }));
  let insLines = [], insTotal = 0;
  if (isCl) for (const o of (p._trips || []).filter(o => tcur(o) === cur && N(o.ins_price) > 0 && o._due)) {
    const base = trips.find(r => r.operation === o.code && r.type === 'نقلة' && !r.pending); if (!base) continue; const ip = round2(N(o.ins_price)); insTotal = round2(insTotal + ip);
    if (insOK) base.invoice = round2(N(base.invoice) - ip);
    insLines.push(Object.assign({}, base, { code: o.code + '-INS', type: 'تأمين بضاعة', ins: true, qty: null, rate: 0, overnight: 0, detention: 0, det_days: null, road: 0, extra: 0, total: ip, vat: 0, custody: 0, office: 0, short: 0, invoice: insOK ? ip : null, hold: insOK ? null : ip, pending: !insOK, notes: `شركة التأمين: ${o.ins_company || 'غير محددة'}` + (insOK ? '' : ' • بانتظار اعتماد المحاسب القانوني (غير داخل في الرصيد)'), _id: base._id + 1e-9 }));
  }
  // EASYCASH-FEE-NOT-A-LINE (قرار محمد ٢٥ ديسمبر ٢٠٢٦): رسم المزود سطر في كشف العميل بأثر صفر.
  // المصدر الوحيد: bol_payments.fee على الدفعات المؤكدة. مفيش قيد في الدفتر — الرسم pass-through
  // (المزود بيحوّل المستحق بس وبيخصم رسمه)، فالسطر invoice/payment = null ومش بيحرّك الرصيد.
  let feeRows = [];
  if (isCl) {
    try {
      feeRows = D.db.prepare("SELECT p.id AS pid, p.bol_id, p.amount, p.fee, p.cur, p.paid_at, p.ref, p.operation, b.bol_no, o.code AS op_code FROM bol_payments p JOIN bols b ON b.id=p.bol_id LEFT JOIN operations o ON o.code=b.op_code LEFT JOIN offers f ON f.code=o.offer WHERE COALESCE(p.fee,0) > 0 AND COALESCE(p.status,'')='مدفوعة' AND f.client=? AND p.cur=?" + D.noTest('bol_payments', 'p')).all(code, cur);
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:909' }); feeRows = []; }
  }
  const feeLines = isCl ? require('./easykashfee').statementLines(feeRows, cur) : [];
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:١٤م — UJ-DEP-30): «غرامة غير محصّلة» بند مستحق في كشف العميل بنوعه الخاص.
  // بيدخل الرصيد (invoice) ومفيش له أي قيد في الدفتر — الدفتر بيتحرك لما التحصيل يدخل بإيصال.
  let penaltyLines = [];
  if (isCl) {
    try {
      require('./refundrule').ensurePenaltyCols();   // لازم الأعمدة (collected_amount) موجودة قبل القراءة
      penaltyLines = D.db.prepare("SELECT party_code, operation, amount, COALESCE(collected_amount,0) AS collected, currency, reason, at FROM client_penalties WHERE UPPER(party_code)=UPPER(?) AND status IN ('غير محصّلة','محصّلة جزئيًا')").all(String(code))
        // ٢٨ ديسمبر ٢٠٢٦: الجنيه مكتوب في الجداول «جنيه» وفي الكشف «EGP» — بنوحّد قبل المقارنة
        .filter((x) => { const n = (v) => { const s = String(v || '').trim(); return (s === 'جنيه' || s.toUpperCase() === 'EGP') ? 'EGP' : s.toUpperCase(); }; return n(x.currency) === n(cur); })
        .map((x) => ({ kind: 'charge', code: 'PEN-' + String(x.operation || ''), date: x.at || c.today, type: 'غرامة غير محصّلة', operation: x.operation || null,
          invoice: round2(N(x.amount) - N(x.collected)), payment: null, notes: String(x.reason || '') + (N(x.collected) > 0 ? ' • محصّل ' + round2(N(x.collected)) : ''), penalty: true }));
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:923' }); penaltyLines = []; }
  }
  const rows = [...trips, ...insLines, ...wol, ...moves, ...feeLines, ...penaltyLines].sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.kind === 'trip' ? 0 : 1) - (b.kind === 'trip' ? 0 : 1) || a._id - b._id);
  const _pr = periodRows(rows, period);
  let bal = round2(_pr.before.reduce((a, r) => a + N(r.invoice) - N(r.payment), 0)); const opening = bal;
  // أمر-٢٨٠/أ: المستحق الموقوف بشكوى مفتوحة ظاهر في الكشف — «اللي علينا» ما بينقصش، والقابل للصرف بيقل
  const _heldTrips = isCl ? [] : (p._trips || []).filter(o => o.held && tcur(o) === cur);
  const heldTotal = round2(_heldTrips.reduce((a, o) => a + Math.max(0, N(o.sinv) - N(o.samt)), 0));
  const lines = _pr.inRange.map(r => { bal = round2(bal + N(r.invoice) - N(r.payment)); const { _id, ...x } = r; return Object.assign(x, { balance: bal }); });
  // سطر البديل المجاني في آخر الكشف (أثر صفر — ملاحظة للعميل)
  if (isCl) lines.push(require('./easykashfee').freeAltLine(bal));
  return { party: { code: p.code, name: p.name, type: p.type, phone: p.phone, sales_name: p.sales_name, tax_class: p.tax_class || '', credit_limit: p.credit_limit, credit_days: p.credit_days, invoiced: fig.invoiced, paid: fig.paid, balance: fig.balance, overdue: fig.overdue, pending: fig.pending, credit_status: p.credit_status, open_wo_value: p.open_wo_value || 0, credit_suggest: p.credit_suggest || null, commit_pct: p.commit_pct, commit_label: p.commit_label, ops_finished: p.ops_finished },
    currency: cur, base_currency: BASE, currencies: [...p._cur.values()].filter(x => x.cur === BASE || x.cur === cur || x.invoiced || x.paid || x.pending).map(x => ({ cur: x.cur, balance: x.balance, invoiced: x.invoiced, paid: x.paid })),
    insurance: isCl ? { total: insTotal, approved: insOK, status: insOK ? 'معتمد' : 'بانتظار اعتماد المحاسب القانوني' } : null,
    is_client: isCl, extra_label: isCl ? 'عمولة' : 'إكرامية', direction: isCl ? 'الرصيد على العميل للشركة' : 'الرصيد على الشركة لهذا الطرف',
    held_total: heldTotal, payable_now: round2(fig.balance - heldTotal),
    provider_fees: isCl ? { total: round2(feeLines.reduce((a, l) => a + N(l.total), 0)), source: 'bol_payments.fee', free_alternative: require('./easykashfee').FREE_ALT, journal_entry: false } : null,
    period: (_pr.from || _pr.to) ? { from: _pr.from, to: _pr.to } : null, opening, closing: bal, lines };
}

const TEST_FLAG = (r) => !!(r && require('./db').isTestVal(r.is_test));
function dropTest(R) { const o = {}; for (const k of Object.keys(R)) o[k] = Array.isArray(R[k]) ? R[k].filter(r => !TEST_FLAG(r)) : R[k]; return o; }
function dashboard(Rv, opts) {
  // Rv: نسخة فيها ما يراه المستخدم فقط (فصل الأقسام)
  const showTest = !!(opts && opts.showTest);
  const c = computeAll(); const R0 = Rv || c.R; const R = showTest ? R0 : dropTest(R0);   // التقارير بتستثني بيانات الاختبار افتراضياً
  const RT = dropTest(R0);   // 2026-12-15 (قرار محمد): العدّادات تعد الصفوف الحقيقية دائمًا — صفوف الاختبار لا تُحسب حتى لو العرض شغال
  const testExcluded = ['operations', 'parties', 'offers', 'ledger', 'expenses'].reduce((n, e) => n + ((R0[e] || []).length - (RT[e] || []).length), 0);
  const cnt = (arr, f) => arr.filter(f).length; const act = (o) => o._due;   // الماليات: العمليات المعتمدة غير الملغاة فقط
  const byKey = (arr, k, list) => list.map(x => ({ label: x, n: cnt(arr, r => r[k] === x) }));
  const cl = R.parties.filter(p => String(p.type || _noteNoType(p)).startsWith('عميل')), sup = R.parties.filter(p => !String(p.type || _noteNoType(p)).startsWith('عميل')); const pos = (v) => Math.max(0, N(v)), neg = (v) => Math.max(0, -N(v));
  // الربح النقدي من الحركات الفعلية: كل ما اتحصّل − كل ما اتسدد − المصاريف الأخرى على العمليات
  // كل إجماليات اللوحة بالجنيه. الشغل بعملات تانية بيتجمع لكل عملة لوحدها في fx (من غير تحويل)
  const revIn = (o, cur) => (o.c_cur === cur ? N(o.client_price) : 0) + (o._kx && o.commission_amt != null && o.k_cur === cur ? N(o.commission_amt) : 0), costIn = (o, cur) => o.s_cur === cur ? N(o.supplier_price) : 0;
  const profitIn = (o, cur) => (o.c_cur === cur && o.s_cur === cur ? N(o.margin) : 0) + (o._kx && o.commission_amt != null && o.k_cur === cur && o.c_cur === o.s_cur ? N(o.commission_amt) : 0);   // نقلة بعملتين مختلفتين: ربحيتها غير محسوبة
  const cinvIn = (o, cur) => (o.c_cur === cur ? N(o.cinv) : 0) + (o._kx && o.k_cur === cur ? N(o.kinv) : 0), sinvIn = (o, cur) => o.s_cur === cur ? N(o.sinv) : 0; const balIn = (p, cur) => { const f = p._cur && p._cur.get(cur); return f ? f.balance : (cur === BASE ? N(p.balance) : 0); };
  const cashProfitAll = round2(sum(R.ledger, l => l.type === 'تحصيل من عميل' && l.cur === BASE ? l.payment : 0) - sum(R.ledger, l => l.type === 'سداد لمورد' && l.cur === BASE ? l.payment : 0) - sum(R.operations.filter(act), o => o.s_cur === BASE ? o.other_costs : 0));   // المصاريف الأخرى بعملة حساب المورد على النقلة
  const methods = {}; for (const l of R.ledger) if (l.payment && !l._wht && l.cur === BASE) methods[l.method || 'غير محدد'] = round2((methods[l.method || 'غير محدد'] || 0) + N(l.payment));
  const empRows = R.employees.map(e => { const st = {}; for (const o of R.operations) { if (o.sales_emp === e.code || o.ops_emp === e.code) { const k = String(o.status || '—'); st[k] = (st[k] || 0) + 1; } }
    return { code: e.code, name: e.name, role: e.role, as_sales: cnt(R.operations, o => o.sales_emp === e.code), as_ops: cnt(R.operations, o => o.ops_emp === e.code), by_stage: st }; });   // بند 1161: عدّاد لكل مرحلة على صف الموظف
  // PH-02-F02 (قرار Main 12:52): أرقام الفترة. الافتراضي الشهر الحالي. تاريخ الرحلة = start_date، والإيراد المحقق بتاريخ التسليم (delivery_date) وبإثبات تسليم فقط
  const per = (() => { const today = c.today, pr = opts && opts.period || {}; const ym = (d, k) => { const x = new Date(Date.parse(d.slice(0, 7) + '-01')); x.setUTCMonth(x.getUTCMonth() + k); return x.toISOString().slice(0, 7); };
    const eom = (m) => { const x = new Date(Date.parse(m + '-01')); x.setUTCMonth(x.getUTCMonth() + 1); x.setUTCDate(0); return x.toISOString().slice(0, 10); };
    const iso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : ''; let key = ['month', 'prev_month', 'd30', 'year', 'custom'].includes(pr.range) ? pr.range : 'month', from, to;
    if (key === 'custom') { from = iso(pr.from); to = iso(pr.to); if (!from || !to || from > to) { key = 'month'; from = to = ''; } }
    if (key === 'month') { from = today.slice(0, 7) + '-01'; to = eom(today.slice(0, 7)); } else if (key === 'prev_month') { const m = ym(today, -1); from = m + '-01'; to = eom(m); }
    else if (key === 'd30') { const x = new Date(Date.parse(today)); x.setUTCDate(x.getUTCDate() - 29); from = x.toISOString().slice(0, 10); to = today; } else if (key === 'year') { from = today.slice(0, 4) + '-01-01'; to = today.slice(0, 4) + '-12-31'; }
    const inR = (d) => { d = String(d || '').slice(0, 10); return !!d && d >= from && d <= to; };
    const opsR = R.operations.filter(o => act(o) && inR(o.start_date)), net = (o) => round2(N(o.client_price) - round2(N(o.c_office) + N(o.c_short)));
    const rec = round2(sum(R.operations.filter(o => act(o) && o.c_cur === BASE && o.client_price != null && o._fin && o._pod > 0 && inR(o.delivery_date)), net));
    const def = round2(sum(opsR.filter(o => o.c_cur === BASE && o.client_price != null && !(o._fin && o._pod > 0)), net));
    const exOk = R.expenses.filter(x => x.status === 'معتمد' && inR(x.date)), exTot = round2(sum(exOk, x => x.amount)), prof = round2(sum(opsR, o => profitIn(o, BASE)));
    return { range: key, from, to, revenue_recognized: rec, revenue_deferred: def, costs: exTot, net_profit: round2(prof - exTot), trips: opsR.length, new_leads: R.leads.filter(l => inR(l.created_at)).length }; })();
  // 2026-12-15 (main): عدّادات التوزيع بتعد الصفوف الحقيقية بس — نفس قاعدة FLEET والتوتالز
  return {
    period: per,
    totals: { test_excluded: testExcluded, trucks: RT.trucks.length, drivers: RT.drivers.length, parties: RT.parties.length, clients: cnt(RT.parties, p => String(p.type || _noteNoType(p)).startsWith('عميل')), suppliers: cnt(RT.parties, p => !String(p.type || _noteNoType(p)).startsWith('عميل')), offers: RT.offers.length, operations: RT.operations.length, trucks_incomplete: cnt(RT.trucks, t => t.missing > 0), drivers_incomplete: cnt(RT.drivers, d => d.missing > 0), alerts_offers: cnt(RT.offers, o => o.flag !== 'سليم'), alerts_ops: cnt(RT.operations, o => o.flag !== 'سليم'), shortages_pending: cnt(RT.shortages, x => x.status === 'بانتظار القرار'), incidents_open: cnt(RT.incidents, x => x._open) },
    // 2026-12-30: مجموع حالات العروض لازم يساوي عدد العروض — أي حالة برّه القايمة بتقع في «غير محدد»
    offers_by_status: require('./owner-room-kpis').statusBuckets(RT.offers, M.FIXED.offer_status).buckets, ops_by_status: byKey(RT.operations, 'status', M.FIXED.op_status),
    // 2026-12-30: كل عربية في دلو واحد بالظبط + دلو «غير محدد» لو الحالة برّه القايمة — المجموع = عدد العربيات
    trucks_by_status: require('./owner-room-kpis').truckBuckets(RT.trucks, M.FIXED.truck_status).buckets,
    trucks_by_type: byKey(RT.trucks, 'type', c.S.lists.truck_types).filter(x => x.n), trucks_by_license: byKey(RT.trucks, 'license_status', ['ساري', 'ينتهي قريباً', 'منتهي', 'غير مسجل']),
    parties_by_type: byKey(RT.parties, 'type', M.FIXED.party_types),
    finance: Object.assign((() => { let rec = 0, def = 0; for (const o of R.operations) { if (!act(o) || o.c_cur !== BASE || o.client_price == null) continue; const net = round2(N(o.client_price) - round2(N(o.c_office) + N(o.c_short))); if (o._fin && o._pod > 0) rec = round2(rec + net); else def = round2(def + net); } for (const f of R.offers) if (f.wo_inv && f.currency === BASE) def = round2(def + N(f.wo_inv)); return { revenue_recognized: rec, revenue_deferred: def }; })(), { sales: round2(sum(R.operations.filter(act), o => revIn(o, BASE))), cost: round2(sum(R.operations.filter(act), o => costIn(o, BASE))), expected_profit: round2(sum(R.operations.filter(act), o => profitIn(o, BASE))), cash_profit: cashProfitAll, invoiced_clients: round2(sum(R.operations.filter(act), o => cinvIn(o, BASE))), invoiced_suppliers: round2(sum(R.operations.filter(act), o => sinvIn(o, BASE))),
      fx: (() => { const cs = new Set(); for (const o of R.operations) if (act(o) && o._fx) for (const k of [o.c_cur, o.s_cur, o._kx ? o.k_cur : null]) if (k && k !== BASE) cs.add(k); for (const p of R.parties) for (const f of p._fx || []) cs.add(f.cur);
        return [...cs].sort().map(cur => ({ cur, sales: round2(sum(R.operations.filter(act), o => revIn(o, cur))), cost: round2(sum(R.operations.filter(act), o => costIn(o, cur))), profit: round2(sum(R.operations.filter(act), o => profitIn(o, cur))), receivable: round2(sum(cl, p => pos(balIn(p, cur)))), payable: round2(sum(sup, p => pos(balIn(p, cur)))), mixed: cnt(R.operations, o => act(o) && o.c_cur !== o.s_cur && (o.c_cur === cur || o.s_cur === cur)) })); })(),
      archived_clients: Rv ? null : (() => { const a = (R.archived_parties || []).filter(p => String(p.type || _noteNoType(p)).startsWith('عميل') && (showTest || !TEST_FLAG(p))); const r2 = round2(sum(a, p => Math.max(0, N(p.balance)))), cr2 = round2(sum(a, p => Math.max(0, -N(p.balance)))); return { count: a.length, receivable: r2, credits: cr2, net: round2(r2 - cr2), overdue: round2(sum(a, p => N(p.overdue))) }; })(),
      receivable: round2(sum(cl, p => pos(p.balance))), payable: round2(sum(sup, p => pos(p.balance))), client_credits: round2(sum(cl, p => neg(p.balance))), supplier_advances: round2(sum(sup, p => neg(p.balance))),
      overdue_clients: round2(sum(cl, p => p.overdue)), overdue_suppliers: round2(sum(sup, p => p.overdue)),
      // ٢٨ ديسمبر ٢٠٢٦ (CREDIT-STATUS-EVERYWHERE): مؤشر تجاوز حد الائتمان في نفس الكائن اللي اللوحة بتقراه
      over_credit: cnt(cl, p => p.credit_status === 'تجاوز الحد'),
      pending_settlement: round2(sum(R.operations.filter(o => act(o) && !o._spay), o => sinvIn(o, BASE))), ready_to_settle: cnt(R.operations, o => o.settle_status === ST.ready), missing_pod: cnt(R.operations, o => o.settle_status === ST.pod), loss_ops: cnt(R.operations, o => act(o) && o.margin != null && o.margin < 0), loss_total: round2(sum(R.operations, o => act(o) && o.margin != null && o.margin < 0 ? -o.margin : 0)), unpriced_ops: cnt(R.operations, o => act(o) && o.supplier_price != null && o.client_price == null), over_credit: cnt(cl, p => p.credit_status === 'تجاوز الحد'), warn_credit: cnt(cl, p => p.credit_status === 'تحذير'), weak_commit: cnt(R.parties, p => p.commit_label === 'ضعيف'), on_time: cnt(R.operations, o => o._fin && o.on_time === 'نعم'), late: cnt(R.operations, o => o._fin && o.on_time === 'لا') }),
    generated_at: new Date().toISOString(),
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
      const open = R.leads.filter(M.isOpenLead); const conv = cnt(R.leads, l => l.stage === 'تم الفوز'), lost = cnt(R.leads, l => l.stage === 'مفقودة');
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
    for (const p of R.parties) { if (!String(p.type || _noteNoType(p)).startsWith('عميل') || !mineSales(p)) continue;
      if (['متأخرة', 'اليوم'].includes(p.followup_status)) add(`fu:${p.code}:${p.next_followup}`, 'متابعات العملاء', p.followup_status === 'متأخرة' ? 'bad' : 'warn', `متابعة ${p.followup_status}: ${p.name}`, `${p.next_action || 'متابعة'} — الموعد ${p.next_followup}`, '#/party/' + p.code, { phone: p.phone, name: p.name });
      else if (['خامل', 'لم يتم التواصل'].includes(p.followup_status)) add(`idle:${p.code}:${month}`, 'متابعات العملاء', 'info', `عميل بلا متابعة: ${p.name}`, p.followup_status === 'خامل' ? `لا تواصل منذ ${p.days_idle} يوم` : 'لم يُسجَّل أي تواصل', '#/party/' + p.code, { phone: p.phone, name: p.name }); }
    { const n = R.leads.filter(l => mineSales(l) && l.data_quality === 'محتاجة تصحيح').length; if (n) add(`dq:${today}`, 'متابعات العملاء', 'warn', `${n} فرصة بياناتها محتاجة تصحيح`, 'افتح العملاء المحتملين واضغط (⚠ المحتاج تصحيح بس)', '#/leads'); }   // تنبيه واحد في اليوم بدل تنبيه لكل فرصة
    for (const l of R.leads) { if (!mineSales(l)) continue; if (['متأخرة', 'اليوم'].includes(l.followup_status)) add(`fu:${l.code}:${l.next_followup}`, 'متابعات العملاء', l.followup_status === 'متأخرة' ? 'bad' : 'warn', `متابعة ${l.followup_status}: ${l.name} (عميل محتمل)`, `${l.next_action || 'متابعة'} — الموعد ${l.next_followup}`, '#/leads/' + l.code, { phone: l.phone, name: l.name }); }
  }
  // عطلات سجّلها الأوبريشن ومستنية اعتماد مدير التشغيل (أو الإدارة)
  if (mgr || (u.role === 'operations' && u.lead)) for (const o of R.operations) if (o._det_wait && o._due) add(`det:${o.code}:${o.det_at || ''}`, 'العطلات', 'warn', `عطلة بانتظار الاعتماد: ${o.code}`, `${o._det_kind_missing ? 'ناقص: ' + o.det_missing : detHoursRec(o) ? `التحميل ${N(o.det_load_hours)} ساعة، التعتيق ${N(o.det_unload_hours)} ساعة` : o.det_days + ' يوم محتسب'}${o.det_by ? ' — سجّلها ' + o.det_by : ''}`, '#/operations/' + o.code);
  // بند 463: زيادة وقت التحميل/التعتيق فوق 10% من السماح — تنبيه لمسؤول التشغيل، والفاتورة مستنية اعتماده
  if (mgr || require('./roles').roleIn(u, ['operations', 'ops_mgr'])) for (const o of R.operations) if (o._det_over_review) add(`detover:${o.code}`, 'العطلات', 'warn', `زيادة تحميل فوق ١٠٪ تحتاج مراجعة أوبريشن: ${o.code}`, `التحميل ${N(o.det_load_hours)} ساعة والتعتيق ${N(o.det_unload_hours)} ساعة — الزيادة ${o.det_over_pct}% فوق الوقت المجاني. الفاتورة مستنية اعتماد الأوبريشن، والنقلة شغالة عادي.`, '#/operations/' + o.code);
  if (mgr || (u.role === 'operations' && u.lead)) for (const o of R.operations) if (o.det_client === M.DETC_NO && o._due !== false) add(`detc:${o.code}:${o.det_client_at || ''}`, 'العطلات', 'bad', `العميل رفض العطلة: ${o.code}`, o.det_client_note || '', '#/operations/' + o.code);
  if (mgr || (u.role === 'operations' && u.lead)) for (const o of R.operations) if (o._det_conflict) add(`detx:${o.code}`, 'العطلات', 'bad', `عطلة متسجلة بالأيام والساعات مع بعض: ${o.code}`, 'الحساب ماشي بالساعات وتجاهل الأيام. سجّل العطلة من جديد بطريقة واحدة.', '#/operations/' + o.code);
  if (['admin', 'executive', 'operations', 'data'].includes(u.role)) {
    for (const t of R.trucks) if (['منتهي', 'ينتهي قريباً'].includes(t.license_status) && t.status !== 'خارج الخدمة') add(`lic:${t.code}:${t.nearest_exp}`, 'التراخيص', t.license_status === 'منتهي' ? 'bad' : 'warn', `ترخيص شاحنة ${t.license_status}: ${t.code} (${t.head_plate})`, t.days_left < 0 ? `انتهى منذ ${-t.days_left} يوم (${t.nearest_exp})` : `باقي ${t.days_left} يوم (${t.nearest_exp})`, '#/trucks/' + t.code);
    // بند ٢ (قرار محمد عبر Main 2026-12-10): رخصة النقل البري للناقل — «غير مسجل» علامة ظاهرة لا مخفية، والقفل على تاريخ منتهٍ معروف فقط
    for (const p of R.parties) if (String(p.supplier_class || '') === 'عام') { const _ex = p.transport_license_exp ? String(p.transport_license_exp).slice(0, 10) : null; const _dl = _ex && /^\d{4}-\d{2}-\d{2}$/.test(_ex) ? dayDiff(_ex, today) : null; p.transport_license_state = _dl === null ? 'غير مسجل' : _dl < 0 ? 'منتهي' : _dl <= S.alert_days ? 'ينتهي قريباً' : 'ساري'; p.transport_license_days = _dl; if (p.transport_license_state !== 'ساري') add('cl:' + p.code + ':' + (_ex || 'none'), 'التراخيص', p.transport_license_state === 'منتهي' ? 'bad' : 'warn', 'رخصة نقل بري ' + p.transport_license_state + ': ' + p.code + ' (' + (p.name || '') + ')', _dl === null ? 'تاريخ انتهاء الرخصة غير مسجل — اطلبه من المورد' : _dl < 0 ? 'انتهت من ' + (-_dl) + ' يوم (' + _ex + ')' : 'باقي ' + _dl + ' يوم (' + _ex + ')', '#/parties/' + p.code); }
    for (const d of R.drivers) if (['منتهية', 'تنتهي قريباً'].includes(d.license_status) && d.status !== 'غير نشط') add(`dlic:${d.code}:${d.license_exp}`, 'التراخيص', d.license_status === 'منتهية' ? 'bad' : 'warn', `رخصة سائق ${d.license_status}: ${d.name}`, `تاريخ الانتهاء ${d.license_exp}`, '#/drivers/' + d.code, { phone: d.phone, name: d.name });
  }
  if (fin) for (const p of R.parties) { if (!String(p.type || _noteNoType(p)).startsWith('عميل') || !mineSales(p)) continue;
    for (const x of (p._cur ? p._cur.values() : [])) if (x.overdue > 0) add(`ovd:${p.code}:${x.cur}:${month}`, 'المستحقات', 'bad', `مستحقات متأخرة على ${p.name} (${x.cur})`, `المتأخر ${x.overdue.toLocaleString('en-US')} من رصيد ${x.balance.toLocaleString('en-US')} ${x.cur}`, '#/party/' + p.code, { phone: p.phone, name: p.name });   // إنذار التأخير سطر لكل عملة — لا رقم مجمّع (قرار المالك عبر Main ٢١:٢٦)
    if (p.credit_status === 'تجاوز الحد') add(`crd:${p.code}:${month}`, 'المستحقات', 'bad', `تجاوز حد الائتمان: ${p.name}`, `الرصيد ${p.balance.toLocaleString('en-US')} والحد ${N(p.credit_limit).toLocaleString('en-US')} جنيه`, '#/party/' + p.code); }
  // 2026-12-18 (بند ٣٧١): فرق العهدة صفر بعد التسوية الأسبوعية — أي عهدة على نقلة اتسوت في آخر ٧ أيام
  // ولسه مش معتمدة (أو مرفوضة/ملغاة) = فرق مش صفر لازم يتقفل قبل ما الأسبوع يقفل.
  if (M.FINANCE.includes(u.role) || mgr || require('./roles').roleIn(u, ['operations', 'ops_mgr'])) {
    const _cut = addDays(today, -7); const _byOp = new Map();
    for (const x of R.custody) { if (!x.operation || x._on) continue; const amt = N(x.amount); if (!(amt > 0)) continue;
      _byOp.set(x.operation, round2((_byOp.get(x.operation) || 0) + amt)); }
    for (const o of R.operations) {
      const st = String(o.settled_at || '').slice(0, 10); if (!st || st < _cut || st > today) continue;
      const v = _byOp.get(o.code); if (!(v > 0)) continue;
      add('custv:' + o.code, 'العهد', 'bad', `فرق عهدة مش صفر: النقلة ${o.code}`, `اتسوت في ${st} وفيه عهدة بقيمة ${v.toLocaleString('en-US')} لسه مش معتمدة أو ملغاة`, '#/operations/' + o.code);
    }
  }
  // CUSTODY-OPEN-ON-DELIVERED-OP (١ يناير ٢٠٢٧): التنبيه اللي فوق بيبص على العهد اللي **مش** سارية.
  //   الحالة المعاكسة كانت بتعدّي في السكوت: نقلة «تم التسليم» أو «مقفلة مالياً» وعهدتها **سارية**
  //   (اتعتمدت واتدفعت) — يعني العربية خلصت والعهدة لسه مفتوحة على النقلة. تنبيه للمالية والتشغيل،
  //   ومفيش أي تغيير في مبالغ أو قيود — قراءة ووسم بس.
  if (M.FINANCE.includes(u.role) || mgr || require('./roles').roleIn(u, ['operations', 'ops_mgr'])) {
    const _openByOp = new Map();
    for (const x of R.custody) { if (!x.operation || !x._on) continue; const amt = N(x.amount); if (!(amt > 0)) continue;
      _openByOp.set(x.operation, round2((_openByOp.get(x.operation) || 0) + amt)); }
    for (const o of R.operations) {
      if (!['تم التسليم', 'مقفلة مالياً'].includes(String(o.status || ''))) continue;
      const v = _openByOp.get(o.code); if (!(v > 0)) continue;
      add('custopen:' + o.code, 'العهد', 'bad', `عهدة سارية على نقلة خلصت: ${o.code}`,
        `حالتها «${o.status}» وفيه عهدة سارية بقيمة ${v.toLocaleString('en-US')} لسه مفتوحة على النقلة — تتقفل أو تتفسّر قبل ما الحساب يقفل`,
        '#/operations/' + o.code);
    }
  }
  // 2026-12-18 (بند ٣٥٣): فرق بين رقم القسم وخطته من غير تفسير مكتوب → تنبيه للقسم المسؤول وللإدارة.
  // الجدول dept_plans في meta.js (ملك وكيل النشر)؛ لو لسه مش موجود البند بيسكت — مفيش تعطيل لمسار شغال.
  if (mgr || require('./roles').roleIn(u, ['admin', 'executive', 'ops_mgr', 'acc_mgr'])) {
    let _plans = []; try { _plans = D.db.prepare('SELECT * FROM dept_plans').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:1069' }); _plans = []; }
    if (_plans.length) { const DP = require('./deptplan');
      // DEPT-PLAN-ALERT: تتبّع التفسير مش متثبّت ⇒ مفيش تنبيه كاذب
      // DEF-DEPT353 (١ يناير ٢٠٢٧): سطر const v كان ملزوق في آخر التعليق، فالـfor بقت من غير v
      //   وalerts() بترمي ReferenceError: v is not defined بعد ما الجداول تتبني — فتبان كأنها فشل بيانات.
      for (const r of DP.pending(_plans, D.db)) {
        const v = DP.variance(r.target, r.actual);
        add('dept:' + (r.month || '') + ':' + (r.department || '') + ':' + (r.metric || ''), 'خطط الأقسام', 'warn', `فرق مش مفسّر: ${r.department || ''} — ${r.metric || ''}`, `الخطة ${N(r.target)} والفعلي ${N(r.actual)} (فرق ${v.diff}) — القسم المسؤول يفسّر الفرق`, '#/dashboard'); } }
  }
  // 2026-12-18 (بند ٣٧٩): تقفيل الشهر في ٥ أيام عمل — أي شهر عدّى ٥ أيام عمل ولسه مفتوح يطلع للمالية.
  // عطلة الأسبوع في مصر الجمعة والسبت (٥ و٦ في getUTCDay).
  if (M.FINANCE.includes(u.role) || mgr) {
    const _locks = (() => { try { return new Set(D.db.prepare('SELECT month FROM period_locks').all().map((r) => r.month)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:1081' }); return new Set(); } })();
    const _wd = (a, b) => { let n = 0; for (let t = Date.parse(a + 'T00:00:00Z'); t < Date.parse(b + 'T00:00:00Z'); t += 86400000) { const d = new Date(t).getUTCDay(); if (d !== 5 && d !== 6) n++; } return n; };
    const _prevEnd = addDays(today.slice(0, 8) + '01', -1); const _pm = _prevEnd.slice(0, 7);
    if (!_locks.has(_pm)) {
      const _days = _wd(addDays(_prevEnd, 1), addDays(today, 1));
      if (_days > 5) add('lock:' + _pm, 'الإقفال', 'warn', `شهر ${_pm} لسه مفتوح بعد ${_days} يوم عمل`, 'المفروض يتقفل في ٥ أيام عمل — راجع التسوية البنكية والقيود المعلّقة', '#/ledger');
    }
  }
  // 2026-12-18 (بند ٣٧٨): سداد المورد في نفس أسبوع تحصيل العميل — نقلة العميل دفع فيها والمورد لسه مستحق
  // بعد ٧ أيام = تنبيه للمالية. الاستثناء لمسؤول مالي بسبب مسجل زي ما هو.
  if (M.FINANCE.includes(u.role) || mgr) {
    const _led = (R.ledger || []).filter((l) => l.operation && !l._void && String(l.void || '') !== 'نعم');
    const _cP = new Map(), _sP = new Map();
    for (const l of _led) { const d = String(l.date || '').slice(0, 10); if (!d) continue;
      if (l.type === 'تحصيل من عميل' && (!_cP.has(l.operation) || d < _cP.get(l.operation))) _cP.set(l.operation, d);
      if (l.type === 'سداد لمورد' && (!_sP.has(l.operation) || d < _sP.get(l.operation))) _sP.set(l.operation, d); }
    for (const [op, paidAt] of _cP) {
      if (_sP.has(op)) continue;
      const lag = dayDiff(today, paidAt); if (lag <= 7) continue;
      add('paylag:' + op, 'المستحقات', 'warn', `سداد مورد متأخر: النقلة ${op}`, `العميل دفع ${paidAt} — عدّى ${lag} يوم والمورد لسه مستحق · المفروض السداد في نفس أسبوع التحصيل`, '#/operations/' + op);
    }
  }
  // 2026-12-18 (بند ٣٦٠): دورة بيع ٢١ يوم — المرحلة المتوقعة بتتحدد من عمر العميل المحتمل،
  // وأي عميل متأخر عن مرحلته بيطلع تنبيه لصاحبه وللمبيعات. المراحل من lead_stages (meta.js:30).
  const STAGE_RANK = { 'جديدة': 0, 'تم التواصل': 1, 'اجتماع ومعاينة': 2, 'تم إرسال العرض': 3, 'قيد التفاوض': 4, 'تم الفوز': 5, 'مفقودة': 9 };
  if (['sales', 'sales_mgr', 'admin', 'executive'].includes(u.role)) for (const l of R.leads || []) {
    const st = String(l.stage || ''); if (M.CLOSED_STAGES.includes(st)) continue;
    if (u.role === 'sales' && !mineSales(l)) continue;
    const born = String(l.created_at || l.date || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(born)) continue;
    const age = dayDiff(today, born); if (!(age >= 1)) continue;   // يوم الإضافة نفسه مش متأخر — الزيارة مستحقة يوم ١
    const want = age <= 3 ? 1 : age <= 7 ? 3 : 4;   // يوم ١ زيارة · يوم ٣ عرض · يوم ٧ تنفيذ · يوم ١٤ مراجعة · يوم ٢١ عقد
    const have = STAGE_RANK[st]; if (have == null || have >= want) continue;
    const wantName = Object.keys(STAGE_RANK).find((k) => STAGE_RANK[k] === want) || '';
    add('cyc:' + l.code, 'دورة البيع', 'warn', `دورة بيع متأخرة: ${l.name} يوم ${age} من ٢١`, `المرحلة ${st} — المفروض ${wantName} (خطوة يوم ${want === 1 ? 1 : want === 3 ? 3 : 7} من الدورة)`, '#/leads/' + l.code, { phone: l.phone, name: l.name });
  }
  // 2026-12-18 (بند ٣٥٥): تقرير المالك — صفحة واحدة كل أحد: أرقام الأسبوع كلها في تنبيه واحد.
  if (['admin', 'executive'].includes(u.role) && new Date(today + 'T00:00:00Z').getUTCDay() === 0) {
    const from = addDays(today, -6); const wk = (d) => { const x = String(d || '').slice(0, 10); return x >= from && x <= today; };
    const del = R.operations.filter((o) => wk(o.delivery_date)).length;
    const col = (R.ledger || []).filter((l) => l.type === 'تحصيل من عميل' && !l._void && String(l.void || '') !== 'نعم' && wk(l.date) && (l.cur || BASE) === BASE).reduce((s, l) => s + N(l.payment), 0);
    const exp = (R.expenses || []).filter((x) => x.status === 'معتمد' && wk(x.decided_at || x.date)).reduce((s, x) => s + N(x.amount), 0);
    const late = R.parties.reduce((s, p) => s + [...(p._cur ? p._cur.values() : [])].filter((x) => x.overdue > 0).length, 0);
    add('owner:' + today, 'تقرير الأسبوع', 'info', `تقرير الأسبوع: ${del} نقلة اتسلمت`, `تحصيل ${col.toLocaleString('en-US')} ج · مصروف معتمد ${exp.toLocaleString('en-US')} ج · ${late} رصيد متأخر — الفترة ${from} ← ${today}`, '#/dashboard');
  }
  // 2026-12-18 (بند ٣٧٠ — قرار الأب: «مقفولة» = النقلة مقفلة مالياً): العهدة تتقفل في نفس يوم التسليم.
  // أي نقلة «تم التسليم» عدّى على تسليمها ٤٨ ساعة، وفيها عهدة معتمدة (مش ملغاة ومش مستنية اعتماد)،
  // والنقلة لسه مش «مقفلة مالياً» = عهدة مفتوحة → تصعيد لمدير التشغيل والمالية.
  if (mgr || require('./roles').roleIn(u, ['operations', 'ops_mgr']) || M.FINANCE.includes(u.role)) for (const o of R.operations) {
    if (o.status !== 'تم التسليم' || !o.delivery_date) continue;
    const open = dayDiff(today, o.delivery_date) - 2; if (open <= 0) continue;
    const cu = N(o.c_custody) + N(o.s_custody); if (!(cu > 0)) continue;
    add('cuopen:' + o.code, 'العهد', 'bad', `عهدة مفتوحة: النقلة ${o.code} اتسلمت من ${open} يوم والعهدة لسه مفتوحة`, `إجمالي العهدة ${cu.toLocaleString('en-US')} — التسليم ${o.delivery_date} · المفروض تتقفل في يوم التسليم`, '#/operations/' + o.code);
  }
  // 2026-12-18 (بند ٣٧٦): فاتورة لكل نقلة في ٤٨ ساعة من التسليم — تنبيه للمالية على النقلات المسلّمة
  // اللي عدّى عليها يومين من غير فاتورة صادرة (invoices.op_code، ومش ملغاة ومش تيست).
  if (M.FINANCE.includes(u.role)) {
    const invSet = (() => { try { return new Set(D.db.prepare("SELECT DISTINCT op_code FROM invoices WHERE op_code IS NOT NULL AND COALESCE(status,'') NOT IN ('ملغاة','مسودة') AND CAST(COALESCE(is_test,0) AS REAL)=0").all().map((r) => r.op_code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:1137' }); return new Set(); } })();
    for (const o of R.operations) {
      if (!['تم التسليم', 'مقفلة مالياً'].includes(o.status)) continue;
      if (!o.delivery_date) continue;
      const late = dayDiff(today, o.delivery_date) - 2;   // ٤٨ ساعة = يومين بعد تاريخ التسليم
      if (late <= 0) continue;
      if (invSet.has(o.code)) continue;
      add('inv48:' + o.code, 'الفواتير', 'bad', `فاتورة متأخرة: النقلة ${o.code} اتسلمت من ${late} يوم ومفيش فاتورة`, `${o.client_name || ''} — التسليم ${o.delivery_date} · المطلوب فاتورة خلال ٤٨ ساعة من التسليم`, '#/operations/' + o.code);
    }
  }
  if (M.FINANCE.includes(u.role)) for (const p of R.parties) { if (String(p.type || _noteNoType(p)).startsWith('عميل') || !p._cur) continue; for (const x of p._cur.values()) if (x.overdue > 0) add(`pay:${p.code}:${x.cur}:${month}`, 'المستحقات', 'warn', `مستحق متأخر للطرف ${p.name} (${x.cur})`, `المتأخر ${x.overdue.toLocaleString('en-US')} ${x.cur}`, '#/party/' + p.code); }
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
  if (u.role === 'admin') { try { const b = require('./backup').status(); if (b.late) add(`bk:${today}`, 'النظام', 'bad', 'النسخ الاحتياطي على جوجل درايف متوقف', `آخر نسخة اتحفظت من ${Math.round(b.hours / 24)} يوم. راجع السكريبت على حساب جوجل.`, '#/settings'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:1159' });} }
  const rank = { bad: 0, warn: 1, info: 2 }; out.sort((a, b) => rank[a.level] - rank[b.level]);
  const seen = new Set(D.db.prepare('SELECT key FROM alert_seen WHERE user_id=?').all(u.id).map(r => r.key));
  for (const a of out) a.seen = seen.has(a.key);
  return { items: out, unseen: out.filter(a => !a.seen).length };
}

// العطلة كما يراها طرف خارجي (عميل / مورد / سائق): الشرط دائماً، والأيام بعد الاعتماد فقط (السائق يرى حالتها)، والمبالغ لجانبه هو ولمن له صلاحية الحسابات
function detView(o, side, money, all) { if (!o.det_terms && !o.det_status) return null; const ok = !!o._det_on, cw = !!o._det_client_wait || o.det_status === M.DET_CNO, show = ok || cw || (all && !!o.det_status); const sup = side === 'supplier';
  const v = { terms: (sup ? o.det_terms_s : o.det_terms) || '', status: show ? o.det_status : '', load_days: show ? o.det_load_days ?? null : null, unload_days: show ? o.det_unload_days ?? null : null, load_hours: show ? o.det_load_hours ?? null : null, unload_hours: show ? o.det_unload_hours ?? null : null, nights: show ? o.det_nights ?? null : null, kind: o.det_kind_eff || null, client_decision: o.det_client || null, client_decision_at: o.det_client_at || null, days: show ? (sup ? o.det_days_s : o.det_days) : null };
  if (money && side) { v.rate = (side === 'client' ? o.c_det_rate : o.s_det_rate) ?? null; v.amount = ok ? (side === 'client' ? o.c_det : o.s_det) : null;
    const fx = side === 'client' ? (o._det_cx || []) : (o._det_sx || []); if (ok && fx.length) v.fx = fx;   // بنود العطلة بعملات أماكنها (غير عملة النقلة)
    if (cw && side === 'client') { v.proposed = o.det_amount_c; v.currency = o.det_hours_c_cur || curOf(o.c_cur); if (o.det_amount_c == null && o._det_gc && o._det_gc.length) v.proposed_lines = o._det_gc; v.needs_client = !!o._det_client_wait; } } return v; }

// PH-10-F06: تقرير أعمار المديونيات (0-30 / 31-60 / 61-90 / +90) لكل عميل — من كشف الحساب نفسه بمقاصة FIFO للدفعات على أقدم فاتورة
// UJ-AGING-INSTALL (2026-12-22): دمج الأقساط المتأخرة في سلال تقرير التقادم.
// القسط المتأخر بيدخل نفس السلال (0-30 / 31-60 / 61-90 / +90) على تاريخ استحقاقه،
// وبيتفصل في عمود installments لوحده عشان يبان إن المتأخر جزء منه أقساط مش فواتير نقل.
function mergeInstallmentAging(rows, overdue, opts) {
  const o = opts || {}; const today = String(o.today || todayISO()).slice(0, 10); const base = o.base || BASE;
  const par = o.par || new Map(); const filter = o.filter || null;
  const ageOf = (d) => { const t = new Date(String(d || today).slice(0, 10) + 'T00:00:00Z').getTime(), n = new Date(today + 'T00:00:00Z').getTime(); const x = Math.floor((n - t) / 86400000); return Number.isFinite(x) ? Math.max(0, x) : 0; };
  for (const x of (overdue || [])) {
    const left = N(x.left); if (!(left > 0)) continue;
    if (filter && Array.isArray(filter.parties) && !filter.parties.some((q) => q.code === x.party)) continue;
    const a = ageOf(x.due_date); const key = a <= 30 ? 'b0' : a <= 60 ? 'b30' : a <= 90 ? 'b60' : 'b90';
    let row = rows.find((r) => r.code === x.party && r.cur === base);
    if (!row) { const p = par.get(x.party) || {}; row = { code: x.party, name: p.name || x.party_name || x.party, phone: p.phone || '', cur: base, b0: 0, b30: 0, b60: 0, b90: 0, total: 0, fx_overdue: [], credit_limit: N(p.credit_limit) || 0, installments: 0 }; rows.push(row); }
    row[key] = round2(row[key] + left); row.total = round2(row.total + left); row.installments = round2((row.installments || 0) + left);
  }
  return rows;
}

function aging(Rin) {
  const c = computeAll(); const today = c.today; const rows = [];
  // UJ-AG-01: الأقساط المتأخرة من خطط التقسيط (installment_schedule) — رقم مستقل عن إجمالي الفواتير،
  // وممكن عميل يبقى عنده أقساط متأخرة وإجمالي فواتير صفر، فلازم يظهر مش يتخفي.
  const instMap = (() => {
    const m = new Map();
    try {
      const rs = D.db.prepare("SELECT p.customer AS customer, SUM(COALESCE(s.amount,0) + COALESCE(s.late_fee,0)) AS amt, COUNT(*) AS n FROM installment_schedule s JOIN installment_plans p ON p.code = s.plan WHERE s.paid_at IS NULL AND COALESCE(s.status,'') <> 'ملغي' AND COALESCE(p.status,'') = 'active' AND substr(s.due_date,1,10) < ? GROUP BY p.customer").all(String(today).slice(0, 10));
      for (const r of rs) if (r.customer) m.set(String(r.customer), { amt: round2(r.amt), n: N(r.n) });
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:1201' }); /* الجداول لسه ما اتعملتش */ }
    return m;
  })();
  const days = (d) => { const t = new Date(String(d || today).slice(0, 10) + 'T00:00:00Z').getTime(), n = new Date(today + 'T00:00:00Z').getTime(); const x = Math.floor((n - t) / 86400000); return Number.isFinite(x) ? Math.max(0, x) : 0; };
  for (const p of c.R.parties) {
    if (!String(p.type || _noteNoType(p)).startsWith('عميل')) continue;
    if (Rin && !Rin.parties.some(x => x.code === p.code)) continue;
    const st = statement(p.code, BASE);
    const fxo0 = [...(p._cur ? p._cur.values() : [])].filter(x => x.cur !== BASE && x.overdue > 0).map(x => ({ cur: x.cur, overdue: x.overdue }));
    const inst0 = instMap.get(String(p.code)) || null;
    if (!st || !st.lines || !st.lines.length) { if (!fxo0.length && !inst0) continue; rows.push({ code: p.code, name: p.name, phone: p.phone || '', cur: BASE, b0: 0, b30: 0, b60: 0, b90: 0, total: 0, fx_overdue: fxo0, credit_limit: N(p.credit_limit), credit_days: N(p.credit_days), sales_name: p.sales_name || '', over: false, installments: inst0 ? inst0.amt : 0, installments_count: inst0 ? inst0.n : 0 }); continue; }   // عميل متأخراته كلها بعملة أجنبية لازم يبان (قرار المالك عبر Main ٢١:٢٦)
    let paid = st.lines.reduce((s2, l) => s2 + N(l.payment), 0);
    const invs = st.lines.filter(l => N(l.invoice) > 0).map(l => ({ date: l.date || today, amt: N(l.invoice) })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const b = { b0: 0, b30: 0, b60: 0, b90: 0 };
    for (const iv of invs) { let amt = iv.amt; if (paid > 0) { const use = Math.min(paid, amt); paid -= use; amt -= use; } if (amt <= 0) continue; const a = days(iv.date); if (a <= 30) b.b0 += amt; else if (a <= 60) b.b30 += amt; else if (a <= 90) b.b60 += amt; else b.b90 += amt; }
    const total = round2(b.b0 + b.b30 + b.b60 + b.b90);
    const fxo = fxo0;   // متأخرات العملات الأجنبية في عمود منفصل — الترتيب يبقى على المتأخر بالجنيه (قرار المالك عبر Main ٢١:٢٦)
    const inst = instMap.get(String(p.code)) || null;
    if (total <= 0 && !fxo.length && !inst) continue;
    const lim = N(p.credit_limit);
    rows.push({ code: p.code, name: p.name, phone: p.phone || '', cur: st.currency, b0: round2(b.b0), b30: round2(b.b30), b60: round2(b.b60), b90: round2(b.b90), total, fx_overdue: fxo, credit_limit: lim, credit_days: N(p.credit_days), sales_name: p.sales_name || '', over: lim > 0 && total > lim, installments: inst ? inst.amt : 0, installments_count: inst ? inst.n : 0 });
  }
  // UJ-AGING-INSTALL (2026-12-22): الأقساط المتأخرة بتدخل تقرير التقادم بنفس السلال (وبتتفصل في عمود لوحدها)
  try { mergeInstallmentAging(rows, require('./debtplans').overdueAll(), { today, base: BASE, par: c.maps.par, filter: Rin }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'compute.js:1224' });}
  rows.sort((a, b) => b.total - a.total);
  const t = rows.reduce((a, r) => ({ b0: round2(a.b0 + r.b0), b30: round2(a.b30 + r.b30), b60: round2(a.b60 + r.b60), b90: round2(a.b90 + r.b90), total: round2(a.total + r.total), installments: round2((a.installments || 0) + (r.installments || 0)) }), { b0: 0, b30: 0, b60: 0, b90: 0, total: 0, installments: 0 });
  return { rows, totals: t, today, currency: BASE };
}

// 2026-12-11 (EX-000032): إجمالي المورد من صف خام. supplier_price ليس عمودًا في القاعدة — هو محسوب،
// فأي مكان يأخذ s_rate كإجمالي يطبع/يحسب سعر الوحدة. هذه المصدر الوحيد.
// 2026-12-11 (EX-000038): نفس أساس الكمية الذي يحسب به compute.js — مرجع واحد للاثنين.
function calcQty(row) {
  const basis = calcBasis(row);
  const qAct = N(row.tons) > 0 ? N(row.tons) : null, qPlan = N(row.qty_plan) > 0 ? N(row.qty_plan) : null;
  const status = !basis ? '' : qAct == null ? M.QTY_NONE : (row.qty_review || M.QTY_OK);
  const ok = basis && status === M.QTY_OK;
  const qty = !row.calc ? (qPlan ?? 1) : !basis ? 1 : ok ? qAct : (qPlan ?? 1);
  return { qty, qtyS: row.calc && row.s_calc === M.CALC_LUMP ? 1 : qty };
}

function supplierTotal(row) {
  if (!row) return null;
  if (row.supplier_price != null && row.supplier_price !== '') return +row.supplier_price;
  if (blank(row.s_rate)) return null;
  const n = (x) => (x == null || x === '' ? 0 : +x);
  const { qtyS } = calcQty(row);
  return round2(qtyS * +row.s_rate + n(row.s_overnight) + n(row.s_det) + n(row.s_road));
}

function clientTotal(row) {
  if (!row) return null;
  if (row.client_price != null && row.client_price !== '') return +row.client_price;
  if (blank(row.c_rate)) return null;
  const n = (x) => (x == null || x === '' ? 0 : +x);
  const { qty } = calcQty(row);
  return round2(qty * +row.c_rate + n(row.c_overnight) + n(row.c_det) + n(row.c_road));
}

// ١ يناير ٢٠٢٧ (قرار main): تقرير «نقلات تحت التكلفة» — الباقي طلع سالب ⇒ العمولة null والخسارة موجبة.
//   المصدر الوحيد `below_cost_loss` على النقلة (clientprice) — مفيش حساب تاني هنا.
function belowCostTrips() {
  const c = computeAll();
  const out = [];
  for (const o of (c.R.operations || [])) {
    if (o._due === false) continue;
    const loss = N(o.below_cost_loss) > 0;
    // OWNER_BELOW_RECORDED_PRICE (قرار main ١ يناير ٢٠٢٧): على M-436 المالك = الباقي، فممكن يطلع أقل من
    //   سعره المسجّل من غير ما مكسب ديزل يبقى سالب. الحالة دي **سبب تاني منفصل** في التقرير — تقرير بس،
    //   مفيش منع (المنع قرار محمد لسه معلّق). الفرق بيتسجّل في owner_gap.
    const sup = o.supplier_price != null ? N(o.supplier_price) : null;
    const own = o.truck_take != null ? N(o.truck_take) : (o.cost_budget != null ? N(o.cost_budget) : null);
    const ownerGap = (sup > 0 && own != null && own < sup) ? round2(sup - own) : 0;
    if (!loss && !(ownerGap > 0)) continue;
    // severity (أمر main ١ يناير ٢٠٢٧): الفرق ≥ ١٪ من قيمة العميل ⇒ BLOCKER، أقل ⇒ INFO. مفيش حد بيخفي صف.
    const _amt = loss ? N(o.below_cost_loss) : ownerGap;
    const _base = N(o.client_price) || 0;
    const severity = (_base > 0 && _amt >= _base * 0.01) ? 'BLOCKER' : 'INFO';
    out.push({
      code: o.code, date: o.start_date, client: o.client, client_name: o.client_name || "",
      client_price: o.client_price != null ? N(o.client_price) : null,
      supplier_price: sup,
      below_cost_loss: N(o.below_cost_loss) || 0,
      reason: loss ? "DIESEL_BELOW_COST" : "OWNER_BELOW_RECORDED_PRICE",
      owner_share: own, owner_gap: ownerGap, severity: severity,
      commission_amt: o.commission_amt == null ? null : N(o.commission_amt),
      currency: o.c_cur || BASE,
    });
  }
  return out;
}

// cacheStats محتاجها health.js (CACHE-REBUILD-COUNTER) — فرع الفلوس شالها من التصدير، رجّعناها.
module.exports = { belowCostTrips, cacheStats, priceDivergences, creditNoteLedgerRows, creditNotesSkipped,  clientTotal, supplierTotal, calcQty, LOAD_KIND, POD_KIND, pendingItems, pendingMsg, detHours, detHoursCalc, detHoursRec, parseProf, aging, dropTest, TEST_FLAG, BASE, curOf, isPeriodic, addMonths, rentNext, calcBasis, calcUnit, calcTerms, calcView, detView, detTerms, detDays, detHas, dayTxt, computeAll, statement, dashboard, alerts, todayISO, N, blank, round2, mul, classOf, FLEX_CLASSES, POD_KIND, ST, FIN_OP, ACTIVE, CU_WAIT, CU_NO , periodRows, mergeInstallmentAging};
