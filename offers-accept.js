'use strict';
// PH-OPSACCEPT — مسار قبول طلب الأوبريشن (قرار محمد 2026-12-10 عبر Main)
// POST /api/offers/:code/accept   body: { action: 'claim'|'accept'|'reject', reason? }
// claim  = خده لنفسي (ops_owner = المستخدم الحالي، بشرط إن محدش ماسكه)
// accept = نقل الحالة لـ«تم الاتفاق» — مابيعملش نقلة، بيرجّع لينك شاشة النقلة
// reject = رفض بسبب إجباري
// الصلاحية من meta: M.entities.offers.accept (مش update)
// كل محاولة (نجحت أو اترفضت) بتتكتب في audit — مطلب Main 2026-12-10
const D = require('./db');
const M = require('./meta');

const OPEN_STATUSES = ['جديد', 'قيد التسعير', 'مرسل للعميل'];

function allowed(u) {
  const a = (M.entities && M.entities.offers && M.entities.offers.accept) || [];
  return !!(u && a.includes(u.role));
}

// صلاحية منفصلة: القبول تحت التكلفة أو فوق حد الائتمان
function canOverride(u) {
  const roles = (M.entities && M.entities.offers && M.entities.offers.acceptOverride) || [];
  return !!(u && roles.includes(u.role));
}

// الطلب المكتوب: مدير التشغيل أو المدير المالي بيطلبوا، ومدير النظام أو المدير التنفيذي بيعتمدوا
function canRequest(u) { return !!(u && (u.role_full === 'ops_mgr' || u.role === 'fin_mgr')); }
// الجدول بيتعمل بـmigrate-offer-override.js بس. من غيره طلب التجاوز مقفول، والقبول والرفض شغالين عادي
function hasRequests() { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='offer_override_requests'").get(); }
function pendingRequest(code) { if (!hasRequests()) return null; return D.db.prepare("SELECT * FROM offer_override_requests WHERE offer=? AND status='pending' ORDER BY id DESC LIMIT 1").get(code) || null; }
function closeRequests(code, status, by, note) { if (hasRequests()) D.db.prepare("UPDATE offer_override_requests SET status=?, decided_by=?, decided_at=?, decide_note=? WHERE offer=? AND status='pending'").run(status, by, D.now(), note || null, code); }

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf, ip } = ctx;
  if (!(p && p[0] === 'offers' && p[1] && (p[2] === 'accept' || p[2] === 'cost' || p[2] === 'override'))) return false;
  if (p[2] === 'override') {   // طلبات التجاوز على العرض: للي طلب وللي بيعتمد
    if (method !== 'GET') throw bad('GET فقط');
    if (!canOverride(u) && !canRequest(u)) throw forbid('طلبات التجاوز للمديرين بس');
    if (!hasRequests()) throw bad('طلب التجاوز لسه مش متفعّل على السيرفر ده');
    const rows = D.db.prepare('SELECT * FROM offer_override_requests WHERE offer=? ORDER BY id DESC').all(String(p[1] || ''));
    send(res, 200, rows.length ? { rows } : { rows, message: 'مفيش طلبات تجاوز على العرض ده' }); return true;
  }
  if (p[2] === 'cost') {   // 2026-12-10: تقدير التكلفة للواجهة قبل القبول (حقل السبب الإجباري)
    if (method !== 'GET') throw bad('GET فقط');
    let g = null; try { g = require('./offer-cost').estimate(String(p[1] || '')); } catch (e) { g = null; }
    if (!g || !g.ok) throw nf('الطلب مش موجود');
    send(res, 200, g); return true;
  }
  const me = String((u && u.username) || 'anon');
  const code = String(p[1] || '');
  const deny = (action, why, detail) => {
    try { D.audit(me, action, 'offers', code || null, Object.assign({ ip: ip || null, reason: why }, detail || {})); } catch (e) {}
  };
  if (method !== 'POST') { deny('offers_accept_denied', 'method'); throw bad('POST فقط'); }
  let body = {};
  try { body = (await readBody(req)) || {}; } catch (e) { body = {}; }
  const action = String(body.action || '');
  if (action === 'request_override') {
    if (!canRequest(u)) { deny('offers_override_request_denied', 'role', { role: (u && (u.role_full || u.role)) || null }); throw forbid('طلب التجاوز بيتكتب من مدير التشغيل أو المدير المالي بس'); }
    if (!hasRequests()) throw bad('طلب التجاوز لسه مش متفعّل على السيرفر ده');
    const offer = D.db.prepare('SELECT code,status FROM offers WHERE code=?').get(code);
    if (!offer) throw nf('الطلب مش موجود');
    if (!OPEN_STATUSES.includes(String(offer.status || ''))) throw bad('الطلب مش في حالة مفتوحة (' + offer.status + ')');
    const reason = String(body.reason || '').trim().slice(0, 500);
    if (reason.length < 5) throw bad('اكتب سبب طلب التجاوز');
    let g = null; try { g = require('./offer-cost').estimate(code); } catch (e) {}
    let cg = null; try { cg = require('./credit-gate').check(code); } catch (e) {}
    const below = !!(g && g.ok && g.below), over = !!(cg && cg.ok && cg.over);
    if (!below && !over) throw bad('الطلب ده مش تحت التكلفة ولا فوق حد الائتمان، فمش محتاج تجاوز');
    if (pendingRequest(code)) throw bad('فيه طلب تجاوز مستني الاعتماد على العرض ده');
    const detail = { below, over, price: g ? g.price : null, cost: g ? g.cost : null, limit: cg && cg.ok ? cg.limit : null, after: cg && cg.ok ? cg.after : null };
    const added = D.db.prepare('INSERT INTO offer_override_requests(offer,requested_by,requested_role,reason,detail,created_at) VALUES(?,?,?,?,?,?)').run(code, me, u.role_full || u.role, reason, JSON.stringify(detail), D.now());
    D.audit(me, 'offers_override_request', 'offers', code, Object.assign({ ip: ip || null, reason }, detail));
    try { const NT = require('./notify'); NT.notify(NT.staffExact(['admin', 'executive']), { title: 'طلب تجاوز مستني اعتمادك', body: code + ': ' + reason, url: '/staff/#/offers/' + encodeURIComponent(code), tag: 'override-' + code }); } catch (e) { console.error('override notify', e.message); }
    send(res, 200, { ok: true, id: Number(added.lastInsertRowid), status: 'pending', message: 'الطلب اتسجل ومستني اعتماد مدير النظام أو المدير التنفيذي' }); return true;
  }
  if (!allowed(u)) { deny('offers_accept_denied', 'role', { role: (u && u.role) || null }); throw forbid('مالكش صلاحية قبول الطلبات'); }
  if (!['claim', 'accept', 'reject'].includes(action)) { deny('offers_accept_denied', 'action', { action: action }); throw bad('action لازم تكون claim أو accept أو reject'); }
  const row = D.db.prepare('SELECT code,status,ops_owner FROM offers WHERE code=?').get(code);
  if (!row) { deny('offers_accept_denied', 'notfound'); throw nf('الطلب مش موجود'); }
  if (!OPEN_STATUSES.includes(String(row.status || ''))) { deny('offers_accept_denied', 'status', { status: row.status }); throw bad('الطلب مش في حالة مفتوحة (' + row.status + ')'); }
  const at = D.now();

  if (action === 'claim') {
    const r = D.db.prepare("UPDATE offers SET ops_owner=?, ops_claimed_at=? WHERE code=? AND (ops_owner IS NULL OR ops_owner='')").run(me, at, code);
    D.bump();   // من غيرها الشاشات بتفضل على الحالة القديمة
    if (!r.changes) {
      D.audit(me, 'offers_claim_conflict', 'offers', code, { ip: ip || null, owner: row.ops_owner || null });
      send(res, 409, { error: 'حد خد الطلب قبلك' });
      return true;
    }
    D.audit(me, 'offers_claim', 'offers', code, { ip: ip || null });
    send(res, 200, { ok: true, code: code, action: 'claim', ops_owner: me });
    return true;
  }

  if (String(row.ops_owner || '') !== me && !(action === 'accept' && canOverride(u))) { deny('offers_accept_denied', 'not_owner', { action: action, owner: row.ops_owner || null }); throw forbid('الطلب مش ماسكه — خده لنفسك الأول'); }

  if (action === 'accept') {
    // البيع بأقل من التكلفة: تحذير وسبب إجباري مش منع (قرار محمد ١٠ ديسمبر). حد الائتمان تحت لسه محتاج تجاوز.
    let g = null; try { g = require('./offer-cost').estimate(code); } catch (e) {}
    const asked = canOverride(u) ? pendingRequest(code) : null;   // المعتمِد من غير سبب = سبب الطلب المكتوب
    const whyBelow = String(body.reason || '').trim() || (asked ? asked.reason : '');
    const isBelow = !!(g && g.ok && g.below);
    const needsOverride = () => { throw forbid('القبول فوق حد الائتمان لمدير النظام والمدير التنفيذي بس. مدير التشغيل أو المدير المالي يكتب طلب تجاوز، والاعتماد من فوقهم.'); };
    if (isBelow && whyBelow.length < 5) {
      deny('offers_accept_below_cost', 'below_cost', { price: g.price, cost: g.cost, src: g.src });
      throw bad('السعر (' + g.price + ') أقل من التكلفة المتوقعة (' + g.cost + ' — ' + g.src + '). لو لازم تقبله اكتب سبب القبول تحت التكلفة (٥ حروف على الأقل).');
    }
    if (isBelow) deny('offers_accept_below_cost_override', 'override', { price: g.price, cost: g.cost, src: g.src, reason: whyBelow });
    // 2026-12-10 (البند ٣): حد الائتمان — الطلب اللي هيعدّي الحد محتاج موافقة مكتوبة وبتتسجل
    let cg = null; try { cg = require('./credit-gate').check(code); } catch (e) {}
    const isOver = !!(cg && cg.ok && cg.over);
    if (isOver && !canOverride(u)) { deny('offers_accept_credit_over', 'no_override', { limit: cg.limit, after: cg.after }); needsOverride(); }
    if (isOver && whyBelow.length < 5) {
      deny('offers_accept_credit_over', 'credit_over', { limit: cg.limit, open: cg.open, order: cg.order, after: cg.after, ratio: cg.ratio });
      throw bad('العميل ' + (cg.client_name || cg.client) + ' بعده الطلب ده هيبقى عليه ' + cg.after + ' على حد ائتمان ' + cg.limit + ' (×' + cg.ratio + '). مش هيتقبل من غير سبب مكتوب — اكتب السبب في نفس الخانة.');
    }
    if (isOver) deny('offers_accept_credit_override', 'override', { limit: cg.limit, open: cg.open, order: cg.order, after: cg.after, ratio: cg.ratio, reason: whyBelow });
    const noteParts = [];
    if (isBelow) noteParts.push('قبول تحت التكلفة: ' + whyBelow);
    if (isOver) noteParts.push('تجاوز حد الائتمان: ' + whyBelow + ' (بعد الطلب ' + cg.after + ' على حد ' + cg.limit + ')');
    D.db.prepare("UPDATE offers SET status='تم الاتفاق', approval='معتمد', approval_by=?, approval_at=?, approval_note=? WHERE code=?").run(me, at, noteParts.length ? noteParts.join(' · ') : null, code);
    D.bump();   // من غيرها الشاشات بتفضل على الحالة القديمة
    closeRequests(code, 'approved', me, null);
    D.audit(me, 'offers_accept', 'offers', code, { ip: ip || null, from: row.status, price: g ? g.price : null, cost: g ? g.cost : null, below: isBelow, credit_over: isOver, credit_after: cg && cg.ok ? cg.after : null, credit_limit: cg && cg.ok ? cg.limit : null });
    send(res, 200, { ok: true, code: code, action: 'accept', status: 'تم الاتفاق', next: '#/offers/' + encodeURIComponent(code) });
    return true;
  }

  const why = String(body.reason || '').trim();
  if (why.length < 3) { deny('offers_reject_noreason', 'noreason'); throw bad('لازم سبب للرفض (٣ حروف على الأقل)'); }
  D.db.prepare("UPDATE offers SET status='مرفوض', reason=? WHERE code=?").run(why, code);
  D.bump();   // من غيرها الشاشات بتفضل على الحالة القديمة
  closeRequests(code, 'rejected', me, why);
  D.audit(me, 'offers_reject', 'offers', code, { ip: ip || null, reason: why });
  send(res, 200, { ok: true, code: code, action: 'reject', status: 'مرفوض', reason: why });
  return true;
}

module.exports = { route };
