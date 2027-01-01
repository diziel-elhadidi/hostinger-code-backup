'use strict';
// رسائل المستخدم بمفاتيح ومعاملات (قرار محمد 2026-12-15 عبر Main)
// المفتاح إنجليزي ثابت: للمقارنة في التطبيق وللترجمة على الجهاز. المعاملات بترجع في error_params.
// النص العربي كما هو (صفر تغيير في الذي يراه المستخدم)، والإنجليزي مكتوب بيد وتوجيهي: يقول للمستخدم ماذا يفعل.
const CAT = {
  AGENT_TRUCK_LINKED_OTHER: {
    ar: '{code} مربوط بالوكيل {agent}. فك الربط الأول.',
    en: 'Truck {code} is already linked to agent {agent}. Unlink it from that agent first, then link it here.',
  },
  DRIVER_PHONE_TAKEN: {
    ar: 'الرقم {phone} مسجّل على حساب آخر',
    en: 'The number {phone} is already used by another account. Use a different number, or ask support to move it to this driver.',
  },
  TEAM_LIMIT_REACHED: {
    ar: 'الحد الأقصى {max} حساب للمؤسسة. عطّل حساباً قديماً أو تواصل مع الشركة.',
    en: 'Your company has reached its limit of {max} accounts. Deactivate an old account to add a new one, or contact us to raise the limit.',
  },
  ORDER_ALREADY_SUBMITTED: {
    ar: 'هذا الطلب مسجّل عندنا بالفعل برقم {code} ولا يزال قيد المراجعة — لا تحتاج إلى إرساله مرة أخرى، وستجده في «طلباتي». وإن أردت طلبًا مختلفًا فغيّر بياناته، وإن كانت هذه إعادة إرسال لنفس الطلب فأرسل نفس Idempotency-Key.',
    en: 'This request is already with us as {code} and is still under review, so you do not need to send it again; you will find it under "My requests". To send a different request, change its details. If this is a retry of the same request, send the same Idempotency-Key.',
  },
  PLACE_CODE_UNKNOWN: {
    ar: '{field}: المكان ({code}) مش من أماكن النظام المسجّلة — اختار المكان من البحث',
    en: '{field}: place {code} is not one of the registered places — pick the place from search',
  },
  TRAILER_TAKEN_BY_SUPPLIER: {
    ar: 'المقطورة {trailer} مسجّلة لمورد تاني',
    en: 'Trailer {trailer} is already registered to another supplier. Ask that supplier to release it first, or use a different trailer.',
  },
};
function fill(tpl, params) { return String(tpl).replace(/\{(\w+)\}/g, (m, k) => (params && params[k] != null ? String(params[k]) : m)); }
function text(key, params, lang) { const e = CAT[key]; if (!e) return null; return fill(lang === 'en' ? e.en : e.ar, params); }
// err: بيبني الخطأ بنفس دالة bad بتاعة المسار، وبيلزق عليه المفتاح والمعاملات والإنجليزي
function err(key, params, bad) {
  const ar = text(key, params, 'ar');
  if (!ar) throw new Error('msgs: مفتاح غير معروف ' + key);
  const e = bad(ar);
  e.code = key; e.params = params || {}; e.en = text(key, params, 'en');
  e.extra = Object.assign({}, e.extra, { error_params: params || {} });
  return e;
}
module.exports = { CAT, text, err, fill };
