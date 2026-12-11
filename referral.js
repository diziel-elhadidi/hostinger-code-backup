'use strict';
// ============================================================================
// أكواد الإحالة — قرار محمد عبر Main 2026-12-11 (الرن الأول: أ + ب)
//   (أ) الموظف يصدر كود لعميل أو مالك عربية، زي ما بيصدر للسواق والمورد والوكيل.
//   (ب) كل حساب ليه كود شخصي ثابت ولينك — من نفس جدول referral_codes (مصدر واحد للحقيقة).
//   الرن التاني (ج + د) هيستهلك الكود في التسجيل ويسجل الإحالة اللي المكافأة بتتحسب منها.
//   المسارات:
//     GET  /api/referral/me            كودي الشخصي + اللينك (أي حساب مسجّل)
//     GET  /api/referral/codes         قايمة الأكواد (موظف)
//     POST /api/referral/codes         { kind, phone, note } إصدار (موظف)
//     POST /api/referral/codes/:id/revoke   إلغاء (موظف)
// ============================================================================
const D = require('./db');
const C = require('./codes');

const ISSUE_ROLES = ['admin', 'executive', 'sales', 'sales_mgr', 'data', 'operations', 'ops_mgr'];
const isIssuer = (u) => !!u && ISSUE_ROLES.includes(u.role);

function rowOf(r) {
  const v = C.view(r);
  return Object.assign(v, { personal: !!r.multi, uses: r.uses || 0, owner_user: r.owner_user || null, link: r.multi ? C.linkOf(r) : '' });
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid } = ctx;
  if (p[0] !== 'referral' || !u) return false;
  if (method === 'GET' && p[1] === 'me') return send(res, 200, C.personal(u)), true;
  if (p[1] === 'rewards') {
    if (!isIssuer(u)) throw forbid();
    if (method === 'GET') return send(res, 200, C.rewards()), true;
    if (method === 'POST' && p[3] === 'review') {
      const b = (await readBody(req)) || {};
      return send(res, 200, { ok: true, reward: C.reviewReward(Number(p[2]), { action: String(b.action || ''), note: b.note, by: u.username }) }), true;
    }
  }
  if (p[1] !== 'codes') return false;
  if (!isIssuer(u)) throw forbid();
  if (method === 'GET') {
    const rows = D.db.prepare('SELECT * FROM referral_codes ORDER BY id DESC LIMIT 500').all().map(rowOf);
    const kinds = Object.keys(C.KINDS).map((k) => ({ key: k, name: C.KIND_NAMES[k], required: C.required(k) }));
    return send(res, 200, { kinds, codes: rows }), true;
  }
  if (method === 'POST' && p[3] === 'revoke') {
    const id = Number(p[2]); if (!Number.isFinite(id)) throw bad('كود غير معروف');
    const r = C.revoke(id, u.username); if (r === null) throw bad('الكود مش موجود');
    return send(res, 200, { ok: true, revoked: r }), true;
  }
  if (method === 'POST' && !p[2]) {
    const b = (await readBody(req)) || {};
    const r = C.issue({ kind: String(b.kind || ''), phone: String(b.phone || '').replace(/\D/g, ''), agent: b.agent, by: u.username, note: b.note, bad });
    return send(res, 200, { ok: true, code: rowOf(r), text: C.whatsappText(r) }), true;
  }
  return false;
}

module.exports = { route, rowOf, isIssuer, onTripClosed: C.onTripClosed };
