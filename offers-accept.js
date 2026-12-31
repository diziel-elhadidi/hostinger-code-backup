'use strict';
// PH-OPSACCEPT — مسار قبول طلب الأوبريشن (قرار محمد 2026-12-10 عبر Main)
// POST /api/offers/:code/accept   body: { action: 'claim'|'accept'|'reject', reason? }
// claim  = خده لنفسي (ops_owner = المستخدم الحالي، بشرط إن محدش ماسكه)
// accept = نقل الحالة لـ«تم الاتفاق» — مابيعملش نقلة، بيرجّع لينك شاشة النقلة
// reject = رفض بسبب إجباري
// الصلاحية من meta: M.entities.offers.accept (لا update)
// كل محاولة (نجحت أو اترفضت) بتتكتب في audit — مطلب Main 2026-12-10
const D = require('./db');
const M = require('./meta');
const RD = require('./ratedefaults');

// ---------------------------------------------------------------------------
// OFFER-EXPIRY-1231 (قرار main ٣١ ديسمبر): العرض بيقفل بعد `offer_expiry_hours` ساعة.
//   الفحص **وقت القبول** (lazy) — مش وظيفة مجدولة، عشان الإقفال يحصل في اللحظة اللي بتفرق
//   ومفيش مهمة بتلف في الخلفية محدش بيراقبها. الرقم من الإعدادات، والافتراضي من ratedefaults.
// ---------------------------------------------------------------------------
const OFFER_TIME_FIELDS = ['market_at', 'date'];
function offerIssuedAt(row) {
  for (const f of OFFER_TIME_FIELDS) {
    const v = row && row[f];
    if (!v) continue;
    const str = String(v).trim();
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(str) ? str + 'T00:00:00Z' : str;
    const t = Date.parse(iso);
    if (!Number.isNaN(t)) return t;
  }
  return null;
}
function offerExpiryHours(settings) {
  const v = +(settings || {}).offer_expiry_hours;
  return v > 0 ? v : RD.DEFAULT_OFFER_EXPIRY_HOURS;
}
function isOfferExpired(row, settings, nowMs) {
  const t = offerIssuedAt(row);
  if (t == null) return false;                       // مفيش وقت إصدار ⇒ مش بنخترع رفض
  const now = nowMs == null ? Date.now() : +nowMs;
  return (now - t) > offerExpiryHours(settings) * 3600000;
}

const OPEN_STATUSES = ['جديد', 'قيد التسعير', 'مرسل للعميل'];

function allowed(u) {
  const a = (M.entities && M.entities.offers && M.entities.offers.accept) || [];
  return !!(u && a.includes(u.role));
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf, ip } = ctx;
  if (!(p && p[0] === 'offers' && p[1] && (p[2] === 'accept' || p[2] === 'cost'))) return false;
  if (p[2] === 'cost') {   // 2026-12-10: تقدير التكلفة للواجهة قبل القبول (حقل السبب الإجباري)
    if (method !== 'GET') throw bad('GET فقط');
    let g = null; try { g = require('./offer-cost').estimate(String(p[1] || '')); } catch (e) { g = null; }
    if (!g || !g.ok) throw nf('الطلب غير موجود');
    send(res, 200, g); return true;
  }
  const me = String((u && u.username) || 'anon');
  const code = String(p[1] || '');
  const deny = (action, why, detail) => {
    try { D.audit(me, action, 'offers', code || null, Object.assign({ ip: ip || null, reason: why }, detail || {})); } catch (e) {}
  };
  if (method !== 'POST') { deny('offers_accept_denied', 'method'); throw bad('POST فقط'); }
  if (!allowed(u)) { deny('offers_accept_denied', 'role', { role: (u && u.role) || null }); throw forbid('مالكش صلاحية قبول الطلبات'); }
  let body = {};
  try { body = (await readBody(req)) || {}; } catch (e) { body = {}; }
  const action = String(body.action || '');
  if (!['claim', 'accept', 'reject'].includes(action)) { deny('offers_accept_denied', 'action', { action: action }); throw bad('action لازم تكون claim أو accept أو reject'); }
  const row = D.db.prepare('SELECT code,status,ops_owner,pay_terms,market_at,date FROM offers WHERE code=?').get(code);   // pay_terms: بوابة OFFERS-EMPTY-PAY-TERMS بتقراه من الصف ده   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  if (!row) { deny('offers_accept_denied', 'notfound'); throw nf('الطلب غير موجود'); }
  if (!OPEN_STATUSES.includes(String(row.status || ''))) { deny('offers_accept_denied', 'status', { status: row.status }); throw bad('الطلب ليس في حالة مفتوحة (' + row.status + ')'); }
  const at = D.now();

  if (action === 'claim') {
    const r = D.db.prepare("UPDATE offers SET ops_owner=?, ops_claimed_at=? WHERE code=? AND (ops_owner IS NULL OR ops_owner='')").run(me, at, code);
    if (!r.changes) {
      D.audit(me, 'offers_claim_conflict', 'offers', code, { ip: ip || null, owner: row.ops_owner || null });
      send(res, 409, { error: 'أخذ أحدهم الطلب قبلك' });
      return true;
    }
    D.audit(me, 'offers_claim', 'offers', code, { ip: ip || null });
    send(res, 200, { ok: true, code: code, action: 'claim', ops_owner: me });
    return true;
  }

  if (String(row.ops_owner || '') !== me) { deny('offers_accept_denied', 'not_owner', { action: action, owner: row.ops_owner || null }); throw forbid('الطلب ليس ماسكًا له — خذه لنفسك أولًا'); }

  if (action === 'accept') {
    // OFFER-EXPIRY-1231: عرض فات عمره ⇒ مرفوض قبل أي كتابة، بكود صريح.
    if (isOfferExpired(row, D.getSettings(), Date.now())) {
      deny('offers_accept_denied', 'expired', { hours: offerExpiryHours(D.getSettings()), issued_at: row.market_at || row.date || null });
      const _e = bad('العرض انتهت مدته (' + offerExpiryHours(D.getSettings()) + ' ساعة من تاريخ إصداره) — اطلب عرض جديد.');
      _e.extra = { code: 'OFFER_EXPIRED', hours: offerExpiryHours(D.getSettings()), issued_at: row.market_at || row.date || null };
      throw _e;
    }
    // UJ-DEP-17 (أمر main 2026-12-28): نفس قاعدة العميل — مفيش قبول قبل موافقة مدير الحساب على سعر العميل.
    // البوابة قبل أي كتابة؛ ولو رفضت بنفكّ الحجز اللي اتعمل في claim عشان مايفضلش أثر.
    try {
      // السبب الجذري: row هنا صف عرض محسوب (computeAll) مش صف offers الخام — price مش موجود فيه،
      // فـstateOf كان بيقارن null بالسعر الموافق عليه ويقول «السعر اتغير» دايمًا. بنقرا الصف الخام.
      require('./priceapprove').requireApproved(D.getRow('offers', code) || row, bad);
    } catch (e) {
      try {
        if (String(row.ops_owner || '') === me) {
          D.db.prepare("UPDATE offers SET ops_owner=NULL, ops_claimed_at=NULL WHERE code=? AND ops_owner=?").run(code, me);
          D.audit(me, 'offers_unclaim', 'offers', code, { why: 'accept_rejected', gate: (e && e.message || '').slice(0, 120) });
          D.bump();
        }
      } catch (e2) { /* فك الحجز مش شرط */ }
      throw e;
    }
    // OFFER-NO-PAY-TERMS (أمر main ٢٣ ديسمبر): مفيش «تم الاتفاق» على عرض بلا سعر.
    // عرض متفق عليه بلا رقم = نقلة بلا فلوس: البوابات بتقيس على سعر صفر فبتعدي،
    // والفاتورة تطلع صفر. الحارس هنا قبل أي بوابة تانية.
    const _pr = D.db.prepare('SELECT price FROM offers WHERE code=?').get(code);   // TEST-FILTER: سطر واحد بالكود بعد فحص الملكية
    if (!(Number(_pr && _pr.price) > 0)) {
      deny('offers_accept_denied', 'no_price', { price: _pr ? _pr.price : null });
      throw bad('الطلب بلا سعر — مفيش تفعيل قبل ما السعر يتحدد. اكتب سعر العميل الأول (ولو أكتر من خط، سعر كل خط).');
    }
    // بند 168 (متطلب مستشار ٤ — الموانع): مفيش تفعيل طلب («تم الاتفاق») قبل ما يتسجل تأكيد العميل الكتابي
    // على السعر النهائي بالظبط، بوقت وهوية (price_confirmed_at/by — portal.js: requests/:code/confirm-price).
    // اختياري وبيتفعّل بإعداد price_confirm_enforce (افتراضيًا false) — نفس نمط docs_gate_enforce/drvgate_enabled —
    // عشان محدش طلب شغّال دلوقتي يتوقف فجأة قبل ما محمد يفعّل الإعداد.
    // UJ-RC-PRICE (قرار محمد 2026-12-22): اعتماد السعر منع مش مراقبة — البوابة شغالة افتراضيًا،
    // واللي بيقفلها لازم يقولها صريح price_confirm_enforce=false.
    if (require('./pricegate').enabled(D.getSettings())) {
      const pr = D.db.prepare('SELECT price_confirmed_at, price FROM offers WHERE code=?').get(code);
      if (!pr || !pr.price_confirmed_at) { deny('offers_accept_denied', 'price_not_confirmed', { price: pr ? pr.price : null }); throw bad('العميل لم يؤكد كتابةً السعر النهائي بعد — لا يمكن تفعيل الطلب قبل ذلك (بند ١٦٨).'); }
    }
    // OFFERS-EMPTY-PAY-TERMS (٢٥ ديسمبر ٢٠٢٦): قبول عرض من غير شروط دفع = التزام مالي بلا تصنيف (كاش/آجل)،
    //   وبوابة الائتمان بتقرا pay_terms فمابتقدرش تحكم. على برود: ٢٣ عرض مفتوح، ٤ منهم شروط دفعهم فاضية.
    //   البوابة warn افتراضيًا (بتسجل الحالة في dz_offerpayterms_warn + audit) وبتمنع بس لما الوضع block.
    {
      const _pt = String((row && row.pay_terms) || '').trim();
      if (!_pt) {
        const _g = require('./warngate').gate('offerpayterms', true, code, { offer: code, client: (row && row.client) || null });
        if (_g.ok === false) { deny('offers_accept_no_pay_terms', 'no_pay_terms', { offer: code }); throw bad('العرض ' + code + ' من غير شروط دفع — حدد كاش أو آجل قبل قبوله.'); }
      }
    }
    // 2026-12-10: حاجز البيع بأقل من التكلفة — القبول تحت التكلفة يحتاج سببًا مكتوبًا ويُسجل في التدقيق
    let g = null; try { g = require('./offer-cost').estimate(code); } catch (e) {}
    const whyBelow = String(body.reason || '').trim();
    const isBelow = !!(g && g.ok && g.below);
    if (isBelow && whyBelow.length < 5) {
      deny('offers_accept_below_cost', 'below_cost', { price: g.price, cost: g.cost, src: g.src });
      throw bad('السعر (' + g.price + ') أقل من التكلفة المتوقعة (' + g.cost + ' — ' + g.src + '). لو لازم تقبله اكتب سبب القبول تحت التكلفة (٥ حروف على الأقل).');
    }
    if (isBelow) deny('offers_accept_below_cost_override', 'override', { price: g.price, cost: g.cost, src: g.src, reason: whyBelow });
    //     ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٨:٢٩م — بيلغي ٠٤٦ في النقطة دي): بوابة حد الائتمان شغالة على قبول العرض.
    //     الحد صفر ⇒ الآجل مرفوض والكاش بيعدي · فوق الحد ⇒ منع (٤٠٢) · داخل الحد ⇒ عدّي.
    //     مفيش «قبول بسبب مكتوب» بعد كده: قرار محمد «منع»، والقرار القديم اتلغى.
    // ٢٥ ديسمبر (fail-closed): كان catch (e) { cg = null; } والكود بيكمّل ويقبل العرض — يعني بوابة الائتمان
    // بتعدّي في السكوت لو حساب الحد وقع. الفشل بقى ٤٠٩ CREDIT_UNEVALUABLE، نفس مسار cg.ok === false تحت.
    let cg = null;
    try { cg = require('./credit-gate').check(code); }
    catch (e) {
      const _why = String((e && e.message) || e).slice(0, 160);
      deny('offers_accept_credit_unevaluable', 'credit_gate_error', { reason: _why });
      const e409 = new Error('بوابة الائتمان مش قادرة تحسب الحد (' + _why + ') — مش هنقبل العرض قبل ما تتضح.');
      e409.status = 409; e409.code = 'CREDIT_UNEVALUABLE'; throw e409;
    }
    if (cg && cg.blocked) {
      deny('offers_accept_credit_blocked', 'credit_blocked', { limit: cg.limit, open: cg.open, order: cg.order, after: cg.after, terms: cg.terms, mode: cg.mode });
      // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٩:٣٤م): الكود بيتاخد من البوابة زي ما هو، ولاحقة «الحد X والطلب Y»
      // بتظهر لما السبب حد ائتمان فعلاً (CREDIT_OVER_LIMIT) — أي سبب تاني (موافقة آجل ناقصة/منتهية/فوق
      // المبلغ) بيطلع برسالته الخاصة من غير لاحقة الحد. مفيش تغيير في أي منطق تاني هنا.
      const _limitReason = (cg.code === 'CREDIT_OVER_LIMIT');
      const e402 = new Error(String(cg.msg || '') + (_limitReason ? ' — الحد ' + String(cg.limit) + ' والطلب بيوصّل الالتزام لـ' + String(cg.after) + '. ارفع حد العميل أو خلّي الدفع كاش/عند التسليم.' : ''));
      e402.status = 402; e402.code = cg.code || 'CREDIT_OVER_LIMIT'; e402.extra = { code: cg.code || null, limit: cg.limit, open: cg.open, order: cg.order, after: cg.after, terms: cg.terms };
      throw e402;
    }
    if (cg && cg.ok === false && cg.code !== 'CREDIT_OVER_WARN') {
      // مش قادرين نحسب الحد (عرض مش موجود / عميل مش في الحسابات / قراءة فشلت) — منعدّيش في السكوت
      deny('offers_accept_credit_unevaluable', String(cg.code || 'credit_unevaluable'), { reason: cg.message || null });
      const e409 = new Error('بوابة الائتمان مش قادرة تحسب الحد: ' + String(cg.message || cg.code || '') + ' — مش هنقبل العرض قبل ما تتضح.');
      e409.status = 409; e409.code = cg.code || 'CREDIT_UNEVALUABLE';
      throw e409;
    }
    const isOver = !!(cg && cg.over);
    const noteParts = [];
    if (isBelow) noteParts.push('قبول تحت التكلفة: ' + whyBelow);
    if (isOver) noteParts.push('تجاوز حد الائتمان (وضع ' + String(cg.mode || '') + '): بعد الطلب ' + cg.after + ' على حد ' + cg.limit);
    D.db.prepare("UPDATE offers SET status='تم الاتفاق', approval='معتمد', approval_by=?, approval_at=?, approval_note=? WHERE code=?").run(me, at, noteParts.length ? noteParts.join(' · ') : null, code);
    D.audit(me, 'offers_accept', 'offers', code, { ip: ip || null, from: row.status, price: g ? g.price : null, cost: g ? g.cost : null, below: isBelow, credit_over: isOver, credit_mode: cg && cg.mode || null, credit_after: cg ? cg.after : null, credit_limit: cg ? cg.limit : null, credit_terms: cg ? cg.terms : null });
    send(res, 200, { ok: true, code: code, action: 'accept', status: 'تم الاتفاق', next: '#/offers/' + encodeURIComponent(code) });
    return true;
  }

  const why = String(body.reason || '').trim();
  if (why.length < 3) { deny('offers_reject_noreason', 'noreason'); throw bad('لازم سبب للرفض (٣ حروف على الأقل)'); }
  D.db.prepare("UPDATE offers SET status='مرفوض', reason=? WHERE code=?").run(why, code);
  D.audit(me, 'offers_reject', 'offers', code, { ip: ip || null, reason: why });
  send(res, 200, { ok: true, code: code, action: 'reject', status: 'مرفوض', reason: why });
  return true;
}

module.exports = { route, offerIssuedAt, offerExpiryHours, isOfferExpired };
