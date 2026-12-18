'use strict';
// moneytiers.js — 2026-12-18 (قرار محمد: «أي ثغرة مالية لا تنتظر قرارًا، تُقفل فورًا»)
// جدول سقوف الاعتماد المعتمد من محمد (١٣ ديسمبر ٢٠٢٦):
//   موظف عادي: يطلب فقط · مدير التشغيل: ٥٠٠٠ · مدير الحسابات: ٢٠٠٠٠
//   مدير النظام / المدير المالي: ١٠٠٠٠٠ · فوق ١٠٠٠٠٠: محمد (المالك)
// القاعدة في مكان واحد وقابلة للاختبار دون قاعدة بيانات: capOf + check.
// المالك (backupx.ownerNames) بلا سقف. أي دور غير مذكور في الجدول = سقف صفر (وليس بلا سقف).

const TIERS = [
  { role: 'operations', lead: true, cap: 5000, label: 'مدير التشغيل' },
  // 2026-12-18 (قرار محمد: «محاسب يعتمد ومديره يراجع وراه»): المحاسب العادي له سقف اعتماد،
  // وكل اعتماد له يدخل قائمة مراجعة المدير لاحقًا — لا ينتظر موافقة مسبقة.
  { role: 'accountant', lead: false, cap: 20000, label: 'محاسب' },
  { role: 'accountant', lead: true, cap: 20000, label: 'مدير الحسابات' },
  { role: 'admin', lead: false, cap: 100000, label: 'مدير النظام' },
  { role: 'fin_mgr', lead: false, cap: 100000, label: 'المدير المالي' },
  { role: 'executive', lead: false, cap: 100000, label: 'المدير التنفيذي' },
];
const OWNER_ONLY_ABOVE = 100000;

// المالك: من دالة isOwner في النظام (backupx) أو من opts.isOwner في الاختبار.
function isOwnerUser(u, opts) {
  if (opts && typeof opts.isOwner === 'function') { try { return !!opts.isOwner(u); } catch (e) { return false; } }
  try { return !!require('./backupx').isOwner(u); } catch (e) { return false; }
}

// سقف المستخدم بالجنيه. null = بلا سقف (المالك فقط).
function capOf(user, opts) {
  const u = user || {};
  if (isOwnerUser(u, opts)) return null;
  const role = String(u.role || '');
  const lead = !!u.lead;
  const t = TIERS.find((x) => x.role === role && (x.lead ? lead : true));
  return t ? t.cap : 0;
}

function nextLabel(cap) {
  if (cap == null) return null;
  if (cap < 20000) return 'مدير الحسابات (٢٠٬٠٠٠)';
  if (cap < 100000) return 'مدير النظام أو المدير المالي (١٠٠٬٠٠٠)';
  return 'محمد (المالك) — فوق ١٠٠٬٠٠٠';
}

// {ok:true} أو {ok:false, cap, msg}
function check(user, amount, opts) {
  const cap = capOf(user, opts);
  const amt = Number(amount) || 0;
  if (cap == null) return { ok: true, cap: null, amount: amt };
  if (amt <= cap) return { ok: true, cap: cap, amount: amt };
  const who = String((user && (user.name || user.username)) || '');
  return {
    ok: false, cap: cap, amount: amt,
    msg: 'المبلغ ' + amt.toLocaleString('en-US') + ' جنيه فوق سقف اعتمادك (' + cap.toLocaleString('en-US') + ' جنيه' + (who ? ' لـ' + who : '') + '). يرفعه ' + nextLabel(cap) + '.',
  };
}

module.exports = { TIERS, OWNER_ONLY_ABOVE, capOf, check, nextLabel };
