// pricelayer.js — طبقة البيع: الحد الأدنى من قوائم الأسعار + العمولة والرسوم + هامش الفصال + مؤشر السولار.
// قرار محمد 2026-12-10 (نهائي):
//   floor  = الحد الأدنى × fuel_factor
//   base   = floor × 1.07 × 1.03        ← قاع التفاوض، للاتنين (مباشر وباطن)
//   direct = base × 1.10                ← السعر المعروض للمباشر، وينزل لحد القاع
//   sub    = base                       ← الباطن، مفيش فصال
// مثال التحقق: حد أدنى 1000 → قاع 1102 · مباشر 1212 · باطن 1102.
// القوائم النهائية (PL-01 كليوباترا · PL-09 ICON): سعر نهائي × سولار بس، ممنوع أي هامش. PL-08 معلّق.
const D = require('./db');

const { FUEL_REF, FUEL_REF_DATE, FUEL_REF_NOTE } = require('./fuel-ref');   // رقم واحد في مكان واحد: fuel-ref.js
const FINAL_LISTS = ['PL-01', 'PL-09'];   // PL-08 لسه معلّق (تكلفة ولا نهائي)
// قاعدة الوحدة (قرار 2026-12-10): ممنوع مقارنة سعر بوحدة تانية. القايمة بالبالتة والسطر للنقلة = مفيش مقارنة، ومفيش رقم بيطلع.
const UNIT_BASIS = { trip: 'للنقلة', ton: 'للطن', pallet: 'للبالتة' };

// ---- قاعدة التسعير (محمد، 2026-12-10): السعر للعميل سعر نهائي · النسب بتتخصم من السعر · الباقي تكلفة المورد ----
// النسب كلها في مكان واحد: pricing.sales_layer.cases في الإعدادات. الأرقام هنا افتراضية بس لو الإعداد مش موجود.
// مفيش نسبة مكتوبة في أي سطر تاني في الكود.
//   single       نقلة فردية  · admin 3٪ · عمولة 7٪ · وكيل 2٪
//   consolidated طلبات مجمعة · نفس النسب
//   contract     عقد         · admin 0٪ (قابل للتفاوض) · عمولة 0٪ · وكيل 2٪
// stacking: inside (العمولة جوه السعر) أو on_top (تتضاف على الفاتورة) — إجابة محمد بتتغير من الإعدادات
// agent_from: price (بند مستقل من السعر) أو dizel_share (خصم من نصيب ديزل)
const DEFAULT_ADMIN_PCT = 0.03;
const DEFAULT_CASES = {
  single:       { label: 'نقلة فردية',  admin_pct: 0.03, comm_pct: 0.07, agent_pct: 0.02, admin_applies_to: 'all' },
  consolidated: { label: 'طلبات مجمعة', admin_pct: 0.03, comm_pct: 0.07, agent_pct: 0.02, admin_applies_to: 'all' },
  contract:     { label: 'عقد',         admin_pct: 0.00, comm_pct: 0.00, agent_pct: 0.02, admin_applies_to: 'all', admin_negotiable: true }
};
const CASE_KEYS = Object.keys(DEFAULT_CASES);
function layerCfg() { return pricing().sales_layer || {}; }
function casesCfg() { const c = layerCfg().cases; return c && typeof c === 'object' ? c : {}; }
function defaultCaseKey() { const d = String(layerCfg().default_case || 'single'); return DEFAULT_CASES[d] ? d : 'single'; }
const pct = (v, d) => (v == null || !Number.isFinite(+v) || +v < 0 || +v >= 0.5) ? d : +v;

// المصدر الوحيد للنسب. أي بوابة أو حساب بياخد من هنا وبس.
function ratesFor(caseKey) {
  const l = layerCfg(), cs = casesCfg();
  const key = DEFAULT_CASES[caseKey] ? caseKey : (cs[defaultCaseKey()] ? defaultCaseKey() : 'single');
  const base = DEFAULT_CASES[key] || DEFAULT_CASES.single, c = cs[key] || {};
  // admin_pct القديم (رقم واحد) يفضل شغال كـ fallback لحالة «فردية» — الشغل القديم مايتشالش
  const legacy = key === 'single' && c.admin_pct == null && l.admin_pct != null ? pct(l.admin_pct, base.admin_pct) : null;
  const admin_v = legacy != null ? legacy : pct(c.admin_pct, base.admin_pct);
  const comm_v = pct(c.comm_pct, base.comm_pct);
  const agent_v = pct(c.agent_pct, base.agent_pct);
  const from = l.agent_from === 'dizel_share' ? 'dizel_share' : 'price';
  return {
    key, label: c.label || base.label,
    admin_pct: admin_v,
    comm_pct: comm_v,
    agent_pct: agent_v,
    stacking: l.stacking === 'on_top' ? 'on_top' : 'inside',
    agent_from: from,
    agent_pinned: null,
    admin_applies_to: (c.admin_applies_to || l.admin_applies_to) === 'direct' ? 'direct' : 'all',
    admin_negotiable: c.admin_negotiable === true || base.admin_negotiable === true,
    source: cs[key] ? 'settings' : 'default'
  };
}
function adminPct() { return ratesFor(defaultCaseKey()).admin_pct; }

function pricing() { return D.getSettings().pricing || {}; }

function layer() {
  const l = pricing().sales_layer || {};
  return {
    enabled: l.enabled === true,
    profit_pct: l.profit_pct == null ? 0.07 : +l.profit_pct,
    admin_pct: l.admin_pct == null ? 0.03 : +l.admin_pct,
    list_markup: l.list_markup == null ? 0.10 : +l.list_markup,
    fuel_on: l.fuel_on !== false,
    final_price: l.final_price !== false,                                  // القاعدة الجديدة شغالة (سعر نهائي من فوق لتحت)
    admin_applies_to: l.admin_applies_to === 'direct' ? 'direct' : 'all',  // النطاق: كل الصفقات أو المباشر بس — من الإعدادات
    round: l.round || 'nearest'
  };
}

function fuelFactor() {
  const p = pricing(); const f = p.fuel || {};
  if (!layer().fuel_on || !f.on || !(+f.price > 0)) return 1;
  return +f.price / FUEL_REF;
}

// تقريب الجنيه: nearest (الافتراضي، يطابق مثال التحقق 1102 و1212) · ceil · floor
function rnd(v, mode) {
  const x = +v;
  if (mode === 'ceil') return Math.ceil(x - 1e-9);
  if (mode === 'floor') return Math.floor(x + 1e-9);
  return Math.round(x);
}

// مطابقة المقاس: «كساحة (لوبد)» تتطابق مع «كساحة» أو «لوبد» أو الاسم الكامل
function sizeEq(rowSize, wantSize) {
  const raw = String(rowSize == null ? '' : rowSize), want = String(wantSize == null ? '' : wantSize);
  const a = norm(raw), b = norm(want);
  if (!a || !b) return false;
  if (a === b) return true;
  // المطابقة على النص الخام: norm بيمسح الأقواس، فلو نورم الأول «كساحة (لوبد)» تبقى «كساحه لوبد» ومش هنلاقي «لوبد»
  const strip = (x) => norm(String(x).replace(/\([^)]*\)/g, ' '));
  const inner = (x) => { const m = String(x).match(/\(([^)]*)\)/); return m ? norm(m[1]) : ''; };
  return strip(raw) === b || inner(raw) === b || a === strip(want) || a === inner(want);
}

function norm(s) {
  return String(s || '').trim().toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\u064B-\u0652]/g, '').replace(/[ـ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

// ---- نوع العميل: المسجّل بس، وغير المسجّل = مباشر ----
function clientTypeOf(q) {
  const id = q && (q.client_id != null ? q.client_id : q.client);
  if (id != null && String(id).trim() !== '') {
    try {
      const c = D.db.prepare('SELECT name, type FROM parties WHERE id=?').get(id);
      if (c) {
        const t = String(c.type || '');
        return { type: t.indexOf('باطن') >= 0 ? 'عميل باطن' : 'عميل مباشر', registered: true, client_id: id, client_name: c.name };
      }
    } catch (e) { /* القاعدة مش فيها العميل */ }
    return { type: 'عميل مباشر', registered: false, client_id: id, unknown_client: true };
  }
  const asked = String((q && q.client_type) || '');
  if (asked.indexOf('باطن') >= 0) return { type: 'عميل مباشر', registered: false, sub_requires_client: true };
  return { type: 'عميل مباشر', registered: false, assumed_direct: true };
}

// ---- مطابقة الطلب بقائمة: نفس المكان بعد التطبيع، أو أي مكان جوه اسم مركّب ----
function resolve(q) {
  const want = norm(q && (q.to_place || q.to));
  if (!want) return { matched: false, reason: 'مفيش وجهة في الطلب' };
  const rows = D.db.prepare(`SELECT i.id, i.price, i.currency, i.unit, i.destination, i.origin, i.size_condition,
      l.code, l.name, COALESCE(l.type,'') type
    FROM price_list_items i JOIN price_lists l ON l.id=i.list_id`).all();
  const exact = [], seg = [];
  for (const r of rows) {
    const d = norm(r.destination);
    if (d === want) { exact.push(r); continue; }
    if (String(r.destination).includes(' - ')) {
      const parts = String(r.destination).split(' - ').map(norm).filter(Boolean);
      if (parts.includes(want)) seg.push(r);
    }
  }
  // مش exact-first لوحده: الوجهة ممكن تكون باسم صريح في قائمة وبجزء من مجموعة في قائمة تانية،
  // والمقاس هو اللي بيفرّق. بنضم الاتنين (من غير تكرار) والـexact بياخد الأولوية في الترتيب.
  const seenIds = new Set(); const candAll = [];
  for (const r of exact.concat(seg)) { if (!seenIds.has(r.id)) { seenIds.add(r.id); candAll.push(r); } }
  let cand = candAll;
  // لو الطلب حدّد مكان تحميل، ضيّق بيه
  const wantOrigin = norm(q && q.origin);
  if (wantOrigin && cand.length) {
    const byOrigin = cand.filter(r => norm(r.origin) === wantOrigin);
    if (byOrigin.length) cand = byOrigin;
  }
  if (!cand.length) return { matched: false, reason: 'مفيش قائمة فيها الوجهة دي' };
  // المقاس أول حاجة: هو اللي بيفرّق القوائم (المقاسات موجودة في PL-09 بس)، فبنفلتر بيه قبل
  // ما نحسب تعدد القوائم. ولو مش محدد والوجهة ليها أكتر من مقاس، البوابة بترفض لحد ما يتحدد.
  // مفيش cand[0] تاني: قبل كده كان بياخد أول صف ويسكت — يعني 12م يتسعّر بسعر 2م.
  const allSizes = [...new Set(cand.map(r => r.size_condition).filter(Boolean))];
  const wantSize = norm(q && (q.size || q.size_condition));
  let sizePicked = null, sizeUnknown = null;
  if (wantSize) {
    const bySize = cand.filter(r => sizeEq(r.size_condition, wantSize));
    if (bySize.length) { cand = bySize; sizePicked = bySize[0].size_condition; }
    else sizeUnknown = allSizes;
  }
  const codes = [...new Set(cand.map(r => r.code))];
  const origins = [...new Set(cand.map(r => r.origin).filter(Boolean))];
  const sizes = [...new Set(cand.map(r => r.size_condition).filter(Boolean))];
  const pick = cand[0];
  return {
    matched: true,
    matched_by: exact.length ? 'exact' : 'group_segment',
    ambiguous: codes.length > 1 ? codes : null,
    needs_origin: origins.length > 1 ? origins : null,   // أكتر من مكان تحميل → لازم يتحدد
    sizes: sizes.length ? sizes : (allSizes.length ? allSizes : null),
    needs_size: !sizePicked && !sizeUnknown && sizes.length > 1 ? sizes : null,
    size_unknown: sizeUnknown,
    size: sizePicked || (sizes.length === 1 ? sizes[0] : null),
    list: pick.code, list_name: pick.name, type: pick.type || null,
    unit: pick.unit, currency: pick.currency,
    origin: pick.origin || null, size_condition: pick.size_condition || null,
    floor_min: +pick.price, destination: pick.destination, rows: cand.length
  };
}

// ---- قائمة نهائي (كليوباترا / ICON): سعر نهائي × سولار بس ----
function applyFinal(finalPrice, opts) {
  const L = layer(); const base = +finalPrice;
  if (!(base > 0)) throw new Error('سعر القائمة لازم يكون أكبر من صفر');
  const ff = fuelFactor();
  const price = rnd(base * ff, L.round);
  const cur = (opts && opts.currency) || 'EGP';
  const out = {
    quoted_price: price, floor_price: price, price,
    base, currency: cur, fuel_factor: +ff.toFixed(6),
    layer: 'final', profit_pct: 0, admin_pct: 0, list_markup: 0,
    list: (opts && opts.list) || null
  };
  if (String(cur).toUpperCase() !== 'EGP') out.fuel_currency_note = 'السعر بعملة غير الجنيه: مؤشر السولار محسوب كنسبة على السعر الأجنبي — محتاج تأكيد';
  return out;
}

// ---- قائمة تكلفة: قاع تفاوض + سعر معروض ----
function applyCost(minPrice, clientType, opts) {
  const L = layer(); const min = +minPrice;
  if (!(min > 0)) throw new Error('الحد الأدنى لازم يكون أكبر من صفر');
  const ff = fuelFactor();
  const afterFuel = min * ff;
  if (L.final_price) {   // القاعدة الجديدة: التكلفة بتتحول لأقل سعر بيع = التكلفة / (1 − المصاريف الإدارية). مفيش ربح ولا markup فوقها.
    const a = adminPct();
    const need = minPriceForCost(afterFuel, 'single') || Math.ceil(afterFuel / (1 - a) - 1e-9);
    return { quoted_price: need, floor_price: need, price: need, min, after_fuel: +afterFuel.toFixed(4), fuel_factor: +ff.toFixed(6),
      admin_pct: a, profit_pct: 0, list_markup: 0, model: 'final_price',
      client_type: String(clientType || '') === 'عميل باطن' ? 'عميل باطن' : 'عميل مباشر',
      assumed_direct: String(clientType || '') !== 'عميل باطن' && !String(clientType || '').trim(),
      layer: 'cost', list: (opts && opts.list) || null };
  }
  const floor_price = rnd(afterFuel * (1 + L.profit_pct) * (1 + L.admin_pct), L.round);
  const sub = String(clientType || '') === 'عميل باطن';
  const quoted_price = sub ? floor_price : rnd(floor_price * (1 + L.list_markup), L.round);
  return {
    quoted_price, floor_price, price: quoted_price,
    min, after_fuel: +afterFuel.toFixed(4), fuel_factor: +ff.toFixed(6),
    profit_pct: L.profit_pct, admin_pct: L.admin_pct, list_markup: sub ? 0 : L.list_markup,
    client_type: sub ? 'عميل باطن' : 'عميل مباشر',
    assumed_direct: !sub && !String(clientType || '').trim(),
    layer: 'cost', list: (opts && opts.list) || null
  };
}

// ---- قائمة النقل الدولي (PL-08): رسمي × مقياس العملة + هامش بالدولار ----
// قرار محمد 2026-12-10: price = (الرسمي − 3000 لو ناشف) + هامش (150$ افتراضي، سقفه 1000 ريال، المالك يعدّله لكل شحنة)
// الـ3000 بتتخصم من مستحق العربية/المالك، مش من هامشنا (زي خصم المكتب 200).
const INTL_LISTS = ['PL-08'];
const INTL_MARGIN_USD = 150;
const INTL_MARGIN_CAP_SAR = 1000;
const INTL_DRY_DISCOUNT = 3000;

// قرار محمد 2026-12-10: «بنبيع بالعملة» — السعر بالعملة نفسها، مش محوّل من الجنيه، ومفيش قراءة لـfx_rates هنا.
// اللي محتاج تحويل هو الهامش بالدولار بس: الدولار = 1، والريال مربوط رسميًا على 3.75.
// مصدر 3.75: البنك المركزي السعودي (SAMA) — "maintaining the exchange rate at the official rate of 3.75 riyals to the dollar"
// https://www.sama.gov.sa/en-US/MediaCenter/News/Pages/news-557.aspx — اتقرأ 2026-12-10. الربط ثابت من 1986.
// أي عملة تانية معاملها من الإعدادات: pricing.intl.usd_per[<العملة>] — ولو مش موجود، السطر بيكمل من غير هامش.
// LYD 6.50: قرار محمد 2026-12-10 — سعر مصرف ليبيا المركزي 9 ديسمبر 2026 (متوسط 6.5015 · بيع 6.5177 · شراء 6.4852) → 6.50.
// الهامش بالدينار = 150 × 6.50 = 975. الرقم قرار محمد مش «تحسين» من الكود — متغيّرش من غير كلامه.
const INTL_USD_PER = { USD: 1, SAR: 3.75, LYD: 6.50 };   // SAR: ربط SAMA الرسمي 3.75 — المصدر في التعليق فوق
function intlCfg() { try { return pricing().intl || {}; } catch (e) { return {}; } }
function usdPer(cur, cfg) {
  const c = String(cur || '').toUpperCase();
  if (c === 'USD') return 1;
  const o = (cfg && cfg.usd_per) || {};
  const v = o[c] != null ? +o[c] : INTL_USD_PER[c];
  return v > 0 ? v : null;
}

function applyIntl(sheetPrice, opts) {
  const o = opts || {};
  const cur = String(o.currency || 'EGP').toUpperCase();
  const official = +sheetPrice;   // price_list_items.price بيخزّن المبلغ الحقيقي — المقياس اتطبق وقت الاستيراد
  const dry = o.dry === true || o.dry === 1 || o.dry === '1';
  const base = dry ? official - INTL_DRY_DISCOUNT : official;
  const C = intlCfg();
  const marginUsd = o.margin_usd != null && +o.margin_usd > 0 ? +o.margin_usd : (C.margin_usd > 0 ? +C.margin_usd : INTL_MARGIN_USD);
  const capSar = C.cap_sar > 0 ? +C.cap_sar : INTL_MARGIN_CAP_SAR;
  const floor = rnd(base, layer().round);
  const up = usdPer(cur, C);
  if (up == null) {
    // مفيش معامل دولار للعملة دي: الهامش مش بيتحسب، يعني أي سعر = التكلفة من غير ربح.
    // قرار Main 2026-12-10: البوابة ترفض أي عرض دولي بهامش صفر لحد ما المعامل يتحدد — مفيش سعر مقترح خالص.
    return { ok: false, code: 'MARGIN_NO_RATE', official, dry, base_after_dry: base, truck_deduction: dry ? INTL_DRY_DISCOUNT : 0,
      margin_usd: marginUsd, margin_local: null, quoted_price: null, floor_price: floor, price: null, currency: cur, layer: 'intl', list: o.list || null, need: 'usd_per',
      reason: 'مفيش معامل دولار للعملة ' + cur + ' — الهامش مش بيتحسب، والعرض مش بيتصدر بالتكلفة. لازم معامل يتحط في الإعدادات (pricing.intl.usd_per.' + cur + ') أو السعر يتحدد يدوي بعد اعتماد محمد' };
  }
  const marginLocal = marginUsd * up;
  const capLocal = capSar * up / 3.75;
  if (marginLocal > capLocal + 1e-9) {
    return { ok: false, code: 'MARGIN_OVER_CAP', currency: cur, margin_usd: marginUsd, margin_local: +marginLocal.toFixed(2), cap_local: +capLocal.toFixed(2), cap_sar: capSar };
  }
  const quoted = rnd(base + marginLocal, layer().round);
  return { ok: true, code: 'OK', official, dry, base_after_dry: base, truck_deduction: dry ? INTL_DRY_DISCOUNT : 0,
    margin_usd: marginUsd, margin_local: +marginLocal.toFixed(2), quoted_price: quoted, floor_price: floor, price: quoted,
    currency: cur, layer: 'intl', list: o.list || null };
}

// ---- البوابة: أي سعر بيتحسب أو بيتكتب لازم يعدي من هنا ----
function quotePriceUnit(q) {
  const L = layer();
  if (!L.enabled) return { ok: true, skipped: true, quoted_price: q.price == null ? null : +q.price, floor_price: null };
  const r = resolve(q);
  if (!r.matched) return { ok: false, code: 'NO_FLOOR', quoted_price: q.price == null ? null : +q.price, floor_price: null, reason: r.reason, matched: false };
  // قاعدة الوحدة: لو طالب السعر قال الوحدة بتاعته، ولازم تكون نفس وحدة القائمة. غير كده مفيش مقارنة ولا رقم.
  if (q && q.basis) {
    const want = UNIT_BASIS[r.unit] || null;
    if (r.unit && String(r.unit) !== String(q.basis)) {
      return { ok: false, code: 'BASIS_MISMATCH', matched: true, list: r.list || null, list_name: r.list_name || null,
        unit: r.unit, list_basis: want, basis: String(q.basis), floor_price: null, quoted_price: null, price: null,
        reason: 'قائمة ' + (r.list || '') + ' ' + want + ' والسطر ' + q.basis + ' — مفيش مقارنة بين وحدتين مختلفتين' };
    }
  }
  // المقاس قبل تعدد القوائم: اختيار المقاس بيحدد القائمة (PL-09 هي الوحيدة اللي بمقاسات)
  if (r.needs_size) {
    return { ok: false, code: 'NEEDS_SIZE', matched: true, list: r.list || null, sizes: r.needs_size, lists: r.ambiguous || null,
      reason: 'الوجهة دي ليها أكتر من مقاس — حدّد المقاس الأول (' + r.needs_size.join(' · ') + ')' };
  }
  if (r.size_unknown) {
    return { ok: false, code: 'SIZE_UNKNOWN', matched: true, list: r.list || null, sizes: r.size_unknown, lists: r.ambiguous || null,
      reason: 'المقاس ' + ((q && q.size) || '') + ' مش موجود للوجهة دي — المتاح: ' + r.size_unknown.join(' · ') };
  }
  if (r.ambiguous) {
    return { ok: false, code: 'NEEDS_LIST', matched: true, lists: r.ambiguous,
      reason: 'الوجهة دي موجودة في أكتر من قائمة — حدّد القائمة الأول' };
  }
  if (r.needs_origin && !norm(q && q.origin)) {
    return { ok: false, code: 'NEEDS_ORIGIN', matched: true, list: r.list, origins: r.needs_origin,
      reason: 'القائمة دي بأكتر من مكان تحميل — حدّد مكان التحميل الأول' };
  }
  if (r.type === 'final') {
    const out = applyFinal(r.floor_min, { list: r.list, currency: r.currency });
    const given = q.price == null ? out.quoted_price : +q.price;
    const ok = given >= out.floor_price - 1e-9;
    const why = ok ? null : ('السعر ' + given + ' أقل من القاع ' + out.floor_price + ' (قائمة سعر نهائي — ممنوع خصم)');
    return { ok, reason: why, code: ok ? 'OK' : 'BELOW_FINAL', matched: true, list: r.list, list_name: r.list_name,
      type: 'final', unit: r.unit, currency: out.currency, origin: r.origin,
      quoted_price: out.quoted_price, floor_price: out.floor_price, price: given,
      expected: out.quoted_price, fuel_factor: out.fuel_factor, fuel_currency_note: out.fuel_currency_note || null };
  }
  if (r.type === 'intl' || INTL_LISTS.indexOf(r.list) >= 0) {
    const out = applyIntl(r.floor_min, { currency: r.currency, dry: q.dry, margin_usd: q.intl_margin_usd, list: r.list });
    if (!out.ok) {
      const msg = out.code === 'NO_FX'
        ? ('مفيش سعر صرف مسجل لـ ' + (out.need || []).join(' · ') + ' في مركز العملات — سعر الصرف لازم يكون مسجل مش محفور في الكود')
        : out.code === 'MARGIN_OVER_CAP'
          ? ('الهامش ' + out.margin_usd + '$ = ' + out.margin_local + ' ' + out.currency + ' أكبر من السقف ' + out.cap_sar + ' ريال')
          : (out.reason || ('مقياس العملة ' + out.currency + ' مش معروف للنقل الدولي'));
      return { ok: false, code: out.code, matched: true, list: r.list, list_name: r.list_name, type: 'intl', unit: r.unit,
        currency: r.currency, origin: r.origin, reason: msg, need: out.need || null };
    }
    const given = q.price == null ? out.quoted_price : +q.price;
    const ok = given >= out.floor_price - 1e-9;
    return { ok, code: ok ? (out.code || 'OK') : 'BELOW_FLOOR', matched: true, list: r.list, list_name: r.list_name, type: 'intl',
      unit: r.unit, currency: out.currency, origin: r.origin, quoted_price: out.quoted_price, floor_price: out.floor_price, price: given,
      official: out.official, dry: out.dry, truck_deduction: out.truck_deduction,
      margin_usd: out.margin_usd, margin_local: out.margin_local,
      reason: ok ? (out.reason || null) : ('السعر ' + given + ' أقل من القاع ' + out.floor_price + ' (الرسمي بعد خصم الناشف + الهامش)') };
  }
  if (r.type === 'cost') {
    const ct = clientTypeOf(q);
    const out = applyCost(r.floor_min, ct.type, { list: r.list });
    const given = q.price == null ? out.quoted_price : +q.price;
    const ok = given >= out.floor_price - 1e-9;
    const why = ok ? null : ('السعر ' + given + ' أقل من القاع ' + out.floor_price + ' (قاع التفاوض من قائمة ' + r.list + ')');
    return { ok, reason: why, code: ok ? 'OK' : 'BELOW_FLOOR', matched: true, list: r.list, list_name: r.list_name,
      type: 'cost', unit: r.unit, currency: r.currency, origin: r.origin,
      quoted_price: out.quoted_price, floor_price: out.floor_price, price: given,
      min: out.min, fuel_factor: out.fuel_factor, assumed_direct: out.assumed_direct,
      client_type: out.client_type, client_registered: ct.registered,
      client_id: ct.client_id || null, client_name: ct.client_name || null,
      sub_requires_client: ct.sub_requires_client || false };
  }
  return { ok: false, code: 'NO_TYPE', matched: true, list: r.list, reason: 'القائمة من غير نوع (تكلفة/نهائي)' };
}

// بوابة الكتابة: تُنادى من أي مسار بيحفظ سعر بيع
function assertPriceAllowed(price, quote) {
  if (!quote || quote.ok === false) return { ok: false, code: (quote && quote.code) || 'NO_FLOOR', message: (quote && quote.reason) || 'السعر مش محسوب من قائمة' };
  if (quote.client_type === 'عميل باطن' && quote.client_registered !== true) {
    return { ok: false, code: 'SUB_NOT_REGISTERED', message: 'سعر الباطن للعميل المسجّل بس — غير المسجّل بياخد سعر المباشر' };
  }
  const p = +price;
  if (!(p > 0)) return { ok: false, code: 'NO_PRICE', message: 'مفيش سعر' };
  if (quote.floor_price == null) return { ok: false, code: 'NO_FLOOR', message: 'مفيش قاع محسوب للسعر ده' };
  if (p < quote.floor_price - 1e-9) {
    return { ok: false, code: quote.type === 'final' ? 'BELOW_FINAL' : 'BELOW_FLOOR',
      floor_price: quote.floor_price, quoted_price: quote.quoted_price,
      message: 'السعر ' + p + ' أقل من القاع ' + quote.floor_price + (quote.type === 'final' ? ' (قائمة سعر نهائي — ممنوع خصم)' : '') };
  }
  return { ok: true, code: p < quote.quoted_price - 1e-9 ? 'DISCOUNTED' : 'OK',
    discount: p < quote.quoted_price - 1e-9 ? +(quote.quoted_price - p).toFixed(2) : 0,
    floor_price: quote.floor_price, quoted_price: quote.quoted_price };
}

// ---- تقسيم السعر النهائي على الحالات: إداري + عمولة + وكيل + تكلفة ----
// P = سعر العميل للخط. inside: العمولة جوه السعر · on_top: تتضاف على الفاتورة.
// agent_from = price: الوكيل بند مستقل بيقلل ميزانية التكلفة · dizel_share: بياخده من نصيب ديزل، فميزانية التكلفة أعلى.
function splitPrice(price, caseKey, cost) {
  const P = +price, r = ratesFor(caseKey);
  if (!(P > 0)) return { ok: false, code: 'NO_PRICE', message: 'مفيش سعر' };
  const admin = +(P * r.admin_pct).toFixed(2), comm = +(P * r.comm_pct).toFixed(2), agent = +(P * r.agent_pct).toFixed(2);
  const commInPrice = r.stacking === 'inside', agentInPrice = r.agent_from === 'price';
  let cost_budget, dizel_take;
  if (r.key === 'contract') {
    // العقد = فرق مش نسبة (محمد، 2026-12-10): نصيب ديزل = رقم العقد − تكلفة المورد − الوكيل.
    // أقصى تكلفة = رقم العقد − الوكيل، والوكيل دايمًا من الفرق.
    const c = +cost > 0 ? +cost : null;
    cost_budget = +(P - agent).toFixed(2);
    dizel_take = c == null ? null : +(P - c - agent).toFixed(2);
  } else {
    cost_budget = +(P - admin - (commInPrice ? comm : 0) - (agentInPrice ? agent : 0)).toFixed(2);
    dizel_take = +(admin + comm - (agentInPrice ? 0 : agent)).toFixed(2);
    if (dizel_take < -1e-9) {   // حماية عامة: ممنوع أي توزيع يخلّي نصيب ديزل سالب (مش خاصة بالعقد)
      return { ok: false, code: 'NEGATIVE_TAKE', case: r.key, price: P, admin, comm, agent, dizel_take, cost_budget,
        message: 'التوزيع ده بيخلّي نصيب ديزل ' + dizel_take + ' (' + r.label + ') — مرفوض قبل أي حساب تكلفة' };
    }
  }
  const invoice = commInPrice ? P : +(P + comm).toFixed(2);
  return { ok: true, case: r.key, label: r.label, price: P, invoice, stacking: r.stacking, agent_from: r.agent_from,
    admin_pct: r.admin_pct, comm_pct: r.comm_pct, agent_pct: r.agent_pct,
    admin, comm, agent, dizel_take, cost_budget };
}
function netSplit(price, caseKey) {
  const s = splitPrice(price, caseKey);
  if (!s.ok) return s;
  return { ok: true, price: s.price, admin_pct: s.admin_pct, take: +(s.admin + s.comm).toFixed(2), cost_budget: s.cost_budget, split: s };
}
// أقل سعر للعميل يغطي تكلفة معينة بنسب الحالة دي
function minPriceForCost(cost, caseKey) {
  const c = +cost, r = ratesFor(caseKey);
  if (!(c > 0)) return null;
  const denom = r.key === 'contract'
    ? 1 - r.agent_pct
    : 1 - r.admin_pct - (r.stacking === 'inside' ? r.comm_pct : 0) - (r.agent_from === 'price' ? r.agent_pct : 0);
  if (!(denom > 0)) return null;
  return Math.ceil(c / denom - 1e-9);
}
// السعر النهائي لازم يغطي تكلفة المورد + كل النسب. تكلفة مجهولة = مش متحقق، مش موافقة.
function assertNetAllowed(price, cost, caseKey) {
  const r = ratesFor(caseKey);
  const s = splitPrice(price, r.key, cost), c = +cost;
  if (!s.ok) return s;
  if (!(c > 0)) return { ok: false, code: 'NO_COST', case: s.case, cost_budget: s.cost_budget, message: 'مفيش تكلفة مورد مسجلة للخط — النسب (' + s.label + ') مش متحققة' };
  if (r.key === 'contract') {
    const need = +(s.price * r.agent_pct).toFixed(2), margin = +(s.price - c).toFixed(2);
    if (margin < need - 1e-9) {
      const minp = minPriceForCost(c, 'contract');
      return { ok: false, code: 'MARGIN_BELOW_AGENT', case: 'contract', price: s.price, cost: c, margin, agent_needed: need, min_price: minp, gap: +(minp - s.price).toFixed(2), split: s,
        message: 'الفرق بين رقم العقد ' + s.price + ' وتكلفة المورد ' + c + ' = ' + margin + '، أقل من نصيب الوكيل ' + Math.round(r.agent_pct * 100) + '٪ (' + need + ') — أقل رقم عقد ' + minp };
    }
    return { ok: true, code: 'OK', case: 'contract', price: s.price, cost: c, margin, agent_needed: need, dizel_after_agent: +(margin - need).toFixed(2), split: s };
  }
  if (c > s.cost_budget + 1e-9) {
    const need = minPriceForCost(c, s.case);
    return { ok: false, code: 'BELOW_ADMIN', case: s.case, price: s.price, cost: c, cost_budget: s.cost_budget, min_price: need, gap: +(need - s.price).toFixed(2), split: s,
      message: 'السعر ' + s.price + ' مايغطيش تكلفة المورد ' + c + ' + النسب (' + s.label + ') — أقل سعر مقبول ' + need + ' (ناقص ' + (need - s.price) + ')' };
  }
  return { ok: true, code: 'OK', case: s.case, price: s.price, cost: c, cost_budget: s.cost_budget, margin: +(s.price - c).toFixed(2), split: s };
}
// تكلفة المورد من سجل الأسعار (side='مورد') — نفس الوجهة ونفس مكان التحميل لو موجود
function supplierCost(q) {
  const want = norm(q && (q.to_place || q.to)), wf = norm(q && (q.origin || q.from));
  if (!want) return null;
  let rows = [];
  try { rows = D.db.prepare("SELECT * FROM price_log WHERE side=? ORDER BY at DESC, id DESC").all('مورد'); } catch (e) { return null; }
  const cand = rows.filter(r => norm(r.to_place) === want && (!wf || norm(r.from_place) === wf));
  for (const r of cand) { const v = r.per_truck != null ? +r.per_truck : +r.price; if (v > 0) return { cost: v, at: r.at || null, party_name: r.party_name || r.party || null, truck: r.truck || null, basis: r.basis || null, currency: r.currency || null }; }
  return null;
}


// 2026-12-10: الكمية في السطر — القاع للوحدة × الكمية. الكمية من السطر أولًا، وبعدها حمولة الشحنة (للطن بس).
function quotePrice(q) {
  const r = quotePriceUnit(q);
  if (!r || r.skipped) return r;
  const unit = r.unit || null;
  const lineQty = q && q.qty != null && +q.qty > 0 ? +q.qty : null;
  const shipTons = q && q.shipment_tons != null && +q.shipment_tons > 0 ? +q.shipment_tons : null;
  const qty = lineQty || (unit === 'ton' ? shipTons : null);
  const qtySource = lineQty ? 'line' : (qty ? 'shipment' : null);
  if (!unit || unit === 'trip') return Object.assign({}, r, { qty: null, qty_source: null });
  if (r.floor_price == null) return Object.assign({}, r, { qty: qty, qty_source: qtySource });
  if (!qty) return Object.assign({}, r, { ok: true, code: 'NO_QTY', qty: null, qty_source: null, floor_price: null,
    reason: 'الكمية مش مكتوبة — مفيش قاع للمقارنة (' + (UNIT_BASIS[unit] || unit) + ')' });
  const out = Object.assign({}, r);
  out.unit_floor = r.floor_price; out.unit_price = r.quoted_price; out.qty = qty; out.qty_source = qtySource;
  out.floor_price = rnd(r.floor_price * qty, layer().round);
  if (r.quoted_price != null) out.quoted_price = rnd(r.quoted_price * qty, layer().round);
  const given = q.price == null ? out.quoted_price : +q.price;
  out.price = given;
  const ok = given != null && given >= out.floor_price - 1e-9;
  out.ok = ok;
  if (!ok) { out.code = r.type === 'final' ? 'BELOW_FINAL' : 'BELOW_FLOOR';
    out.reason = 'السعر ' + given + ' أقل من القاع ' + out.floor_price + ' (' + qty + ' ' + (UNIT_BASIS[unit] || unit) + ' من قائمة ' + (r.list || '') + ')'; }
  return out;
}
module.exports = { FUEL_REF, FINAL_LISTS, UNIT_BASIS, INTL_LISTS, DEFAULT_ADMIN_PCT, DEFAULT_CASES, CASE_KEYS, ratesFor, splitPrice, adminPct, netSplit, minPriceForCost, assertNetAllowed, supplierCost, clientTypeOf  , INTL_MARGIN_USD, INTL_MARGIN_CAP_SAR, INTL_DRY_DISCOUNT, layer, fuelFactor, rnd, norm, usdPer, resolve, applyFinal, applyCost, applyIntl, quotePrice, assertPriceAllowed };
