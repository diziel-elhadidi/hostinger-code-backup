// authgate.js — بوابة الجلسة على كود ثابت، مش على نص رسالة (AUTH-GATE-KEYED-ON-MESSAGE · ١ يناير ٢٠٢٧)
// ============================================================================
// العيب: ٩ مواضع في app.js كانت بتقارن e.message === 'سجّل الدخول'.
//   السيرفر بيحط error_en على كل رسالة (server.js:220 من errtext)، وerrMsgOf بيرجّعه في الواجهة
//   الإنجليزية ("Please sign in") ⇒ المقارنة بتكذب وكل بوابات الجلسة بتقع.
//   وأسوأ: السيرفر بيستخدم صيغتين — 'سجّل الدخول' و'سجّل الدخول الأول.' — فالتانية ماكانتش
//   بتطابق حتى بالعربي. يعني العيب كان بيضرب المستخدم العربي كمان.
// الحل: السيرفر بيبعت 401 + code:'AUTH_REQUIRED' (ثابت مهما كانت اللغة)، والواجهة بتقارن الكود.
// ============================================================================
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzAuth = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
  var AUTH_CODE = 'AUTH_REQUIRED';
  // البوابة: 401 (الحالة القياسية) أو الكود الثابت (لو الحالة اتغيّرت أو الرسالة اتبدّلت)
  function authGate(e) {
    if (!e) return false;
    if (Number(e.status) === 401) return true;
    if (String(e.code || '') === AUTH_CODE) return true;
    if (e.data && String(e.data.code || '') === AUTH_CODE) return true;
    if (e.data && Number(e.data.status) === 401) return true;
    return false;
  }
  // إيرور الجلسة اللي الواجهة بترميه بنفسها: بيحمل الحالة والكود، والرسالة للعرض بس
  function authError(msg) { var x = new Error(msg || 'سجّل الدخول'); x.status = 401; x.code = AUTH_CODE; return x; }
  return { AUTH_CODE: AUTH_CODE, authGate: authGate, authError: authError };
});
