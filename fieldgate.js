'use strict';
// ============================================================================
// 2026-12-21 (قرار محمد): الحقل المحسوب أو المخفي داخل النظام مش بيتكتب من الراوت.
//   الراوت القديم كان بيتخطاه ويرجّع 200 — يعني «تم» وهو ما عملش حاجة. ده أسوأ من الرفض.
//   الوحدة دي بتقول أي حقول العميل بعت لها قيمة مختلفة عن المخزّن، والراوت يرفض بيها.
// ============================================================================
function ignoredWrites(fields, body, existing) {
  const list = Array.isArray(fields) ? fields : [];
  const b = body && typeof body === 'object' ? body : {};
  return list.filter((f) => {
    if (!f || !f.k) return false;
    if (!(f.computed || f.noform || f.auto)) return false;
    if (!Object.prototype.hasOwnProperty.call(b, f.k)) return false;
    const ov = existing ? existing[f.k] : undefined;
    return String(ov == null ? '' : ov) !== String(b[f.k] == null ? '' : b[f.k]);
  });
}

// fieldgate.js — بوابة صلاحية الحقل في prepare() (كانت مكتوبة جوه server.js:481)
//
// PORTAL-FAKE-SALES-ROLE: بوابة العميل كانت بتبعت { role:'sales' } عشان تعدّي بوابة
// الرول في prepare(). النتيجة إن الرول المزوّر هو اللي بيحدد الحقول القابلة للكتابة،
// والعميل بيتحسب «مبيعات» في التدقيق وإسناد المبيعات والتقارير.
//
// القاعدة الصح: القايمة الصريحة (allowFields) بتحمي، مش الرول. البوابة بتبعت رول
// المستخدم الحقيقي + أسماء الحقول المسموحة بالاسم. أي حقل مش في القايمة بيرجع
// لحكم الرول الأصلي — يعني مفيش توسيع صلاحية، بس مفيش انتحال شخصية كمان.
function canWriteField(f, u, def, existing, opts) {
  const allow = opts && Array.isArray(opts.allowFields) && opts.allowFields.includes(f.k);
  if (allow) return true;
  const roles = f.edit || (def && def.editDefault) || (existing ? (def && def.update) : (def && def.create)) || [];
  // OPS-MGR-DRIVER-FILE (٢ يناير ٢٠٢٧، قرار محمد): «مدير التشغيل» بيتطبّع لـoperations + lead
  // (roles.js LEAD)، فمقارنة الدور الخام عمرها ما هتطابق 'ops_mgr'. القايمة لو فيها '<base>_mgr'
  // والقائد هو قائد نفس القسم ⇒ مسموح. مفيش توسيع لأي دور تاني، ومفيش لمس لحقول الاعتماد أو الفلوس
  // إلا لو حقل بعينه سمح بده صريح.
  const _R = require('./roles');
  const _nv = _R.normalizeRole(u && u.role);
  const _lead = !!((u && u.lead) || _nv.lead);
  // اسم دور القائد مش دايمًا '<base>_mgr' (operations ⇒ ops_mgr) — بنقراه من خريطة roles.LEAD نفسها.
  const _leadKey = Object.keys(_R.LEAD || {}).find((k) => _R.LEAD[k] === _nv.role) || null;
  const _leadMgr = !!(_lead && _leadKey && roles.includes(_leadKey));
  if (!roles.includes(u && u.role) && !roles.includes(_nv.role) && !_leadMgr) return false;
  if (f.not && f.not.includes(u && u.role)) return false;
  return true;
}

module.exports = { ignoredWrites, canWriteField };
