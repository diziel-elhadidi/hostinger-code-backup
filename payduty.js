'use strict';
// payduty.js — UJ-RC-SOD (فصل المهام على المدفوعات)
// قرار محمد 2026-12-22 (218010972): نفس الموظف مايسجّلش دفعة ويعتمدها — منع، مش مراقبة.
// القاعدة كانت مكتوبة جوّه server.js (مسار اعتماد القيود) من قبل، واتنقلت هنا عشان تبقى قابلة للاختبار
// ومكان واحد بيتنادى منه — نفس درس paygate المكرر.
function norm(v) { return String(v == null ? '' : v).trim(); }

// بيرجّع { ok, why, message } — ok:false يعني الاعتماد ممنوع
function approveBlocked(row, u) {
  const maker = norm(row && (row.created_by || row.reported_by));
  const checker = norm(u && (u.username || u.name));
  if (!maker || !checker) return { ok: true, why: 'NO_MAKER', maker: maker || null, checker: checker || null };
  if (maker !== checker) return { ok: true, why: 'DIFFERENT', maker, checker };
  return {
    ok: false,
    why: 'SAME_USER',
    maker, checker,
    message: 'القيد الذي سجلته بنفسك يجب أن يعتمده شخص آخر (مدير الحسابات أو مدير النظام).',
  };
}

// بيرمي 403 لو نفس الشخص — يُستخدم في مسار الاعتماد
function assertNotSelf(row, u) {
  const r = approveBlocked(row, u);
  if (r.ok) return r;
  const e = new Error(r.message);
  e.status = 403; e.code = 'SOD_SAME_USER';
  throw e;
}

module.exports = { approveBlocked, assertNotSelf };
