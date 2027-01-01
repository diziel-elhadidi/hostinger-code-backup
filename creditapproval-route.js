'use strict';
/**
 * creditapproval-route.js — المسار الداخلي لموافقة تأخير المستحقات (الآجل).
 *
 * مصدر القرار: محمد `289691877` (عبر main ٧:١٣م) — الآجل = غطاء: حد ائتمان ديزل حددته، أو موافقة
 * مورد/وكيل، أو شركة تقسيط. وmain ٧:٢١م: «الترتيب مقبول: (١) credit-gate ← (٤) المسار ← (٣) tripsplit»،
 * و«ملف جديد للراوتين + سطر تسجيل واحد في server.js — متلمسش أي راوت موجود ولا وسيط موجود».
 * وmain ٩:٣٨م: «حد كافي ⇒ آجل · موافقة مفتوحة ⇒ آجل حتى بحد صفر · الاتنين غايبين ⇒ كاش».
 *
 *   GET  /api/admin/credit-approval?offer=OF-1   → السجل المفتوح + الاستحقاق + هل يسمح
 *   POST /api/admin/credit-approval              → { action: open | cancel | extend | cover, ... }
 *
 * الصلاحية جوه الملف: المالك/الإدارة بس — المحاسب مرفوض (قرار محمد ٢٨ ديسمبر).
 */
const CA = require('./creditapproval');

const MANAGERS = ['admin', 'owner', 'management'];

function fail(res, send, e) {
  const st = Number(e && e.status) || 400;
  return send(res, st, { ok: false, code: (e && e.code) || 'BAD_REQUEST', message: String((e && e.message) || e) }), true;
}

function route(ctx) {
  const { p, method, u, send, readBody, forbid, req, res } = ctx;
  if (!Array.isArray(p)) return false;
  if (p[0] !== 'admin' || p[1] !== 'credit-approval') return false;
  const role = String((u && u.role) || '');
  if (MANAGERS.indexOf(role) < 0) throw forbid('موافقة الآجل للمالك/الإدارة بس.');

  const db = require('./db');
  const audit = (action, entity, code, detail) => { try { db.audit((u && u.username) || 'system', action, entity, code, detail); } catch (e) { /* التدقيق مايوقفش */ } };

  if (method === 'GET') {
    const q = String((ctx.url || '').split('?')[1] || '');
    const offer = decodeURIComponent((q.match(/(?:^|&)offer=([^&]*)/) || [])[1] || '');
    if (!offer) return send(res, 400, { ok: false, code: 'NO_OFFER', message: 'اكتب رقم الطلب.' }), true;
    CA.ensure(db.db);
    const rec = CA.activeFor(db.db, offer);
    let amount = null;
    try { const o = db.db.prepare('SELECT * FROM offers WHERE code=?').get(offer); if (o) amount = require('./credit-gate').orderValue(o); } catch (e) { amount = null; }
    const chk = rec ? CA.allowsTrip(rec, new Date().toISOString().slice(0, 10), amount) : { ok: false, why: 'NO_APPROVAL' };
    return send(res, 200, { ok: true, offer: offer, amount: amount, approval: rec ? {
      id: rec.id, status: rec.status, version: rec.version, client_days: rec.client_days, credit_amount: rec.credit_amount,
      supplier: rec.supplier, supplier_days: rec.supplier_days, agent: rec.agent, agent_days: rec.agent_days,
      opened_at: rec.opened_at, opened_by: rec.opened_by, due: CA.dueDateOf(rec), extension_of: rec.extension_of,
    } : null, allows: chk }), true;
  }

  if (method !== 'POST') return send(res, 405, { ok: false, code: 'METHOD', message: 'استخدم GET أو POST.' }), true;
  return (async () => {
    const b = (await readBody(req, 8000)) || {};
    const action = String(b.action || 'open');
    const by = (u && u.username) || null;
    const at = new Date().toISOString();
    try {
      CA.ensure(db.db);
      if (action === 'cancel') {
        const r = CA.cancel(db.db, b.id, by, b.note);
        audit('credit_approval_cancel', 'credit_approvals', String(b.id), { offer: r.offer, note: b.note || null });
        return send(res, 200, { ok: true, cancelled: true, id: r.id, status: r.status }), true;
      }
      if (action === 'extend') {
        const r = CA.extend(db.db, b.id, { role: role, client_days: b.client_days, credit_amount: b.credit_amount, note: b.note, parts: b.parts, by: by, at: at }, { managers: MANAGERS });
        audit('credit_approval_extend', 'credit_approvals', String(r.id), { offer: r.offer, version: r.version, extension_of: r.extension_of });
        return send(res, 200, { ok: true, id: r.id, version: r.version, due: CA.dueDateOf(r) }), true;
      }
      if (action === 'cover') {
        const r = CA.addExternalCover(db.db, { offer: b.offer, kind: b.kind, company: b.company, amount: b.amount, currency: b.currency, contract_no: b.contract_no, note: b.note, at: at, by: by });
        audit('credit_external_cover', 'external_covers', String(r.id), { offer: r.offer, kind: r.kind, amount: r.amount });
        return send(res, 200, { ok: true, id: r.id, offer: r.offer, kind: r.kind }), true;
      }
      if (action !== 'open') return send(res, 400, { ok: false, code: 'BAD_ACTION', message: 'action يجب أن تكون open/cancel/extend/cover.' }), true;
      const r = CA.open(db.db, { role: role, offer: b.offer, client: b.client, currency: b.currency, client_days: b.client_days, credit_amount: b.credit_amount, note: b.note, parts: b.parts, by: by, at: at }, { managers: MANAGERS });
      audit('credit_approval_open', 'credit_approvals', String(r.id), { offer: r.offer, client_days: r.client_days, credit_amount: r.credit_amount });
      return send(res, 200, { ok: true, id: r.id, offer: r.offer, due: CA.dueDateOf(r), version: r.version }), true;
    } catch (e) { return fail(res, send, e); }
  })();
}

module.exports = { route, MANAGERS };
