'use strict';
// عروض أسعار الموردين: الشركة تطلب سعر من أكتر من مورد على طلب عميل، كل مورد يرد من تطبيقه (أو الموظف يسجّل رده)، والإدارة تقارن وتختار.
//   المورد لا يرى اسم العميل ولا سعر العميل ولا عروض الموردين التانيين. العميل لا يرى عروض الموردين.
//   الأسعار تظهر لمن يرى الماليات فقط. الاختيار (قبول عرض) لمدير النظام والمدير التنفيذي والحسابات.
//   لا حذف: الطلب يُلغى بسبب، وكل سعر بعته المورد محفوظ في سجله.
//   النشر للموردين: الطلب يذهب لكل الموردين الذين عندهم شاحنات معتمدة. كل مورد يوافق بسعره، والعميل يرى العروض في تطبيقه
//   بسعر العميل = سعر المورد + عمولة ديزل (نسبة من الإعدادات، وتتغير على الطلب)، ويقبل أو يرفض. المورد يقدر ينسحب خلال مهلة
//   قصيرة بعد القبول (15 دقيقة افتراضياً)، والشركة والعميل بيتبلّغوا.
//   من يرى ماذا: أسعار الموردين للإدارة والحسابات والأوبريشن. أسعار العملاء للإدارة والحسابات والسيلز. الهامش للإدارة والحسابات.
//   GET  /api/quotes                         لوحة المتابعة: الطلبات المفتوحة + أداء الموردين في الرد
//   GET  /api/quotes?offer=<code>            عروض طلب واحد مع المقارنة
//   GET  /api/quotes/candidates?offer=<code> الموردين المتاحين للطلب
//   GET  /api/quotes/count                   ما ينتظر إجراء (ردود محتاجة قرار + طلبات فات ميعادها)
//   POST /api/quotes                         { offer, suppliers:[..], hours, note }
//   POST /api/quotes/close                   { offer }   إنهاء المقارنة: الذي رد ولم يُختر = غير مختار، والذي لم يرد بعد = ملغى
//   POST /api/quotes/<code>/reply            { price, basis, trucks, available_date, note, via } | { decline:true, note }
//   POST /api/quotes/<code>/accept|reopen|cancel|remind
//   المورد من تطبيقه: POST /api/portal/quotes/<code>   (نفس حقول reply)
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const AP = require('./approve'); const PL = require('./pricelog'); const NT = require('./notify'); const LG = require('./licgate');

const ST = { wait: 'بانتظار الرد', replied: 'تم الرد', declined: 'اعتذر', accepted: 'مقبول', lost: 'غير مختار', void: 'ملغى', withdrawn: 'انسحب المورد', lapse: 'انتهى ميعاد التأكيد' };
const OPEN = [ST.wait, ST.replied, ST.declined];                 // رد المورد لا يزال ممكنًا أن يتغير
const PRICED = [ST.replied, ST.accepted, ST.lost];               // فيها سعر يدخل المقارنة
const BASIS = ['للنقلة', 'للطن', 'للبالتة'];
const VIA = ['تطبيق المورد', 'واتساب', 'أخرى'];   // UJ-PRICE-21 (2026-12-22): «مكالمة» اتشالت — تسجيل الرد الهاتفي من المسارات
// فصل الأقسام: عروض أسعار الموردين شغل قسم التشغيل. الأوبريشن يطلب ويسجّل، ومدير التشغيل (أو الإدارة العليا) يقرر
const REQUESTERS = ['admin', 'executive', 'sales', 'operations'];   // UJ-PRICE-09/10/12 (قرار محمد ٢٢ ديسمبر — أ): المبيعات كمان تجهّز وتنشر طلبات عروض الموردين
const canDecide = (u) => M.MANAGERS.includes(u.role) || (u.role === 'operations' && !!u.lead);
const ENTER = ['admin', 'executive', 'operations'];   // UJ-PRICE-09/10/12 (أ): المبيعات تشوف وتجهّز بس — تسجيل رد المورد للأدمن والتنفيذي والتشغيل (قرار محمد)              // يسجّل رد المورد الذي جاءه على الواتساب أو بطريقة تانية (مفيش رد هاتفي — UJ-PRICE-21)
const seeS = (u) => M.FINANCE.includes(u.role) || u.role === 'operations';   // أسعار الموردين
const seeC = (u) => M.FINANCE.includes(u.role) || u.role === 'sales';        // أسعار العملاء
const seeAll = (u) => M.FINANCE.includes(u.role);                            // الاتنين والهامش
const READERS = ['admin', 'executive', 'sales', 'operations'];   // UJ-PRICE-09/10/12 (قرار محمد ٢٢ ديسمبر — أ): التشغيل رجع يشوف ويجهّز. البوابة والعميل ممنوعين.
const COVERED = 'اكتمل العدد المطلوب';
const MAX_PUBLISH = 300;
const OFFER_CLOSED = ['مرفوض', 'ملغي'];
const MAX_PER_OFFER = 30;
const who = (u) => u.name || u.username;
const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const norm = (s) => String(s || '').trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
// UJ-PRICE-09: مطابقة نوع الشاحنة متسامحة — الطلب بيتكتب بكلام طبيعي («تريلا») وقايمة العربية مفصّلة («تريلا ستارة»).
// بعد norm: يساوي، أو واحد جوه التاني في أي اتجاه. عربية أو طلب بلا نوع = مش تعارض (بيانات ناقصة مش رفض).
const typeMatch = (a, b) => { const x = norm(a), y = norm(b); if (!x || !y) return true; return x === y || x.indexOf(y) >= 0 || y.indexOf(x) >= 0; };
const money = (v) => { if (v === '' || v === null || v === undefined) return NaN; const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '')); return Number.isFinite(n) ? r2(n) : NaN; };
const all = () => D.db.prepare('SELECT * FROM supplier_quotes ORDER BY id').all();
const byOffer = (code) => D.db.prepare('SELECT * FROM supplier_quotes WHERE offer=? ORDER BY id').all(code);
const one = (code) => D.db.prepare('SELECT * FROM supplier_quotes WHERE code=?').get(code);
const isLate = (q, now) => q.status === ST.wait && !!q.deadline && q.deadline < (now || D.now());
// انتهاء صلاحية العرض: آخر ميعاد للرد (deadline) أو صلاحية السعر (valid_until). العرض المنتهي ما يتقبلش من العميل
const expired = (q, now) => !!q && ((!!q.deadline && String(q.deadline) < (now || D.now())) || (!!q.valid_until && String(q.valid_until).slice(0, 10) < K.todayISO()));
const hoursBetween = (a, b) => (a && b) ? Math.max(0, (Date.parse(b) - Date.parse(a)) / 3600000) : null;
const hist = (q) => { try { return JSON.parse(q.history || '[]') || []; } catch { return []; } };
// السعر مقابل الشاحنة الواحدة (للمقارنة): عرض بالطن × حمولة الطلب
const perTruck = (q, of_) => q.price == null ? null : q.basis === 'للطن' ? (of_ && +of_.tons > 0 ? r2(q.price * +of_.tons) : null) : q.price;
// عمولة ديزل: نسبة الطلب لو متحددة، وإلا نسبة الإعدادات. سعر العميل للشاحنة = سعر المورد للشاحنة × (1 + العمولة) مقرّب لأعلى جنيه.
const commOf = (f) => { const v = f ? f.quote_commission : null; if (v != null && v !== '' && +v >= 0) return +v; return M.quoteMarkup(D.getSettings()); };
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد ٢٢ ديسمبر، تصحيح تراجع): الافتراضي ١٥ دقيقة. القيمة ٠ في الإعدادات
// معناها «مهلة صفر» = القبول بيعدّي والإلغاء مقفول فورًا، وده مش القرار — ٠/فاضي/غير صالح ⇒ ١٥.
const cancelMinutes = () => { const m = +D.getSettings().quote_cancel_minutes; return m > 0 && m <= 1440 ? m : 15; };
const sameCur = (f) => K.curOf(f && f.currency) === K.curOf(f && f.s_currency);   // عملة العميل = عملة المورد
// CLIENT103 (قرار محمد ٢ يناير ٢٠٢٧ عبر main، 12:11 ص — «زي المحرك»): سعر العميل على العروض
//   بيتحسب بنفس محرك الفلوس (moneyrule.build) — مفيش مضاعف تاني في العروض. نفس سعر المورد
//   على المسارين بيطلع نفس سعر العميل بالقرش، والتوزيع (مالك/وكيل/تأمين/ديزل) من نفس الدالة.
// PRICE-NO-FALLBACK (DEF-079 · ٢ يناير ٢٠٢٧): مفيش سعر احتياطي.
//   قبل كده: فشل المحرك كان بيتلقّط في catch، وبيرجع سعر بالصيغة v × (1 + commOf) — أعلى ٧٪ من الصح —
//   وبيتبعت للعميل ويتحفظ كسعر مقبول. دلوقتي: المحرك يرفض ⇒ مفيش سعر (null) + سبب محفوظ،
//   والمسارات اللي لازم فيها سعر (قبول العرض · تفاوض العميل) بترفض برسالة صريحة.
let _priceErr = null;
const priceError = () => _priceErr;
const clientPrice = (q, f) => {
  _priceErr = null;
  if (q.client_price != null && [ST.accepted, ST.withdrawn].includes(q.status)) return q.client_price;
  if (!sameCur(f)) return null;
  const v = perTruck(q, f);
  if (v == null) return null;
  let b = null;
  try { b = require('./moneyrule').build(v, {}); }
  catch (e) {
    _priceErr = { code: e.code || 'RATE_NOT_SET', key: e.key || null,
      message: 'السعر مش جاهز — نسبة ناقصة أو غير صالحة في الإعدادات (' + (e.key || e.code || 'غير معروف') + '). سجّلها الأول.' };
    return null;
  }
  if (!b || !b.ok) {
    _priceErr = { code: (b && b.code) || 'PRICE_NOT_READY', message: 'السعر مش جاهز — ' + ((b && b.message) || 'المحرك رفض الحساب') };
    return null;
  }
  return r2(b.client_price);
};
// مسار لازم فيه سعر: يرمي برسالة صريحة بدل ما يكمل برقم مخترع
const requireClientPrice = (q, f) => {
  const p = clientPrice(q, f);
  if (p != null) return p;
  const err = new Error((_priceErr && _priceErr.message) || 'السعر مش جاهز — مفيش سعر محسوب للعرض');
  err.status = 400; err.code = (_priceErr && _priceErr.code) || 'PRICE_NOT_READY'; err.key = (_priceErr && _priceErr.key) || null;
  throw err;
};
const need = (f) => +f.trucks_needed > 0 ? +f.trucks_needed : 1;
const isConfirmed = (q) => !!q && q.status === ST.accepted && (!!q.confirm_at || (!q.cancel_until && !!q.accepted_at));   // قرار المالك 2026-12-06: المقبول غير ملزم إلا بتأكيد المورد. الصفوف القديمة (قُبلت نهائيًا قبل التغيير) تبقى محسوبة
const taken = (rows) => rows.filter(q => isConfirmed(q)).reduce((a, q) => a + (+q.take || +q.trucks || 1), 0);
// ---- الإشعارات (داخل التطبيق + الموبايل). من غير أسعار في إشعارات الموظفين، حتى يرى من يوصله الإشعار في الشاشة المسموح له فقط ----
const routeTxt = (f) => { const T = require('./notifytext'); return (T.placeName(f && f.from_place) || '؟') + ' ← ' + (T.placeName(f && f.to_place) || '؟'); };
const loadTxt = (f) => [f.cargo, +f.tons > 0 ? f.tons + ' طن' : '', need(f) > 1 ? need(f) + ' شاحنة' : ''].filter(Boolean).join(' • ');
const egp = (v, f) => Number(v).toLocaleString('en-US') + ' ' + K.curOf(f && f.currency), egpS = (v, f) => Number(v).toLocaleString('en-US') + ' ' + K.curOf(f && f.s_currency);   // المبلغ بعملة حساب العميل / المورد في الطلب
const toSupplier = (code, n) => NT.safe(() => NT.notify(NT.party(code, 'quote'), Object.assign({ url: '/supplier/#/quotes' }, n)));
const toClient = (f, n) => NT.safe(() => NT.notify(NT.party(f.client, 'offers'), Object.assign({ url: '/client/#/offers', type: 'offers' }, n)));
const toStaff = (roles, f, n, exceptUser) => NT.safe(() => NT.notify(NT.staff(roles).filter(id => !exceptUser || id !== exceptUser.id), Object.assign({ url: '/staff/#/offers/' + encodeURIComponent(f.code) }, n)));
const set = (code, patch) => { const ks = Object.keys(patch); D.db.prepare(`UPDATE supplier_quotes SET ${ks.map(k => `"${k}"=?`).join(',')} WHERE code=?`).run(...ks.map(k => patch[k]), code); D.bump(); };

function view(q, c, u, now) {
  const sp = c.maps.par.get(q.supplier), of_ = c.maps.off.get(q.offer);
  const r = { code: q.code, offer: q.offer, supplier: q.supplier, supplier_name: sp ? sp.name : q.supplier, supplier_phone: sp ? sp.phone || '' : '', status: q.status, late: isLate(q, now), deadline: q.deadline || null, requested_at: q.requested_at, requested_name: q.requested_name || '', note_out: q.note_out || '', reminders: q.reminders || 0, reminded_at: q.reminded_at || null, seen_at: q.seen_at || null,
    replied_at: q.replied_at || null, updated_at: q.updated_at || null, via: q.via || '', response_hours: q.replied_at ? r2(hoursBetween(q.requested_at, q.replied_at)) : null, trucks: q.trucks ?? null, available_date: q.available_date || null, note: q.note || '', rounds: q.rounds || 0, decided_by: q.decided_by || '', decided_at: q.decided_at || null, decision_note: q.decision_note || '' };
  Object.assign(r, { via_accept: q.accepted_via || '', accepted_at: q.accepted_at || null, cancel_until: q.cancel_until || null, can_withdraw: q.status === ST.accepted && !!q.cancel_until && q.cancel_until > now, take: q.take ?? null, withdrawn_at: q.withdrawn_at || null, status_key: (() => { try { return require('./statuskeys').keyOf(q.status) || null; } catch (e) { return null; } })(), withdraw_note: q.withdraw_note || '', client_notified_at: q.client_notified_at || null, client_notified_by: q.client_notified_by || '' });
  if (seeS(u)) { r.price = q.price ?? null; r.basis = q.basis || null; r.per_truck = perTruck(q, of_); r.history = hist(q); r.target = q.target ?? null; r.target_at = q.target_at || null; r.agreed = !!q.agreed; }
  if (seeC(u)) r.client_price = q.price == null ? null : clientPrice(q, of_);
  return r;
}
const supHead = (f) => Object.assign(offerHead(f, null), { det_terms: f.det_terms_s || '', det_rate_s: f.det_rate_s ?? null });   // رسالة الطلب للمورد: الشرط وسعر يوم العطلة للمورد
const offerHead = (f, u) => { const o = { code: f.code, from_place: f.from_place || '', to_place: f.to_place || '', cargo: f.cargo || '', tons: f.tons ?? null, trucks_needed: f.trucks_needed ?? null, status: f.status, client_name: f.client_name || '', date: f.date, market: f.market === 'نعم', det_terms: f.det_terms || '', calc: f.calc || '', calc_terms: f.calc_terms || '', unit: f.unit || 'طن', unit_review: f.unit_review ? true : false   /* 2026-12-13: الوحدة مع السعر في العرض */, currency: K.curOf(f.currency), s_currency: K.curOf(f.s_currency) }; if (u && seeC(u)) { o.price = f.price ?? null; o.unit_price = f.unit_price ?? null; o.commission = commOf(f); o.det_rate = f.det_rate ?? null; } if (u && seeS(u)) { o.det_rate_s = f.det_rate_s ?? null; o.det_terms_s = f.det_terms_s || ''; } return o; };

// UJ-RP-5: متوسط زمن الرد — من وقت وصول الاستفسار للمورد (requested_at) لوقت ردّه (replied_at).
// الرقم محسوب من البيانات نفسها: صفوف supplier_quotes اللي عليها replied_at. مفيش رقم مكتوب في الكود،
// والطلبات اللي لسه مستنية رد بتتعدّ لوحدها (pending) ومش بتدخل في المتوسط.
function responseHoursOf(rows) {
  const out = [];
  for (const q of rows || []) { if (!q || !q.replied_at) continue; const h = hoursBetween(q.requested_at, q.replied_at); if (h != null && Number.isFinite(h)) out.push(h); }
  return out;
}
const avgHours = (a) => (a && a.length ? r2(a.reduce((x, y) => x + y, 0) / a.length) : null);
function responseStats(rowsArg, nowIso) {
  const rows = rowsArg || all();
  const h = responseHoursOf(rows);
  const sorted = h.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = !sorted.length ? null : r2(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
  const now = Date.parse(nowIso || D.now()); const from30 = now - 30 * 86400000;
  const h30 = responseHoursOf(rows.filter(q => q && q.replied_at && Date.parse(q.replied_at) >= from30));
  const byCh = new Map();
  for (const q of rows) { if (!q || !q.replied_at) continue; const hh = hoursBetween(q.requested_at, q.replied_at); if (hh == null) continue; const k = String(q.via || 'غير مسجّل').slice(0, 30); (byCh.get(k) || byCh.set(k, []).get(k)).push(hh); }
  return {
    answered: h.length,
    avg_hours: avgHours(h),
    median_hours: median,
    avg_hours_30d: avgHours(h30),
    fastest_hours: h.length ? r2(Math.min(...h)) : null,
    slowest_hours: h.length ? r2(Math.max(...h)) : null,
    pending: rows.filter(q => q && !q.replied_at && q.status === ST.wait).length,
    by_channel: [...byCh.entries()].map(([via, a]) => ({ via, answered: a.length, avg_hours: avgHours(a) })).sort((x, y) => y.answered - x.answered),
    rule: 'متوسط زمن الرد = من وقت إرسال طلب السعر للمورد (requested_at) لوقت ردّه أو اعتذاره (replied_at). الطلبات اللي لسه ما اتردش عليها بتظهر في «مستني رد» ومش بتدخل في المتوسط.'
  };
}
function summary(rows, of_, u, now) {
  const live = rows.filter(q => q.status !== ST.void); const priced = live.filter(q => PRICED.includes(q.status) && q.price != null); const acc = live.filter(q => q.status === ST.accepted); const market = !!of_ && of_.market === 'نعم';
  const s = { asked: live.length, replied: priced.length, waiting: live.filter(q => q.status === ST.wait).length, late: live.filter(q => isLate(q, now)).length, declined: live.filter(q => q.status === ST.declined).length, accepted: acc.length, accepted_trucks: taken(live), needed: of_ ? need(of_) : 1, market,
    withdrawn: live.filter(q => q.status === ST.withdrawn).length, to_notify: live.filter(q => q.status === ST.withdrawn && !q.client_notified_at).length,
    to_decide: !market && live.some(q => q.status === ST.replied) && !acc.length, with_client: market && live.some(q => q.status === ST.replied) && taken(live) < (of_ ? need(of_) : 1) };
  const wavg = (xs) => { const n = xs.reduce((a, x) => a + x.w, 0); return n ? r2(xs.reduce((a, x) => a + x.v * x.w, 0) / n) : null; };
  const cmp = priced.map(q => ({ q, v: perTruck(q, of_), cv: clientPrice(q, of_), w: +q.take || +q.trucks || 1 })).filter(x => x.v != null).sort((a, b) => a.v - b.v); const ca = cmp.filter(x => x.q.status === ST.accepted);
  // UJ-DEP-11 (2026-12-21): الأقل والأعلى والمتوسط من مكان واحد — الحساب في quotecmp.js (ملف نقي متست)
  const CMP = require('./quotecmp').compare(cmp.map(x => x.v));
  if (seeS(u)) { s.lowest = CMP.lowest; s.lowest_quote = cmp.length ? cmp[0].q.code : null; s.highest = CMP.highest; s.average = CMP.average; s.median = CMP.median; s.spread_pct = CMP.spread_pct; s.priced_count = CMP.n; s.chosen = wavg(ca.map(x => ({ v: x.v, w: x.w }))); }
  if (seeC(u)) { s.lowest_client = cmp.length ? cmp[0].cv : null; s.chosen_client = wavg(ca.map(x => ({ v: x.cv, w: x.w }))); s.client_price = of_ && of_.price != null ? of_.price : null; s.commission = commOf(of_); if (!s.lowest_quote && cmp.length) s.lowest_quote = cmp[0].q.code; }
  if (seeAll(u)) { const cost = s.chosen ?? s.lowest; const sell = s.client_price ?? s.chosen_client ?? s.lowest_client; s.margin = cost != null && sell != null ? r2(sell - cost) : null; s.margin_pct = s.margin != null && sell > 0 ? r2(s.margin / sell) : null; }
  s.response = responseStats(rows);
  return s;
}

// أداء كل مورد في الرد على طلبات الأسعار (للمتابعة)
function supplierStats(rows, c, fin, now) {   // fin: يرى أسعار الموردين
  const byOf = new Map(); for (const q of rows) (byOf.get(q.offer) || byOf.set(q.offer, []).get(q.offer)).push(q);
  const low = new Map(); for (const [code, qs] of byOf) { const of_ = c.maps.off.get(code); const v = qs.filter(q => PRICED.includes(q.status)).map(q => perTruck(q, of_)).filter(x => x != null); if (v.length >= 2) low.set(code, Math.min(...v)); }
  const m = new Map();
  for (const q of rows) { if (q.status === ST.void && !q.replied_at) continue; const sp = c.maps.par.get(q.supplier);
    const s = m.get(q.supplier) || m.set(q.supplier, { supplier: q.supplier, name: sp ? sp.name : q.supplier, asked: 0, replied: 0, declined: 0, waiting: 0, no_reply: 0, won: 0, withdrew: 0, _h: [], _d: [] }).get(q.supplier);
    s.asked++; const gave = q.price != null && q.status !== ST.declined;
    if (q.status === ST.declined) s.declined++; else if (gave) s.replied++; else if (q.status === ST.wait && !isLate(q, now)) s.waiting++; else s.no_reply++;
    if (q.status === ST.accepted) s.won++; if (q.status === ST.withdrawn) s.withdrew++; if (q.replied_at) s._h.push(hoursBetween(q.requested_at, q.replied_at));
    if (gave && low.has(q.offer)) { const v = perTruck(q, c.maps.off.get(q.offer)); if (v != null) s._d.push(v / low.get(q.offer) - 1); } }
  return [...m.values()].map(s => { const due = s.asked - s.waiting; const _sp = c.maps.par.get(s.supplier); const o = { supplier: s.supplier, name: s.name, rating: (_sp && _sp.power != null ? _sp.power : null), rating_label: (_sp && _sp.power_label) || '', asked: s.asked, replied: s.replied, declined: s.declined, waiting: s.waiting, no_reply: s.no_reply, won: s.won, withdrew: s.withdrew, response_rate: due > 0 ? r2((s.replied + s.declined) / due) : null, avg_hours: s._h.length ? r2(s._h.reduce((a, x) => a + x, 0) / s._h.length) : null };
    if (fin) o.above_lowest = s._d.length ? r2(s._d.reduce((a, x) => a + x, 0) / s._d.length) : null; return o; }).sort((a, b) => b.asked - a.asked || ((b.rating == null ? -1 : b.rating) - (a.rating == null ? -1 : a.rating)) || a.name.localeCompare(b.name));   // DEF-196: الترتيب بين المتساويين بالتقييم
}

function board(u, showAll, arch) {   // arch: يعرض الطلبات المؤرشفة بس
  const c = K.computeAll(); const rows = all(); const now = D.now(); const byOf = new Map(); for (const q of rows) (byOf.get(q.offer) || byOf.set(q.offer, []).get(q.offer)).push(q);
  const list = []; const ar = new Set(D.db.prepare("SELECT ref_code c FROM archived WHERE ref_e='offers'").all().map(x => x.c)); let archN = 0;   // الطلب المؤرشف لا يظهر في القائمة، ويُرى من زرار الأرشيف
  for (const [code, qs] of byOf) { const of_ = c.maps.off.get(code); if (!of_ || !require('./scope').see('offers', of_, u, c)) continue; if (ar.has(code)) archN++; if (ar.has(code) !== !!arch) continue; const s = summary(qs, of_, u, now); const active = qs.some(q => [ST.wait, ST.replied].includes(q.status)) || s.to_notify > 0; if (!active && !showAll && !arch) continue;
    const waits = qs.filter(q => q.status === ST.wait && q.deadline).map(q => q.deadline).sort();
    list.push(Object.assign(offerHead(of_, u), { active, first_at: qs[0].requested_at, last_at: qs.reduce((a, q) => (q.updated_at || q.requested_at) > a ? (q.updated_at || q.requested_at) : a, ''), next_deadline: waits[0] || null, s })); }
  list.sort((a, b) => (b.active - a.active) || (b.s.to_notify - a.s.to_notify) || (b.s.late - a.s.late) || (b.s.to_decide - a.s.to_decide) || (b.last_at || '').localeCompare(a.last_at || ''));
  const act = list.filter(x => x.active);
  return { can: can(u), arch_count: archN, response: responseStats(rows), offers: list.slice(0, 200), suppliers: supplierStats(rows, c, seeS(u), now), totals: { open: act.length, waiting: act.reduce((a, x) => a + x.s.waiting, 0), late: act.reduce((a, x) => a + x.s.late, 0), to_decide: act.filter(x => x.s.to_decide).length, with_client: act.filter(x => x.s.with_client).length, to_notify: act.reduce((a, x) => a + x.s.to_notify, 0) } };
}
const can = (u) => ({ request: REQUESTERS.includes(u.role), sprices: seeS(u), cprices: seeC(u), all: seeAll(u), enter: ENTER.includes(u.role), decide: canDecide(u), reopen: M.MANAGERS.includes(u.role), notify: READERS.includes(u.role) });
function count(u) { if (!READERS.includes(u.role)) return 0; const now = D.now(); const mk = new Set(D.db.prepare("SELECT code FROM offers WHERE 1=1" + D.noTest('offers') + " AND market='نعم'").all().map(r => r.code)); const ar = new Set(D.db.prepare("SELECT ref_code c FROM archived WHERE ref_e='offers'").all().map(x => x.c)); const byOf = new Map(); for (const q of D.db.prepare('SELECT offer,status,deadline,client_notified_at FROM supplier_quotes WHERE status IN (?,?,?,?)').all(ST.wait, ST.replied, ST.accepted, ST.withdrawn)) if (!ar.has(q.offer)) (byOf.get(q.offer) || byOf.set(q.offer, []).get(q.offer)).push(q);
  const SCq = require('./scope'); const cq = K.computeAll(); let n = 0; for (const [code, qs] of byOf) { if (!SCq.see('offers', cq.maps.off.get(code), u, cq)) continue; const dec = !mk.has(code) && qs.some(q => q.status === ST.replied) && !qs.some(q => q.status === ST.accepted); if (dec || qs.some(q => isLate(q, now)) || qs.some(q => q.status === ST.withdrawn && !q.client_notified_at)) n++; } return n; }

// 2026-12-29 (قرار محمد ٣:١٢ م): عروض الموردين بقت قبل اعتماد الإدارة. الترتيب الجديد:
//   تسعير ← عروض موردين ← اعتماد الإدارة ← عرض للعميل ← موافقة العميل ← نقلة ← بوليصة ← فاتورة.
//   البوابة دي بتفتح لمسارات الموردين بس (candidates + طلب/نشر العروض) بـ needApproval=false.
//   حارس العميل مايتغيّرش: forClient + مسارات بوابة العميل + منع التحرك في app.js ما زالوا على الاعتماد.
function offerOrThrow(c, code, bad, nf, needApproval = true) { const f = c.maps.off.get(code); if (!f) throw nf('الطلب غير موجود'); if (needApproval && !AP.isApproved(f)) throw bad(`الطلب ${f.code} ما زال ينتظر موافقة الإدارة`); if (OFFER_CLOSED.includes(f.status)) throw bad(`الطلب ${f.code} ${f.status} ولا يقبل عروض أسعار`); return f; }
const okSupplier = (sp) => !!sp && sp.type === 'مورد' && AP.isApproved(sp) && sp.status !== 'غير نشط';

function candidates(code, u, bad, nf) {
  const c = K.computeAll(); const f = offerOrThrow(c, code, bad, nf, false); const now = D.now(); const rows = all(); const mine = new Map(rows.filter(q => q.offer === code && q.status !== ST.void).map(q => [q.supplier, q.status]));
  const stats = new Map(supplierStats(rows, c, false, now).map(s => [s.supplier, s])); const from = norm(f.from_place), to = norm(f.to_place);
  const acc = new Set(D.db.prepare("SELECT party FROM users WHERE role='portal' AND active=1 AND party IS NOT NULL").all().map(r => r.party));
  const busy = new Set(c.R.operations.filter(o => ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status)).map(o => o.truck));
  const reqTons = K.N(f.tons);
  const reqType = norm(f.truck_type || '');   // UJ-PRICE-09 (قرار محمد ١٩ ديسمبر): التأهيل بيتقاس بنوع الشاحنة المطلوب على الطلب كمان، مش بالحمولة بس
  const out = c.R.parties.filter(okSupplier).map(sp => {
    const trucks = c.R.trucks.filter(t => t.supplier === sp.code && AP.isApproved(t) && !['في صيانة', 'خارج الخدمة'].includes(t.status));
    const free = trucks.filter(t => !busy.has(t.code) && t.license_status !== 'منتهي');
    const matched = free.filter(t => !reqTons || !K.N(t.tons) || K.N(t.tons) >= reqTons);
    // UJ-PRICE-09: المؤهلون حسب نوع الشاحنة — عربية بلا نوع مسجّل ما تتقصّاش (بيانات ناقصة مش رفض)،
    // لكن عربية نوعها مختلف عن المطلوب ما تدخلش القايمة المؤهلة.
    const typeOk = reqType ? free.filter(t => typeMatch(t.type, reqType)) : free;
    const typeUnknown = reqType ? free.filter(t => !norm(t.type)).length : 0;   // عربيات بنوع غير مسجّل — بتتعدّ وتتعرض، مش بتتشال
    const matchedType = matched.filter(t => typeOk.indexOf(t) >= 0);
    const ops = c.R.operations.filter(o => o.supplier === sp.code && o.status !== 'ملغاة');
    const same = ops.filter(o => norm(o.from_place) === from && norm(o.to_place) === to).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
    const addr = norm(sp.address || '');
    const prox = !!(from && addr && (addr.includes(from) || from.includes(addr)));
    const st = stats.get(sp.code);
    const cg = LG.carrier(sp);   // بند 526: رخصة النقل البري للناقل — نفس بوابة licgate اللي بتقفل النقلة
    const r = { code: sp.code, name: sp.name, phone: sp.phone || '', address: sp.address || '', power: sp.power ?? 0, rating: (sp.power == null ? null : sp.power), rating_label: sp.power_label || '', prox, trucks: trucks.length, trucks_free: free.length, matched_trucks: matched.length, type_trucks: typeOk.length, matched_trucks_type: matchedType.length, trucks_type_unknown: typeUnknown, truck_types: [...new Set(trucks.map(t => t.type).filter(Boolean))].slice(0, 4), trips: ops.length, route_trips: same.length, has_account: acc.has(sp.code), asked: mine.get(sp.code) || null, response_rate: st ? st.response_rate : null, avg_hours: st ? st.avg_hours : null, carrier_state: cg.state, carrier_days: cg.days ?? null, carrier_blocked: !cg.ok, carrier_why: cg.why || null };
    if (seeS(u) && same.length && same[0].supplier_price != null) r.last_route = { total: same[0].supplier_price, date: same[0].start_date }; return r; });
  // DEF-196 (قرار محمد ٣١ ديسمبر): التقييم عامل ترتيب بس — الأعلى يظهر الأول بعد التوفّر، ومفيش استبعاد تحت حد.
  out.sort((a, b) => (a.carrier_blocked - b.carrier_blocked) || (!!a.asked - !!b.asked) || ((b.matched_trucks_type > 0) - (a.matched_trucks_type > 0)) || ((b.matched_trucks > 0) - (a.matched_trucks > 0)) || ((b.rating == null ? -1 : b.rating) - (a.rating == null ? -1 : a.rating)) || ((b.prox ? 1 : 0) - (a.prox ? 1 : 0)) || ((b.power || 0) - (a.power || 0)) || (b.route_trips - a.route_trips) || (b.trucks_free - a.trucks_free) || (b.trips - a.trips) || a.name.localeCompare(b.name));
  return { offer: offerHead(f, u), suppliers: out, max: MAX_PER_OFFER, publishable: out.filter(x => !x.asked && x.trucks > 0 && !x.carrier_blocked).length, publishable_typed: out.filter(x => !x.asked && x.trucks > 0 && x.type_trucks > 0 && !x.carrier_blocked).length, type_unknown: out.filter(x => !x.asked && x.trucks > 0 && !x.carrier_blocked).reduce((n, x) => n + (+x.trucks_type_unknown || 0), 0), carrier_blocked: out.filter(x => x.carrier_blocked).length };
}

// رد المورد: سعر أو اعتذار. يُستخدم من تطبيق المورد ومن الموظف الذي يسجّل الرد بالنيابة عنه.
// 2026-12-21 (تدقيق): النداء في telegrambot.js كان لدالة مش موجودة → رد المورد على تليجرام بيرمي
function openAsksFor(code) {
  const sup = String(code || '').trim(); if (!sup) return [];
  const now = D.now();
  const rows = D.db.prepare('SELECT * FROM supplier_quotes WHERE supplier=? ORDER BY id DESC LIMIT 80').all(sup);
  return rows.filter(q => OPEN.includes(q.status) && !isLate(q, now));
}
function applyReply(q, b, c, by, via, bad, opt = {}) {   // opt.agreed: المورد قبل السعر المعروض عليه. opt.actor: الموظف الذي سجّل الرد
  if (!OPEN.includes(q.status)) throw bad(q.status === ST.void ? 'طلب عرض السعر هذا أُلغي' : 'تم البت في عرض السعر هذا ولا يُعدل');
  const f = c.maps.off.get(q.offer); if (!f || OFFER_CLOSED.includes(f.status)) throw bad('الطلب اتقفل ولا يقبل عروض أسعار');
  const now = D.now(); const note = String(b.note || '').trim().slice(0, 300);
  const spn = (c.maps.par.get(q.supplier) || {}).name || q.supplier;
  if (b.decline === true) { D.tx(() => { set(q.code, { status: ST.declined, note: note || null, replied_at: q.replied_at || now, updated_at: now, replied_by: by, via, agreed: 0 }); D.audit(by, 'quote_decline', 'offers', q.offer, { quote: q.code, supplier: q.supplier, via, note: note || undefined }); });
    if (!opt.actor) toStaff(REQUESTERS, f, { title: 'مورد رفض طلب العرض', body: `${spn} • ${f.code} ${routeTxt(f)}${note ? ' • ' + note : ''}`, tag: q.code });
    try { require('./followups').closeQuote(q.code, 'رد المورد: اعتذار عن الطلب'); } catch (e) {}
    return { ok: true, status: ST.declined }; }
  const price = money(b.price); if (!(price > 0)) throw bad('اكتب السعر رقم أكبر من صفر'); if (price > 1e8) throw bad('السعر غير منطقي');
  const basis = b.basis == null || b.basis === '' ? BASIS[0] : String(b.basis); if (!BASIS.includes(basis)) throw bad('السعر يكون للنقلة أو للطن أو للبالتة');
  if (basis === 'للطن' && !(+f.tons > 0)) throw bad('الحمولة غير محددة في الطلب. اكتب السعر للنقلة كلها.');
  let trucks = b.trucks == null || b.trucks === '' ? (+f.trucks_needed || 1) : Number(String(b.trucks).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); if (!Number.isInteger(trucks) || trucks < 1 || trucks > 200) throw bad('عدد الشاحنات رقم صحيح من 1 إلى 200');
  const av = b.available_date ? String(b.available_date).slice(0, 10) : null; if (av && (!/^\d{4}-\d{2}-\d{2}$/.test(av) || Number.isNaN(Date.parse(av)))) throw bad('تاريخ التوفر غير صحيح');
  const vu = b.valid_until ? String(b.valid_until).slice(0, 10) : (q.valid_until || null); if (vu && (!/^\d{4}-\d{2}-\d{2}$/.test(vu) || Number.isNaN(Date.parse(vu)))) throw bad('تاريخ صلاحية العرض غير صحيح');
  const h = hist(q); h.push({ price, basis, trucks, at: now, by, via }); if (h.length > 30) h.splice(0, h.length - 30);
  D.tx(() => { set(q.code, { status: ST.replied, price, basis, trucks, available_date: av, valid_until: vu, client_counter: null, counter_at: null, note: note || null, replied_at: q.replied_at || now, updated_at: now, replied_by: by, via, rounds: (q.rounds || 0) + 1, history: JSON.stringify(h), agreed: opt.agreed ? 1 : 0 }); PL.add(PL.SUP, 'عرض مورد', f, { party: q.supplier, price, basis, trucks, via, by, ref: q.code }); D.audit(by, 'quote_reply', 'offers', q.offer, { quote: q.code, supplier: q.supplier, price, basis, trucks, via }); });
  if (!opt.actor) toStaff(REQUESTERS, f, { title: opt.agreed ? 'مورد قبل السعر المعروض' : q.price != null ? 'مورد عدّل سعره' : 'مورد بعت سعره', body: `${spn} • ${f.code} ${routeTxt(f)}`, tag: q.code });
  try { require('./followups').closeQuote(q.code, 'رد المورد بسعر ' + price); } catch (e) {}
  if (f.market === 'نعم') { const cp = clientPrice(Object.assign({}, q, { status: ST.replied, price, basis, client_price: null }), f); if (cp == null) { toStaff(REQUESTERS, f, { title: 'السعر مش جاهز — العرض ماتبعتش للعميل', body: `${routeTxt(f)} • ${(priceError() || {}).message || 'نسبة ناقصة في الإعدادات'}` }); } else toClient(f, { title: 'وصلك عرض سعر على طلبك', body: `${routeTxt(f)}: ${egp(cp, f)} للشاحنة. افتح التطبيق واختار.`, tag: 'offer-' + f.code + '-new-' + q.code }); }
  return { ok: true, status: ST.replied };
}

// ---------- القبول والانسحاب ----------
// قبول عرض (من العميل في تطبيقه أو من الشركة). بيثبّت سعر العميل والعمولة وقت القبول، وبيدّي المورد مهلة قصيرة ينسحب فيها.
function doAccept(q, f, rows, by, via, note) {
  // UJ-DEP-17 (أمر main 2026-12-28): البوابة عند حدّ العملية نفسها — أي مسار بينادي doAccept (عميل/موظف/تشغيل)
  // لازم يمر على موافقة سعر العميل الأول، وقبل أي كتابة على العرض أو النقلات. اللي في db.update بيفضل شبكة أمان.
  require('./priceapprove').requireApproved(f);
  const now = D.now(); const left = Math.max(1, need(f) - taken(rows)); const take = Math.min(+q.trucks || 1, left); const cp = requireClientPrice(Object.assign({}, q, { client_price: null }), f); const mins = cancelMinutes();
  set(q.code, { status: ST.accepted, decided_by: by, decided_at: now, decision_note: note || null, accepted_at: now, accepted_via: via, client_price: cp, commission_pct: commOf(f), take, confirm_at: null, confirm_by: null, cancel_until: mins > 0 ? new Date(Date.now() + mins * 60000).toISOString() : null, withdrawn_at: null, withdraw_note: null, client_notified_at: null, client_notified_by: null });
  toSupplier(q.supplier, { title: 'عرضك اتقبل مبدئيًا — أكّد التنفيذ', body: `${routeTxt(f)} • ${take} شاحنة.${mins > 0 ? ` أكّد التنفيذ خلال ${mins} دقيقة من تطبيقك. لو ما أكدتش، العرض ينتهي ميعاد تأكيده ومش ملزم لأي طرف.` : ' أكّد التنفيذ من تطبيقك.'}`, tag: q.code });
  // 2675 GATE-INSIDE-DB-UPDATE (٢٨ ديسمبر): السحب على النقلات المفتوحة **مايتمّش قبل بوابة سعر العميل**.
  // كان السحب بيحصل جوه doAccept قبل أي بوابة — فأي مسار قبول (العميل/الشركة) كان بيكتب أسعار على النقلات
  // وسعر العميل لسه مش مؤكَّد كتابةً. البوابة (`pricegate.acceptBlocked`) بتقيس `offers.price_confirmed_at`.
  // القبول نفسه مايتغيّرش (العميل يختار عرضه عادي) — اللي بيتقفل هو **ترحيل الأسعار للنقلات**.
  let _pg = { ok: true, why: 'GATE_OFF' };
  try { _pg = require('./pricegate').acceptBlocked(f, (typeof D.getSettings === 'function' ? (D.getSettings() || {}) : {})); } catch (e) { _pg = { ok: false, why: 'GATE_ERROR' }; }
  if (!_pg.ok) { try { D.audit(by, 'quote_accept_pull_blocked', 'offers', q.offer, { quote: q.code, why: _pg.why }); } catch (e) { } }
  // 2026-12-11 (EX-000040): السحب لحظة القبول — النقلات المفتوحة على نفس العرض والمورد بتاخد سعر عرض المورد المقبول فورًا، والخانات الفاضية بس
  try {
    if (!_pg.ok) throw Object.assign(new Error('PULL_BLOCKED'), { _skip: true });
    const opsQ = D.db.prepare("SELECT * FROM operations WHERE offer=? AND supplier_snap=? AND status<>'ملغاة'").all(q.offer, q.supplier);
    for (const o of opsQ) {
      const rt = opRates(f, Object.assign({}, q, { status: ST.accepted, client_price: cp }), o.calc, o.qty_plan);
      const patch = {};
      if (rt.s_rate != null && (o.s_rate == null || o.s_rate === '')) patch.s_rate = rt.s_rate;
      if (rt.s_lump && !o.s_calc) patch.s_calc = M.CALC_LUMP;
      if (rt.c_rate != null && (o.c_rate == null || o.c_rate === '')) patch.c_rate = rt.c_rate;
      if (Object.keys(patch).length) { D.update('operations', o.code, patch, by); D.audit(by, 'quote_accept_pull', 'operations', o.code, { quote: q.code, patch }); }
    }
  } catch (e) { if (!(e && e._skip)) { try { console.error('[accept-pull]', e && e.message); } catch (_) {} } }
  return { client_price: cp, take, covered: taken(rows) + take >= need(f) };
}
// العدد المطلوب اكتمل: باقي العروض المفتوحة تتقفل (وبترجع تتفتح لو المورد المقبول انسحب)
function confirmQuote(q, f, by) {   // قرار المالك 2026-12-06: التأكيد الصريح من المورد هو الذي يجعل العرض ملزمًا
  if (!q || q.status !== ST.accepted) throw new Error('التأكيد للعرض المقبول بس');
  if (q.confirm_at) return { ok: true, already: true };
  const now = D.now(); set(q.code, { confirm_at: now, confirm_by: by || 'المورد' }); D.audit(by || 'المورد', 'quote_confirm', 'offers', q.offer, { quote: q.code, supplier: q.supplier });
  try { const cl = f && f.client ? toClient(f, { title: 'المورد أكّد عرضك', body: routeTxt(f) + ': العرض اتأكد وماشي.', tag: 'offer-' + (f ? f.code : '') + '-ok' }) : null; } catch (e) {}
  return { ok: true, confirmed_at: now };
}
function lapseDue(by) {   // العروض المقبولة التي مضت مهلة التأكيد من غير تأكيد المورد: تنتهي، لا تلزم، ولا جزاء على المورد
  const now = D.now(); const due = D.db.prepare("SELECT * FROM supplier_quotes WHERE status=? AND confirm_at IS NULL AND cancel_until IS NOT NULL AND cancel_until<=?").all(ST.accepted, now);
  if (!due.length) return { lapsed: 0, offers: [] };
  const offs = new Set();
  for (const q of due) { set(q.code, { status: ST.lapse, decision_note: 'انتهى ميعاد التأكيد من غير تأكيد المورد', lapsed_at: now }); D.audit(by || 'النظام', 'quote_lapse', 'offers', q.offer, { quote: q.code, supplier: q.supplier }); offs.add(q.offer);
    try { const f = D.getRow('offers', q.offer); if (f) toClient(f, { title: 'انتهى ميعاد التأكيد', body: routeTxt(f) + ': المورد ما أكّدش العرض في المهلة، فالعرض انتهى ومش ملزم. اختار عرض تاني.', tag: 'offer-' + f.code + '-expired' }); } catch (e) {}
    try { toSupplier(q.supplier, { title: 'انتهى ميعاد تأكيد العرض', body: 'العرض الذي قُبل مبدئيًا انتهى موعده بدون تأكيد. ولا التزام عليك.', tag: q.code }); } catch (e) {} }
  for (const code of offs) { try { const c = K.computeAll(); const f = c.maps.off.get(code); if (f) syncOffer(f, c, by || 'system', 'النظام', 'انتهاء ميعاد تأكيد المورد'); } catch (e) {} }
  return { lapsed: due.length, offers: [...offs] };
}
// 2026-12-07: تنبيه للعميل قبل ما مهلة تأكيد المورد تخلص — مرة واحدة لكل عرض (البند 7)
function remindDue() {
  const now = Date.now(); const iso = new Date(now).toISOString(); let n = 0; let rows = [];
  try { rows = D.db.prepare("SELECT * FROM supplier_quotes WHERE status=? AND confirm_at IS NULL AND cancel_until IS NOT NULL AND client_remind_at IS NULL").all(ST.accepted); } catch (e) { return 0; }
  for (const q of rows) {
    const left = (Date.parse(q.cancel_until) - now) / 60000;
    if (!(left > 0 && left <= 5)) continue;
    set(q.code, { client_remind_at: iso });
    // 2653: نفس التنبيه بيدخل جرس العميل بنوع «عرض بيخلص» ورابط صفحة الطلب
    try { const f0 = D.getRow('offers', q.offer); if (f0 && f0.client) require('./notifbell').quoteExpiring({ code: f0.code, client: f0.client, days_left: 0 }); } catch (e) {}
    try { const f = D.getRow('offers', q.offer); if (f) toClient(f, { title: 'فاضل وقت قليل على تأكيد العرض', body: routeTxt(f) + ': فاضل ' + Math.max(1, Math.round(left)) + ' انتظر: المورد لم يؤكد العرض بعد. وإن لم يؤكده في المهلة ينتهي العرض ولا يكون ملزمًا.', tag: 'offer-' + f.code + '-due' }); } catch (e) {}
    n++;
  }
  return n;
}
let _remindTimer = null;
function start() {   // تشغيل دوري كل دقيقة — مرة واحدة بس في العملية
  if (_remindTimer) return _remindTimer;
  _remindTimer = setInterval(() => { try { remindDue(); } catch (e) {} try { lapseDue(); } catch (e) {} try { supplierRemindDue(); } catch (e) {} try { require('./followups').syncQuotes(); } catch (e) {} }, 60000);   // 2026-12-09: انتهاء مهلة التأكيد أيضًا على المؤقّت، لا فقط وقت نشاط المستخدم   // 2026-12-09: انتهاء مهلة التأكيد أيضًا على المؤقّت، لا فقط وقت نشاط المستخدم — حتى يخرج إشعار العميل في وقته
  if (_remindTimer.unref) _remindTimer.unref();
  return _remindTimer;
}

// 3217 (P40): تنبيه للمزود قبل ما ميعاد الرد يخلص — مرة واحدة لكل عرض، والفشل مايمنعش أي حاجة.
// اللي كان: تنبيهات المزود كلها بعد الحدث (اتقبل/انتهى/اقترح العميل سعر) — مفيش تنبيه قبله.
const SUPPLIER_REMIND_HOURS = 4;
function supplierRemindDue() {
  try {
    if (!D.db.prepare('PRAGMA table_info(supplier_quotes)').all().some((c) => c.name === 'supplier_remind_at')) {
      D.db.exec('ALTER TABLE supplier_quotes ADD COLUMN supplier_remind_at TEXT');
    }
  } catch (e) { }
  const nowMs = Date.now(); let n = 0;
  let rows = [];
  try {
    rows = D.db.prepare("SELECT * FROM supplier_quotes WHERE status IN (?,?) AND deadline IS NOT NULL AND supplier_remind_at IS NULL AND COALESCE(agreed,0)=0").all(ST.wait, ST.replied);
  } catch (e) { return { reminded: 0 }; }
  for (const q of rows) {
    const leftH = (Date.parse(q.deadline) - nowMs) / 3600000;
    if (!(leftH > 0 && leftH <= SUPPLIER_REMIND_HOURS)) continue;
    try { set(q.code, { supplier_remind_at: new Date(nowMs).toISOString() }); } catch (e) { continue; }
    try { const f = D.getRow('offers', q.offer); if (f) toSupplier(q.supplier, { title: 'فاضل وقت قليل على الرد على طلب العرض', body: routeTxt(f) + ': باقي أقل من ' + Math.max(1, Math.round(leftH)) + ' ساعة على ميعاد الرد. ابعت سعرك أو اعتذر من شاشة العروض.', tag: 'qsremind-' + q.code }); } catch (e) { }
    n++;
  }
  return { reminded: n };
}

// QUOTE-DECISION-CHANGE-LEAVES-TWO-ACCEPTED (٣١ ديسمبر ٢٠٢٦): لما التغطية تكتمل، أي عرض تاني **مقبول**
// بيتلغى قبوله بصف مسجّل (revoked_reason + مين + إمتى) — مش بيفضل «مقبول» جنب العرض المختار.
// السبب مكتوب في decision_note، ومفيش إلغاء من غير سبب.
function revokeOtherAccepted(offer, keepCode, by) {
  try { const cols = D.db.prepare('PRAGMA table_info(supplier_quotes)').all().map((c) => c.name);
    for (const c of ['revoked_reason', 'revoked_by', 'revoked_at']) if (!cols.includes(c)) D.db.exec('ALTER TABLE supplier_quotes ADD COLUMN ' + c + ' TEXT');
  } catch (e) { }
  const now = D.now(); let n = 0;
  for (const x of byOffer(offer)) {
    if (x.code === keepCode) continue;
    if (x.status !== ST.accepted) continue;
    set(x.code, { status: ST.lost, decided_by: by, decided_at: now, decision_note: 'اتلغى قبوله — تم اختيار عرض تاني على نفس النقلة', revoked_reason: 'اختيار عرض تاني', revoked_by: by, revoked_at: now });
    n++;
    try { const f = D.getRow('offers', offer); if (f) toSupplier(x.supplier, { title: 'تم إلغاء قبول عرضك', body: routeTxt(f) + ': تم اختيار عرض تاني على نفس النقلة. لو عندك اعتراض كلّم التشغيل.', tag: 'qrevoke-' + x.code }); } catch (e) { }
    try { D.audit(by || 'system', 'quote_accept_revoked', 'offers', offer, { quote: x.code, supplier: x.supplier, reason: 'اختيار عرض تاني' }); } catch (e) { }
  }
  return n;
}

function closeRest(offer, by) { const now = D.now(); let n = 0; const f = D.getRow('offers', offer); for (const x of byOffer(offer)) { if (x.status === ST.replied) { set(x.code, { status: ST.lost, decided_by: by, decided_at: now, decision_note: COVERED }); n++; toSupplier(x.supplier, { title: 'لم يتم اختيار عرضك', body: `${routeTxt(f)}: العدد المطلوب اكتمل من عروض تانية.`, tag: x.code }); } else if (x.status === ST.wait || x.status === ST.declined) { set(x.code, { status: ST.void, decided_by: by, decided_at: now, decision_note: COVERED }); n++; } } return n; }
function reopenRest(offer) { for (const x of byOffer(offer)) { if (x.decision_note !== COVERED) continue; if (x.status === ST.lost) set(x.code, { status: ST.replied, decided_by: null, decided_at: null, decision_note: null }); else if (x.status === ST.void) set(x.code, { status: x.price != null ? ST.replied : ST.wait, decided_by: null, decided_at: null, decision_note: null }); } }
// سعر الطلب بعد اختيار العميل = متوسط أسعار العروض المقبولة (موزون بعدد الشاحنات)، ويتسجل في سجل التفاوض
function syncOffer(f, c, by, byName, reason) {
  const acc = byOffer(f.code).filter(q => isConfirmed(q) && q.accepted_via === 'العميل' && q.client_price != null); const hasOps = c.R.operations.some(o => o.offer === f.code && o.status !== 'ملغاة'); const patch = {};
  if (acc.length) { const n = acc.reduce((a, q) => a + (+q.take || 1), 0); const price = r2(acc.reduce((a, q) => a + q.client_price * (+q.take || 1), 0) / n); if (price !== f.price) { patch.price = price; D.db.prepare('INSERT INTO offer_prices(offer,price,side,channel,reason,final,by,by_name,at) VALUES(?,?,?,?,?,?,?,?,?)').run(f.code, price, 'عرض ديزل', 'تطبيق العميل', reason, 1, by, byName, D.now()); }
  D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
    if (taken(byOffer(f.code)) >= need(f) && f.status !== 'تم الاتفاق') patch.status = 'تم الاتفاق'; }
  else if (f.status === 'تم الاتفاق' && !hasOps && f.market === 'نعم') patch.status = 'قيد التسعير';
  // 2026-12-25 (قرار محمد ٦:٤٥ م — الاختيار أ): عرض المورد المعتمد بيورّث اعتماده للعرض
  // قبل أي انتقال لـ«تم الاتفاق» جاي من اختيار العميل.
  if (patch.status === 'تم الاتفاق') { try { require('./priceapprove').ensureInherited(f.code); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'quotes.js:syncOffer-inherit' }); } catch (x) {} } }
  if (Object.keys(patch).length) D.update('offers', f.code, patch, by);
}

// ---------- تطبيق المورد ----------
const S_STATE = { [ST.wait]: 'مطلوب ردّك', [ST.replied]: 'تم إرسال عرضك', [ST.declined]: 'اعتذرت عن الطلب', [ST.accepted]: 'تم قبول عرضك', [ST.lost]: 'لم يتم اختيار عرضك', [ST.void]: 'أُلغي الطلب', [ST.withdrawn]: 'انسحبت من العرض' };
// PH-19-F09: العروض المنشورة (السوق المفتوح) تظهر لكل مورد معتمد وقت دخوله، حتى لو سُجل بعد النشر. يُعمل له صف طلب سعر مرة واحدة لكل عرض مفتوح.
function joinMarket(c, code) {
  const sp = c.maps.par.get(code); if (!okSupplier(sp)) return; if (!LG.carrier(sp).ok) return;   // بند 526: ناقل رخصة نقله منتهية مايتفتحلوش طلبات في السوق المفتوح
  const now = D.now();
  const mine = new Set(D.db.prepare('SELECT offer FROM supplier_quotes WHERE supplier=?').all(code).map(r => r.offer));
  for (const f of c.R.offers || []) { if (f.market !== 'نعم' || mine.has(f.code) || OFFER_CLOSED.includes(f.status) || !sameCur(f)) continue;   // 2026-12-29 (قرار محمد): السوق المفتوح بيفتح قبل اعتماد الإدارة — العميل لسه مايشوفش غير بعد الاعتماد
    if (!String(f.from_place || '').trim() || !String(f.to_place || '').trim()) continue; if (need(f) <= taken(byOffer(f.code))) continue;
    const id = Number(D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,note_out,deadline,requested_by,requested_name,requested_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run('SQ-tmp-' + now + '-' + code, f.code, code, ST.wait, null, new Date(Date.now() + 24 * 3600000).toISOString(), 'system', 'نشر مفتوح', now, now).lastInsertRowid);
    D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
    D.db.prepare('UPDATE supplier_quotes SET code=? WHERE id=?').run('SPQ-' + String(id).padStart(4, '0'), id); D.audit('system', 'quote_market_join', 'offers', f.code, { supplier: code });
    D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
  }
}
function forSupplier(c, code, markSeen) {
  try { joinMarket(c, code); } catch (e) { console.error('joinMarket', e.message); }
  const now = D.now(); const rows = D.db.prepare('SELECT * FROM supplier_quotes WHERE supplier=? ORDER BY id DESC LIMIT 80').all(code);
  if (markSeen && rows.some(q => !q.seen_at && q.status === ST.wait)) D.db.prepare('UPDATE supplier_quotes SET seen_at=? WHERE supplier=? AND seen_at IS NULL AND status=?').run(now, code, ST.wait);
  D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
  return rows.filter(q => q.status !== ST.void || q.replied_at).map(q => { const f = c.maps.off.get(q.offer) || {}; const open = OPEN.includes(q.status) && !OFFER_CLOSED.includes(f.status);
    return { code: q.code, currency: K.curOf(f.s_currency), state: S_STATE[q.status] || q.status, status: q.status, open, late: isLate(q, now), requested_at: q.requested_at, deadline: q.deadline || null, from_place: f.from_place || '', to_place: f.to_place || '', cargo: f.cargo || '', tons: f.tons ?? null, trucks_needed: f.trucks_needed ?? null, note_out: q.note_out || '', det: f.det_terms_s ? { terms: f.det_terms_s, rate: f.det_rate_s ?? null } : null, calc: f.calc_terms ? { terms: f.calc_terms } : null,
      target: open && q.target > 0 ? q.target : null, agreed: !!q.agreed, price: q.price ?? null, basis: q.basis || null, trucks: q.trucks ?? null, take: q.status === ST.accepted ? q.take ?? null : null, available_date: q.available_date || null, valid_until: q.valid_until || null, client_counter: q.client_counter ?? null, counter_at: q.counter_at || null, can_agree: q.status === ST.replied && q.client_counter > 0, note: q.note || '', replied_at: q.replied_at || null, accepted_at: q.accepted_at || null, cancel_until: q.status === ST.accepted ? q.cancel_until || null : null, can_withdraw: q.status === ST.accepted && !!q.cancel_until && q.cancel_until > now }; });
}
function portalReply(ctx, x, code, b) {
  const { u, bad, forbid, nf } = ctx; if (!x.perms.quote) throw forbid('حسابك مالوش صلاحية الرد على طلبات الأسعار. كلّم الشخص المفوَّض في مؤسستك.');
  const q = one(code); if (!q || q.supplier !== x.p.code) throw nf('طلب عرض السعر غير موجود');
  // 2026-12-19 (بند 16): المورد يقدر يأكّد عرضه المقبول من مساره.
  if (b && b.confirm === true) {
    if (q.status !== ST.accepted) throw bad('التأكيد للعرض المقبول بس');
    const f0 = x.c.maps.off.get(q.offer) || null;
    const r0 = confirmQuote(q, f0, u.username);
    return { ok: true, confirmed_at: r0.confirmed_at || q.confirm_at || null, already: !!r0.already };
  }
  if (b.cancel === true) return withdraw(q, x.c, u, String(b.note || '').trim().slice(0, 300), bad);
  //   طلب فات موعده أو اعتذر عنه المورد: لا سعر جديد ولا تعديل — لا من الشاشة ولا من الـAPI
  if (b.decline !== true) { if (isLate(q, D.now())) throw bad('فات ميعاد الرد على الطلب ده، فمش هينفع تبعت أو تعدّل سعر. كلّم الشركة.'); if (q.status === ST.declined) throw bad('لقد اعتذرت عن هذا الطلب بالفعل، فلا يمكنك إرسال سعر عليه. تواصل مع الشركة إن أردت الرجوع.'); }
  if (b.agree_client === true) { if (!(q.client_counter > 0)) throw bad('لا سعر مقترح من العميل على هذا العرض.'); const sp2 = supplierPriceFor(q, x.c.maps.off.get(q.offer), q.client_counter); if (sp2 == null) throw bad('لا نستطيع حساب سعرك من اقتراح العميل. تواصل مع الشركة.'); return applyReply(q, { price: sp2, basis: q.basis || BASIS[0], trucks: q.trucks, available_date: q.available_date, valid_until: q.valid_until, note: 'قبلت سعر العميل' }, x.c, u.username, VIA[0], bad, { agreed: false }); }   // المورد قبل سعر العميل
  if (b.accept === true) { if (!(q.target > 0)) throw bad('لا سعر معروض عليك في هذا الطلب. أرسل سعرك.'); return applyReply(q, { price: q.target, basis: BASIS[0], trucks: b.trucks, available_date: b.available_date, note: b.note }, x.c, u.username, VIA[0], bad, { agreed: true }); }   // المورد قبل السعر المعروض
  return applyReply(q, b, x.c, u.username, VIA[0], bad);
}
// المورد ينسحب من عرض مقبول خلال المهلة. العروض التي أُقفلت بسبب اكتمال العدد ترجع، والشركة والعميل يُبلَّغان.
function withdraw(q, c, u, note, bad) {
  const now = D.now(); if (q.status !== ST.accepted) throw bad('الانسحاب لعرض مقبول فقط');
  if (!q.cancel_until || q.cancel_until <= now) throw bad(`مهلة الإلغاء (${cancelMinutes()} دقيقة بعد القبول) انتهت. العرض بقى ملزم، كلّم الشركة.`);
  if (c.R.operations.some(o => o.offer === q.offer && o.supplier === q.supplier && o.status !== 'ملغاة')) throw bad('فُتحت نقلة على هذا العرض بالفعل. تواصل مع الشركة.');
  if (!note) throw bad('اكتب سبب الإلغاء لنبلغ العميل');
  const f = c.maps.off.get(q.offer);
  D.tx(() => { set(q.code, { status: ST.withdrawn, withdrawn_at: now, withdraw_note: note, cancel_until: null }); reopenRest(q.offer); if (f) syncOffer(f, c, u.username, who(u), 'انسحاب المورد'); D.audit(u.username, 'quote_withdraw', 'offers', q.offer, { quote: q.code, supplier: q.supplier, note }); });
  if (f) { const spn = (c.maps.par.get(q.supplier) || {}).name || q.supplier;
    // UJ-QUOTE-WITHDRAW-NOTIFY: السحب بيبلّغ العميل فعلًا — فلازم يتسجل إنه بلّغ.
    // قبل كده client_notified_at كان بيتكتب من إجراء «notified» اليدوي بس، فعدّاد الشاشة
    // (سطر ١١٥) كان بيفضل مفتوح للأبد والصف بيقول «لم يُبلَّغ» بعد ما بلّغنا.
    // السحب مايفشلش لو الإشعار وقع: الحالة بتتغير، والفرق بين «بلّغنا» و«مقدرناش نبلّغ» بيتسجل.
    const sent = toClient(f, { title: 'المورد اعتذر عن عرضك', body: `${routeTxt(f)}: المورد الذي اخترته اعتذر عن التنفيذ. افتح التطبيق واختر عرضًا آخر.`, tag: 'offer-' + f.code + '-declined' });
    if (sent > 0) set(q.code, { client_notified_at: now, client_notified_by: who(u) });
    else D.audit(u.username, 'quote_withdraw_client_unnotified', 'offers', q.offer, { quote: q.code, recipients: (NT.party(f.client, 'offers') || []).length, via: 'withdraw' });
    toStaff(READERS, f, { title: 'مورد انسحب بعد القبول', body: `${spn} • ${f.code} ${routeTxt(f)} • ${note}. بلّغ العميل.`, tag: q.code }); }
  return { ok: true, status: ST.withdrawn };
}

// ---------- تطبيق العميل: عروض الموردين على طلبه بسعر العميل (من غير اسم المورد أو سعره) ----------
function forClient(c, f, now) {
  if (f.market !== 'نعم' || !AP.isApproved(f)) return null; const rows = byOffer(f.code); const closed = OFFER_CLOSED.includes(f.status); const left = Math.max(0, need(f) - taken(rows));
  const offers = rows.filter(q => q.price != null && [ST.replied, ST.accepted].includes(q.status)).map(q => { const sp = c.maps.par.get(q.supplier) || {}; const price = clientPrice(q, f); const acc = q.status === ST.accepted; const n = acc ? (+q.take || 1) : Math.min(+q.trucks || 1, Math.max(1, left));
    return { id: q.code, price, trucks: +q.trucks || 1, count: n, total: price != null ? r2(price * n) : null, available_date: q.available_date || null, agent: 'مورد مسجل', valid_until: q.valid_until || null, deadline: q.deadline || null, reply_by: q.deadline || null, counter: q.client_counter ?? null, counter_at: q.counter_at || null, trips: sp.ops_finished || 0, on_time: sp.commit_pct ?? null, accepted: acc, expired: !acc && expired(q, now), firm: acc && (!q.cancel_until || q.cancel_until <= now), firm_at: acc ? q.cancel_until || null : null, can_choose: !acc && !closed && left > 0 && !expired(q, now) }; })
    .filter(o => o.price != null).sort((a, b) => (b.accepted - a.accepted) || (a.price - b.price));
  const gone = rows.filter(q => q.status === ST.withdrawn && q.accepted_via === 'العميل').map(q => ({ id: q.code, at: q.withdrawn_at, price: q.client_price ?? null }));
  const _out = { currency: K.curOf(f.currency), offers, needed: need(f), chosen: taken(rows), left, withdrawn: left > 0 ? gone : [], waiting: rows.filter(q => q.status === ST.wait).length };
  return logPresented(f, _out);   // OFFER-PRESENTED-LOG: السجل من نفس الرقم اللي بيرجع للعميل
}
// OFFER-PRESENTED-LOG (قرار محمد ١ يناير ٢٠٢٧، ٣٢٨٧٥٠٢٣٦ «تمام»): كل سعر عميل بيخرج من هنا.
//   الدالة دي هي المكان الوحيد اللي بيحسب سعر العميل (clientPrice) — فأي شاشة بتعرض للعميل رقم
//   بتمر من هنا. بنسجّل السطر اللي اتبعت فعلًا (id + price) — مفيش تسجيل لرقم مخزّن مش متعرض.
//   الإضافة بس: نفس السعر لنفس السطر مابيتكررش (offerpresent.note).
function logPresented(f, out) {
  try {
    const OP = require('./offerpresent');
    for (const q of (out && out.offers) || []) OP.note(D, f, { price: q.price, quote: q.id, source: 'market' });
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'quotes.js:forClient' }); } catch (e2) { } }
  return out;
}
// العميل يقترح سعر (تفاوض) على عرض مورد: بيتخزّن على العرض ويتبلّغ المورد، والمورد يقبل أو يبعت سعره
function supplierPriceFor(q, f, C) {   // سعر المورد الذي يجعل سعر العميل بالضبط = السعر الذي اقترحه العميل
  const k = 1 + commOf(f); if (!(C > 0) || !(k > 0) || !q) return null;
  if (q.basis === 'للطن') { const tons = +f.tons; if (!(tons > 0)) return null; return Math.floor((C / (tons * k)) * 100) / 100; }
  let p = Math.floor((C / k) * 100) / 100;
  for (let i = 0; i < 500 && Math.ceil(r2(p * k)) > C; i++) p = r2(p - 0.01);
  return p > 0 ? p : null;
}
function clientCounter(ctx, x, offerCode, quoteCode, b) {
  const { u, bad, forbid, nf } = ctx; if (!x.perms.offers) throw forbid('حسابك مالوش صلاحية التفاوض على عرض السعر. كلّم الشخص المفوَّض في مؤسستك.');
  const c = x.c; const f = c.maps.off.get(offerCode); if (!f || f.client !== x.p.code || f.market !== 'نعم' || !AP.isApproved(f)) throw nf('الطلب غير موجود'); if (OFFER_CLOSED.includes(f.status)) throw bad('تم إغلاق الطلب');
  const q = one(quoteCode); if (!q || q.offer !== f.code || q.price == null) throw nf('العرض غير موجود'); if (q.status !== ST.replied) throw bad('هذا العرض غير متاح للتفاوض الآن');
  const cur = requireClientPrice(q, f); const v = money(b.counter); if (!(v > 0)) throw bad('اكتب السعر الذي تقترحه.');
  if (cur != null && v >= cur) throw bad(`اقتراحك يجب أن يكون أقل من ${egp(cur, f)} للشاحنة.`);
  const note = String(b.note || '').trim().slice(0, 300); const now = D.now(); const spn = (c.maps.par.get(q.supplier) || {}).name || q.supplier;
  D.tx(() => { set(q.code, { client_counter: v, counter_at: now }); D.audit(u.username, 'quote_client_counter', 'offers', f.code, { quote: q.code, supplier: q.supplier, counter: v }); });
  toSupplier(q.supplier, { title: 'العميل اقترح سعر على عرضك', body: `${routeTxt(f)}: العميل يريد ${egp(v, f)} للشاحنة. افتح التطبيق واختر: اقبل سعر العميل أو أرسل سعرك.${note ? ' ملاحظة: ' + note : ''}`, tag: q.code });
  toStaff(READERS, f, { title: 'العميل فاوض على عرض', body: `${spn} • ${f.code} ${routeTxt(f)} • ${cur != null ? egp(cur, f) + ' ← ' : ''}${egp(v, f)}`, tag: 'cnt-' + f.code });
  return { ok: true, counter: v };
}
function clientDecide(ctx, x, offerCode, quoteCode, b) {
  const { u, bad, forbid, nf } = ctx; if (!x.perms.offers) throw forbid('حسابك مالوش صلاحية اختيار عرض السعر. كلّم الشخص المفوَّض في مؤسستك.');
  const c = x.c; const f = c.maps.off.get(offerCode); if (!f || f.client !== x.p.code || f.market !== 'نعم' || !AP.isApproved(f)) throw nf('الطلب غير موجود'); if (OFFER_CLOSED.includes(f.status)) throw bad('تم إغلاق الطلب');
  const q = one(quoteCode); if (!q || q.offer !== f.code || q.price == null) throw nf('العرض غير موجود'); const rows = byOffer(f.code); const name = 'العميل: ' + who(u);
  if (b.ok !== true) { if (q.status !== ST.replied) throw bad('هذا العرض غير متاح الآن'); const note = String(b.note || '').trim().slice(0, 300);
    D.tx(() => { set(q.code, { status: ST.lost, decided_by: name, decided_at: D.now(), decision_note: 'رفض العميل' + (note ? ': ' + note : '') }); PL.add(PL.CLI, 'رفض العميل', f, { price: clientPrice(q, f), trucks: q.trucks, via: 'تطبيق العميل', by: who(u), ref: q.code }); D.audit(u.username, 'quote_client_reject', 'offers', f.code, { quote: q.code, supplier: q.supplier, note: note || undefined }); }); toSupplier(q.supplier, { title: 'لم يتم اختيار عرضك', body: `${routeTxt(f)}: العميل اختار عرض تاني أو رفض العرض.`, tag: q.code }); return { ok: true }; }
  // UJ-DEP-17 (أمر main 2026-12-28): البوابة قبل أي كتابة — كان requireApproved بيتنفّذ من db.update بعد ما
  // doAccept بيسجل «مقبول» على العرض، فالرد ٤٠٠ بيسيب العرض متقبل ومربوط بالعميل. الشرط هنا الأول، وصفر كتابة لو رفض.
  // UJ-DEP-17 (قرار محمد ٢٨ ديسمبر، عبر main ٤:٠٦م): القبول يترفض لو سعر العميل مش معتمد —
  // **والإشعار للتشغيل بيطلع على المحاولة المرفوضة** (عشان يعتمد السعر)، فمفيش إشعار بيضيع.
  try { require('./priceapprove').requireApproved(f); }
  catch (e) {
    try { toStaff(READERS.concat(['operations']), f, { title: 'العميل اختر عرض — يحتاج اعتماد السعر', body: `${f.client_name || ''} • ${f.code} • ${(e && e.message) || ''}` }); } catch (x) { }
    throw bad((e && e.message) || 'سعر العميل لسه ماوافقش عليه مدير الحساب');
  }
  const afterDeadline = expired(q);   // قرار محمد 2026-12-07 عبر Main: العرض المنتهي تحذير لا منع — القبول يعدي ويُسجل أنه كان بعد الميعاد
  if (q.status !== ST.replied) throw bad(q.status === ST.accepted ? 'اخترت هذا العرض بالفعل' : 'هذا العرض غير متاح الآن. حدّث الصفحة.');
  if (taken(rows) >= need(f)) throw bad('اخترت عدد الشاحنات المطلوب بالفعل');
  const price = clientPrice(q, f); if (b.price == null || Math.abs(+b.price - price) > 0.005) throw bad('سعر العرض اتغيّر. راجع السعر الجديد واختر مرة أخرى.');
  let r; D.tx(() => { r = doAccept(q, f, rows, name, 'العميل', null); if (r.covered) { revokeOtherAccepted(f.code, q.code, name); closeRest(f.code, name); } syncOffer(c.maps.off.get(f.code), c, u.username, who(u), 'العميل اختار عرض من تطبيقه'); PL.add(PL.CLI, 'قبول العميل', f, { price: r.client_price, trucks: r.take, via: 'تطبيق العميل', by: who(u), ref: q.code, final: 1 }); D.audit(u.username, 'quote_client_accept', 'offers', f.code, { quote: q.code, supplier: q.supplier, client_price: r.client_price, trucks: r.take, after_deadline: afterDeadline || undefined }); });
  if (r.covered) { const f3 = D.getRow('offers', f.code); if (f3 && f3.status !== 'تم الاتفاق') { try { require('./priceapprove').ensureInherited(f.code); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'quotes.js:clientDecide-inherit' }); } catch (x) {} } D.update('offers', f.code, { status: 'تم الاتفاق' }, u.username); } }   // بند ٢: الطلب يبقى «تم الاتفاق» فور اكتمال العدد
  // UJ-DEP-17 (2026-12-22): التشغيل (operations) لازم يوصله إشعار «العميل اختار عرض» — من غير فتح قراءة عروض الموردين (قرار 7 ديسمبر)
  toStaff(READERS.concat(['operations']), f, { title: 'العميل اختار عرض', body: `${f.client_name || ''} • ${f.code} ${routeTxt(f)} • ${(c.maps.par.get(q.supplier) || {}).name || ''}${r.covered ? ' • العدد اكتمل، افتح النقلة.' : ''}`, tag: 'acc-' + f.code });
  return { ok: true, price: r.client_price, trucks: r.take, covered: r.covered, left: Math.max(0, need(f) - taken(rows)), lapsed: afterDeadline, minutes: cancelMinutes() };
}

// ---------- ربط العرض المقبول بالنقلة ----------
// النقلة الجديدة مع مورد عرضه مقبول: نولون المورد من عرضه، ونولون العميل من سعر العميل الذي وافق عليه (لو الحساب يخرج مضبوطًا بدون كسور ضائعة)
function acceptedFor(offer, supplier) { if (!offer || !supplier) return null;   // 2026-12-15: نقلة بدون عرض/مورد كانت بترمي 500 (binding undefined)
  return D.db.prepare('SELECT * FROM supplier_quotes WHERE offer=? AND supplier=? AND status=? ORDER BY id DESC').get(offer, supplier, ST.accepted) || null; }
const exact = (total, t) => { const r = r2(total / t); return r2(r * t) === total ? r : null; };
function rateFor(q, tons) { const t = +tons; if (!q || q.price == null || !(t > 0)) return null; return q.basis === 'للطن' ? q.price : exact(q.price, t); }
// نولون العميل والمورد المقترح وقت فتح النقلة (من العرض وعرض المورد المقبول): بيتاخد لو الخانة فاضية، وبيظهر مقترح في شاشة إسناد السيارة
function opRates(of0, q, calc, qtyPlan) { const basis = K.calcBasis({ calc }); const viaClient = !!q && q.accepted_via === 'العميل' && q.client_price != null; let s = null, sLump = false, c = null;
  // 2026-12-10: لا تخمين للوحدة. طريقة الحساب فاضية = الوحدة غير معروفة، فلا رقم يُوضع في نولون الوحدة.
  // الرقم الذي لا نعرف وحدته أخطر من رقم ناقص: لو وُضع في c_rate يُضرب في الكمية ويخرج إجمالي وهمي.
  if (q && q.price != null) { if (q.basis === 'للطن') { if (calc === M.CALCS[0]) s = +q.price; else if (calc && !basis && +of0.tons > 0) s = K.round2(q.price * +of0.tons); } else { s = +q.price; sLump = basis; } }   // عرض للنقلة كلها والعميل بالكمية: مبلغ مقطوع للمورد
  if (!calc) c = null;   // وحدة غير محددة: العميل أو التشغيل يكتبوا سعر الوحدة
  else if (!basis) c = viaClient ? +q.client_price : (+of0.price > 0 ? +of0.price : null);   // مبلغ مقطوع: سعر النقلة هو سعر الوحدة (الكمية = 1)
  else if (+qtyPlan > 0) c = viaClient ? K.round2(q.client_price / +qtyPlan) : +of0.unit_price > 0 ? +of0.unit_price : (+of0.price > 0 ? K.round2(+of0.price / +qtyPlan) : null);
  return { s_rate: s, s_lump: sLump, c_rate: c, unit_unknown: !calc }; }
function clientRateFor(q, tons) { const t = +tons; if (!q || q.accepted_via !== 'العميل' || q.client_price == null || !(t > 0)) return null; return exact(q.client_price, t); }
// الطلب اتقفل (مرفوض / ملغي): الطلبات المفتوحة للموردين تتقفل معاه
function onOfferClosed(offer, by) { const now = D.now(); for (const q of byOffer(offer)) { try { require('./followups').closeQuote(q.code, 'الطلب اتقفل'); } catch (e) {} if (q.status === ST.wait || q.status === ST.declined) set(q.code, { status: ST.void, decided_by: by, decided_at: now, decision_note: 'تم إغلاق الطلب' }); else if (q.status === ST.replied) set(q.code, { status: ST.lost, decided_by: by, decided_at: now, decision_note: 'تم إغلاق الطلب' }); } }

function requestFrom(f, codes, c, u, deadline, note, target) {
  const now = D.now(); const created = [], skipped = []; const existing = byOffer(f.code).filter(q => q.status !== ST.void);
  const acc = new Set(D.db.prepare("SELECT party FROM users WHERE role='portal' AND active=1 AND party IS NOT NULL").all().map(r => r.party));
  for (const sc of codes) { const sp = c.maps.par.get(sc); if (existing.some(q => q.supplier === sc)) { skipped.push({ supplier: sc, name: sp.name }); continue; }
    const id = Number(D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,note_out,deadline,requested_by,requested_name,requested_at,updated_at,target,target_at,target_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run('SQ-tmp-' + now + '-' + sc, f.code, sc, ST.wait, note || null, deadline, u.username, who(u), now, now, target || null, target ? now : null, target ? who(u) : null).lastInsertRowid);
    D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
    const code = 'SPQ-' + String(id).padStart(4, '0'); D.db.prepare('UPDATE supplier_quotes SET code=? WHERE id=?').run(code, id); created.push({ code, supplier: sc, name: sp.name, phone: sp.phone || '', has_account: acc.has(sc) });   // عرض سعر المورد: SPQ حتى لا يتلخبط مع عرض العميل SQ0001 (قرار المالك 3 ديسمبر). الأكواد القديمة SQ- تبقى كما هي
    D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
    toSupplier(sc, { title: 'طلب عرض سعر جديد', body: `${routeTxt(f)}${loadTxt(f) ? ' • ' + loadTxt(f) : ''}. ${target ? `السعر المعروض ${egpS(target, f)} للشاحنة: اقبل أو اقترح سعرك.` : 'ابعت سعرك من التطبيق.'}`, tag: code }); }
  // UJ-PRICE-12: كل طلب سعر بيتبعت للمورد بيفتح بند متابعة في شاشة المتابعات — من غير مكالمات
  try { const FU = require('./followups'); for (const x of created) FU.upsertQuoteFollowup({ code: x.code, offer: f.code, supplier: x.supplier, supplier_name: x.name, deadline, requested_by: u.username, requested_name: who(u), requested_at: now, replied_at: null, status: ST.wait, price: null }); } catch (e) {}
  return { created, skipped };
}
const targetOf = (b, bad) => { if (b.target == null || b.target === '') return null; const t = money(b.target); if (!(t > 0) || t > 1e8) throw bad('السعر المعروض على المورد: اكتب رقم أكبر من صفر'); return t; };
const deadlineOf = (b, bad) => { if (b.hours == null || b.hours === '') return null; const hrs = Number(b.hours); if (!(hrs > 0) || hrs > 720) throw bad('مهلة الرد بالساعات (من 1 إلى 720)'); return new Date(Date.now() + hrs * 3600000).toISOString(); };

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx; if (p[0] !== 'quotes') return false;
  if (!READERS.includes(u.role)) throw forbid('عروض أسعار الموردين للإدارة والتشغيل والمبيعات');
  if (method === 'GET') {
    if (p[1] === 'count') return send(res, 200, { count: count(u) }), true;
    if (p[1] === 'candidates') { if (!REQUESTERS.includes(u.role)) throw forbid('طلب عروض الأسعار للإدارة والتشغيل'); return send(res, 200, candidates(String(url.searchParams.get('offer') || ''), u, bad, nf)), true; }
    if (p[1]) throw nf();
    try { lapseDue(); } catch (e) {}   // أي عرض عدّت مهلة تأكيده يتقفل قبل العرض
  try { supplierRemindDue(); } catch (e) {}   // 3217: تنبيه المزود قبل ما ميعاد الرد يخلص
    const code = url.searchParams.get('offer');
    if (code) { const c = K.computeAll(); const f = c.maps.off.get(code); if (!f || !require('./scope').see('offers', f, u, c)) throw nf('الطلب غير موجود'); const rows = byOffer(code); const now = D.now();
      return send(res, 200, { offer: offerHead(f, u), can: can(u), closed: OFFER_CLOSED.includes(f.status), rows: rows.map(q => view(q, c, u, now)), summary: summary(rows, f, u, now), basis: BASIS, via: VIA.slice(1), cancel_minutes: cancelMinutes() }), true; }
    return send(res, 200, board(u, url.searchParams.get('all') === '1', url.searchParams.get('arch') === '1')), true;
  }
  if (method !== 'POST') throw nf();
  const b = await readBody(req); const c = K.computeAll();
  if (!p[1] || p[1] === 'publish') {                              // طلب عروض من موردين محددين، أو نشر الطلب لكل الموردين الذين عندهم شاحنات
    if (!REQUESTERS.includes(u.role)) throw forbid('طلب عروض الأسعار للإدارة والتشغيل');
    const f = offerOrThrow(c, String(b.offer || ''), bad, nf, false); if (!String(f.from_place || '').trim() || !String(f.to_place || '').trim()) throw bad('اكتب مكان التحميل والتسليم في الطلب قبل ما تطلب عروض');
    const publish = p[1] === 'publish'; if (publish && !sameCur(f)) throw bad('عملة حساب العميل في الطلب غير عملة حساب المورد. النشر لكل الموردين واختيار العميل من تطبيقه للطلبات اللي بعملة واحدة: اطلب عروض من موردين محددين وسعّر العميل من الطلب.'); const deadline = deadlineOf(b, bad) || new Date(Date.now() + 24 * 3600000).toISOString();   //     const publish = p[1] === 'publish'; if (publish && !sameCur(f)) throw bad('عملة حساب العميل في الطلب غير عملة حساب المورد. النشر لكل الموردين واختيار العميل من تطبيقه للطلبات بعملة واحدة: اطلب عروضًا من موردين محددين وسعّر العميل من الطلب.'); const deadline = deadlineOf(b, bad) || new Date(Date.now() + 24 * 3600000).toISOString();   // بند ٣: أي عرض جديد يأخذ ميعاد رد افتراضي ٢٤ ساعة
    const target = targetOf(b, bad); const note = String(b.note || '').trim().slice(0, 300); let codes;
    if (publish) { const ranked = candidates(f.code, u, bad, nf).suppliers.filter(s => (s.trucks_free > 0 || s.trucks > 0) && !s.carrier_blocked); codes = ranked.map(s => s.code).slice(0, MAX_PUBLISH); if (!codes.length) throw bad('لا يوجد موردون معتمدون لديهم شاحنات متاحة للنشر'); }
    else { codes = [...new Set((Array.isArray(b.suppliers) ? b.suppliers : []).map(String))]; if (!codes.length) throw bad('اختار مورد واحد على الأقل'); const existing = byOffer(f.code).filter(q => q.status !== ST.void);
      if (existing.length + codes.length > MAX_PER_OFFER + existing.filter(q => codes.includes(q.supplier)).length) throw bad(`الحد الأقصى ${MAX_PER_OFFER} مورد للطلب الواحد. استخدم (انشر لكل الموردين) إن أردت أكثر.`);
      for (const sc of codes) if (!okSupplier(c.maps.par.get(sc))) throw bad(`${sc}: ليس موردًا معتمدًا ونشطًا`); }
    let r; D.tx(() => { r = requestFrom(f, codes, c, u, deadline, note, target);
      if (publish && f.market !== 'نعم') D.update('offers', f.code, Object.assign({ market: 'نعم', market_at: D.now() }, f.status === 'جديد' ? { status: 'قيد التسعير' } : {}), u.username);
      if (r.created.length || publish) D.audit(u.username, publish ? 'quote_publish' : 'quote_request', 'offers', f.code, { suppliers: r.created.map(x => x.supplier), deadline: deadline || undefined, target: target || undefined }); });
    D.bump(); return send(res, 200, Object.assign(r, { deadline, published: publish, offer: supHead(f) })), true;
  }
  if (p[1] === 'close') {                                         // إنهاء المقارنة على الطلب
    if (!canDecide(u)) throw forbid('إنهاء المقارنة للإدارة ومدير التشغيل'); const f = c.maps.off.get(String(b.offer || '')); if (!f) throw nf('الطلب غير موجود'); const now = D.now(); let n = 0;
    D.tx(() => { for (const q of byOffer(f.code)) { if (q.status === ST.replied) { set(q.code, { status: ST.lost, decided_by: who(u), decided_at: now }); n++; } else if (q.status === ST.wait || q.status === ST.declined) { set(q.code, { status: ST.void, decided_by: who(u), decided_at: now, decision_note: 'انتهت المقارنة' }); n++; } }
      if (f.market === 'نعم') D.update('offers', f.code, { market: null }, u.username); if (n || f.market === 'نعم') D.audit(u.username, 'quote_close', 'offers', f.code, { closed: n }); });
    D.bump(); return send(res, 200, { ok: true, closed: n }), true;
  }
  const q = one(p[1]); if (!q) throw nf('طلب عرض السعر غير موجود'); const act = p[2]; const note = String(b.note || b.reason || '').trim().slice(0, 300); const now = D.now(); const f = c.maps.off.get(q.offer);
  if (act === 'reply') { if (!ENTER.includes(u.role)) throw forbid('تسجيل سعر المورد بالنيابة عنه للإدارة والتشغيل'); const via = VIA.includes(b.via) && b.via !== VIA[0] ? b.via : 'أخرى'; return send(res, 200, applyReply(q, b, c, u.username, via, bad, { actor: u })), true; }
  if (act === 'offer') {                                          // الشركة تعرض سعر على المورد (أو ترد على سعره بسعر مقابل): المورد يقبل أو يرفض أو يقترح سعر تاني
    if (!ENTER.includes(u.role)) throw forbid('عرض سعر على المورد للإدارة والتشغيل'); if (!OPEN.includes(q.status)) throw bad('تم البتّ في هذا العرض'); if (!f || OFFER_CLOSED.includes(f.status)) throw bad('تم إغلاق الطلب');
    const t = targetOf(b, bad); if (!t) throw bad('اكتب السعر الذي ستعرضه على المورد');
    D.tx(() => { set(q.code, { target: t, target_at: now, target_by: who(u), agreed: 0, status: q.status === ST.declined ? ST.wait : q.status, updated_at: now }); D.audit(u.username, 'quote_counter', 'offers', q.offer, { quote: q.code, supplier: q.supplier, target: t }); });
    toSupplier(q.supplier, { title: 'عرض سعر من الشركة', body: `${routeTxt(f)}: السعر المعروض ${egpS(t, f)} للشاحنة. اقبل أو اقترح سعرك.`, tag: q.code });
    return send(res, 200, { ok: true }), true; }
  if (act === 'accept') { if (!canDecide(u)) throw forbid('قبول عرض المورد للإدارة ومدير التشغيل'); if (![ST.replied, ST.lost].includes(q.status) || q.price == null) throw bad('القبول لعرض به سعر ولم يُقبل بعد'); if (!f || OFFER_CLOSED.includes(f.status)) throw bad('تم إغلاق الطلب');
    let r; D.tx(() => { r = doAccept(q, f, byOffer(f.code), who(u), 'الشركة', note); if (r.covered) { revokeOtherAccepted(f.code, q.code, who(u)); closeRest(f.code, who(u)); } D.audit(u.username, 'quote_accept', 'offers', q.offer, { quote: q.code, supplier: q.supplier, price: q.price, basis: q.basis, trucks: r.take, closed_rest: !!r.covered }); });   // 3169: اختيار واحد من المكتب بيقفل الباقي «غير مختار» زي مسار العميل
    return send(res, 200, { ok: true, minutes: cancelMinutes() }), true; }
  if (act === 'confirm') {   // تأكيد تنفيذ العرض: المورد نفسه (من تطبيقه) أو التشغيل/الإدارة بالنيابة
    if (![ST.accepted].includes(q.status)) throw bad('التأكيد للعرض المقبول الذي ما زال في المهلة');
    let r; D.tx(() => { r = confirmQuote(q, f, who(u)); }); return send(res, 200, r), true; }
  if (act === 'reopen') { if (!M.MANAGERS.includes(u.role)) throw forbid('التراجع عن القرار للإدارة فقط'); if (![ST.accepted, ST.lost].includes(q.status)) throw bad('التراجع لعرض مقبول أو غير مختار فقط'); if (!f || OFFER_CLOSED.includes(f.status)) throw bad('تم إغلاق الطلب'); if (!note) throw bad('اكتب سبب التراجع');
    if (q.status === ST.accepted && c.R.operations.some(o => o.offer === q.offer && o.supplier === q.supplier && o.status !== 'ملغاة')) throw bad('فُتحت نقلة على هذا العرض. ألغِ النقلة أولًا.');
    D.tx(() => { const wasAcc = q.status === ST.accepted; set(q.code, { status: ST.replied, decided_by: who(u), decided_at: now, decision_note: 'تراجع: ' + note, cancel_until: null, client_price: null, take: null }); if (wasAcc) { reopenRest(q.offer); syncOffer(f, c, u.username, who(u), 'تراجع الإدارة عن قبول العرض'); } D.audit(u.username, 'quote_reopen', 'offers', q.offer, { quote: q.code, supplier: q.supplier, reason: note }); }); return send(res, 200, { ok: true }), true; }
  if (act === 'cancel') { if (!REQUESTERS.includes(u.role)) throw forbid(); if (!OPEN.includes(q.status)) throw bad('الإلغاء لطلب لم يُبتّ فيه بعد'); if (!note) throw bad('اكتب سبب الإلغاء');
    D.tx(() => { set(q.code, { status: ST.void, decided_by: who(u), decided_at: now, decision_note: note }); D.audit(u.username, 'quote_cancel', 'offers', q.offer, { quote: q.code, supplier: q.supplier, reason: note }); }); return send(res, 200, { ok: true }), true; }
  if (act === 'remind') { if (!REQUESTERS.includes(u.role)) throw forbid(); if (q.status !== ST.wait) throw bad('التذكير لطلب ما زال ينتظر الرد');
    set(q.code, { reminders: (q.reminders || 0) + 1, reminded_at: now }); D.audit(u.username, 'quote_remind', 'offers', q.offer, { quote: q.code, supplier: q.supplier }); const sp = c.maps.par.get(q.supplier); if (f) toSupplier(q.supplier, { title: 'تذكير: طلب عرض سعر مستني ردّك', body: `${routeTxt(f)}${loadTxt(f) ? ' • ' + loadTxt(f) : ''}`, tag: q.code });
    return send(res, 200, { ok: true, phone: sp ? sp.phone || '' : '', name: sp ? sp.name : '', offer: f ? supHead(f) : null, deadline: q.deadline || null, code: q.code }), true; }
  if (act === 'notified') {                                      // الموظف بلّغ العميل إن المورد انسحب
    if (q.status !== ST.withdrawn) throw bad('الإبلاغ لعرض المورد انسحب منه'); const cl = f ? c.maps.par.get(f.client) : null;
    if (!q.client_notified_at) { set(q.code, { client_notified_at: now, client_notified_by: who(u) }); D.audit(u.username, 'quote_client_notified', 'offers', q.offer, { quote: q.code }); }
    return send(res, 200, { ok: true, phone: cl ? cl.phone || '' : '', name: cl ? cl.name : '', offer: f ? offerHead(f, null) : null }), true; }
  throw nf();
}
const caps = (u) => READERS.includes(u.role) ? can(u) : null;
try { for (const c of ['confirm_at', 'confirm_by', 'lapsed_at', 'client_remind_at']) { if (!D.db.prepare('PRAGMA table_info(supplier_quotes)').all().some((x) => x.name === c)) D.db.exec('ALTER TABLE supplier_quotes ADD COLUMN ' + c + ' TEXT'); } } catch (e) { console.error('quote cols', e.message); }
try { start(); } catch (e) { console.error('quotes timer boot', e.message); }   // تشغيل تلقائي عند التحميل: lsnode يحمّل التطبيق لا يشغّل server.js كـmain
// حماية 2026-12-10: النولون المتخزن لازم يكون سعر وحدة. لو الرقم قريب من إجمالي الطلب أو سعر الشاحنة والكمية أكبر من 1، ده إجمالي مكتوب في خانة الوحدة.
function unitGuard(full, of0, q, bad) {
  const qty = K.calcBasis(full) ? (K.N(full.qty_plan) > 0 ? K.N(full.qty_plan) : K.N(full.tons)) : 1;
  if (!(qty > 1)) return;
  const near = (v, tot) => tot > 0 && v != null && v !== '' && Math.abs(+v - tot) <= tot * 0.02;
  const pr = of0 ? (+of0.price || 0) : 0;
  if (near(full.c_rate, pr) || near(full.c_rate, pr * qty)) throw bad(`نولون العميل (${full.c_rate}) ده سعر النقلة/الطلب مش سعر الوحدة، والكمية ${K.round2(qty)}. اكتب سعر الوحدة (الإجمالي ÷ ${K.round2(qty)})، أو حدّد طريقة حساب بالوزن لو الحساب بالطن.`);
  const qp = q ? (+q.price || 0) : 0;
  if (near(full.s_rate, qp) || near(full.s_rate, qp * qty)) throw bad(`نولون المورد (${full.s_rate}) هذا سعر النقلة/العرض وليس سعر الوحدة، والكمية ${K.round2(qty)}. اكتب سعر الوحدة.`);
}

// حارس OP-2026-902 (إجمالي اتكتب في خانة سعر الوحدة): الإجمالي = سعر الوحدة × الكمية المتفق عليها،
// ولازم يطابق سعر الشاحنة في العرض (± ١٪ أو ١٠٠، الأكبر). أكبر من ١٠ أضعاف = مراجعة.
function priceGuard(full, of0, S, bad) {
  if (!of0 || M.RENT_CALCS.includes(full.calc || of0.calc)) return;
  const ref = +of0.price || 0, rate = +full.c_rate || 0;
  if (!(ref > 0) || !(rate > 0) || K.curOf(full.c_cur || of0.currency) !== K.curOf(of0.currency)) return;
  const qty = !full.calc ? (K.N(full.qty_plan) > 0 ? K.N(full.qty_plan) : 1) : K.calcBasis(full) ? (+M.billableQty(full, S) || 1) : 1;
  const total = K.round2(rate * qty), shown = `سعر الوحدة ${rate} × الكمية ${K.round2(qty)} = ${total}، وسعر الشاحنة في العرض ${ref}`;
  if (rate > ref * 10 || total > ref * 10) throw bad('رقم أكبر من عشر أضعاف العرض، يحتاج مراجعة: ' + shown + '.');
  if (Math.abs(total - ref) > Math.max(ref * 0.01, 100)) throw bad('الإجمالي غير مطابق للعرض: ' + shown + '. إن كان هذا الإجمالي فاكتب سعر الوحدة بدلًا منه.');
}
// _doAccept: خطاف تست لبند 2675 — نفس الدالة اللي المسارات بتناديها
module.exports = { revokeOtherAccepted, supplierRemindDue, cancelMinutes, _doAccept: doAccept, withdraw, READERS, REQUESTERS, ENTER, applyReply, openAsksFor, responseStats, responseHoursOf, supplierStats, priceGuard, caps, candidates, route, lapseDue, remindDue, start, confirmQuote, isConfirmed, forSupplier, portalReply, forClient, clientDecide, clientCounter, acceptedFor, rateFor, clientRateFor, opRates, onOfferClosed, count, seeS, commOf, unitGuard, ST, BASIS, clientPrice };
