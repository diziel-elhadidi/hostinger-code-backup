'use strict';
// 2026-12-13 (قرار المالك): اختيار حساب الموظف في دخول جوجل — بدليل قاطع فقط، والغموض يبقى مرفوضًا.
// حساب واحد بالإيميل → هو. وأكثر من واحد → الحساب الذي يطابق google_sub الخاص به التوكن، وإن لم يطابق أي حساب أو طابق أكثر من واحد → رفض.
const D = require('../db');
function pick(rows, sub, opts) {
  const em = String((opts && opts.email) || '');
  if (rows.length === 1) return { u: rows[0] };
  const s = String(sub || '');
  const hit = s ? rows.filter(function (r) { return String(r.google_sub || '') === s; }) : [];
  if (hit.length === 1) {
    const u = hit[0];
    D.audit(u.username, 'google_staff_pick', 'users', u.username, { why: 'google_sub_match', email: em, candidates: rows.length, sub_matches: 1 });
    return { u: u };
  }
  D.audit(em, 'google_staff_rejected', 'users', em, { why: hit.length ? 'multiple_sub_match' : 'duplicate_email', candidates: rows.length, sub_matches: hit.length });
  return { reject: { why: hit.length ? 'multiple_sub_match' : 'duplicate_email', sub_matches: hit.length, candidates: rows.length, msg: hit.length ? 'أكتر من حساب مربوط بنفس حساب جوجل. اتصل بمدير النظام.' : 'هذا الإيميل مسجل على أكثر من حساب. تواصل مع مدير النظام.' } };
}
module.exports = { pick: pick };
