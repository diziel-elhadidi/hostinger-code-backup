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
  const row = D.db.prepare('SELECT code,status,ops_owner FROM offers WHERE code=?').get(code);   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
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
    //     2026-12-10 (البند ٣): حد الائتمان — الطلب الذي سيتجاوز الحد يحتاج موافقة مكتوبة وتُسجَّل
    let cg = null; try { const _CG = require('./credit-gate'); const _of = D.db.prepare('SELECT * FROM offers WHERE code=?').get(code); cg = _CG.check(_of && _of.client, _CG.orderValue(_of || {})); } catch (e) { if (process.env.DZ_DEBUG_CG) console.error('cg', e && e.message); }   // ٢٥ ديسمبر: البوابة كانت بتتنادى بكود العرض مش بكود العميل — فماكانتش بتلاقي حد
    const isOver = !!(cg && cg.ok && cg.over);
    if (isOver && whyBelow.length < 5) {
      deny('offers_accept_credit_over', 'credit_over', { limit: cg.limit, open: cg.open, order: cg.order, after: cg.after, ratio: cg.ratio });
      throw bad('العميل ' + (cg.client_name || cg.client) + ' بعده سيكون هذا الطلب عليه ' + cg.after + ' على حد ائتمان ' + cg.limit + ' (×' + cg.ratio + '). لن يُقبل بدون سبب مكتوب — اكتب السبب في نفس الخانة.');
    }
    if (isOver) deny('offers_accept_credit_override', 'override', { limit: cg.limit, open: cg.open, order: cg.order, after: cg.after, ratio: cg.ratio, reason: whyBelow });
    const noteParts = [];
    if (isBelow) noteParts.push('قبول تحت التكلفة: ' + whyBelow);
    if (isOver) noteParts.push('تجاوز حد الائتمان: ' + whyBelow + ' (بعد الطلب ' + cg.after + ' على حد ' + cg.limit + ')');
    // 2026-12-25 (قرار محمد ٦:٤٥ م): بوابة اعتماد السعر على الانتقال لـ«تم الاتفاق» — من البوابة كمان.
    // القبول ده بيكتب الحالة بـSQL مباشر (مش D.update)، فالبوابة بتتنادى هنا صراحةً.
    try { require('./priceapprove').requireApproved(D.db.prepare('SELECT code, price, unit_price FROM offers WHERE code=?').get(code)); }
    catch (e1) { deny('offers_accept_denied', 'price_not_approved', { price: row.price, status: row.status }); throw e1; }
    D.db.prepare("UPDATE offers SET status='تم الاتفاق', approval='معتمد', approval_by=?, approval_at=?, approval_note=? WHERE code=?").run(me, at, noteParts.length ? noteParts.join(' · ') : null, code);
    D.audit(me, 'offers_accept', 'offers', code, { ip: ip || null, from: row.status, price: g ? g.price : null, cost: g ? g.cost : null, below: isBelow, credit_over: isOver, credit_after: cg && cg.ok ? cg.after : null, credit_limit: cg && cg.ok ? cg.limit : null });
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

module.exports = { route };
