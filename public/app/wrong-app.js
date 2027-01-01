/* LOGIN-SILENT-FAIL-06 — قرار محمد ١ يناير ٢٠٢٧ ٣:١١: «توجه إلي نوع التطبيق وخلاص»
   ----------------------------------------------------------------------------
   لما /api/meta يرد 403 بـwrong_app، الحساب على تطبيق تاني. المطلوب: تحويل فوري
   للتطبيق اللي السيرفر سمّاه — من غير أي رسالة ولا زرار ولا انتظار.
   الاستثناء الوحيد: لو التحويل نفسه فشل (مفتاح تطبيق مش معروف، أو المتصفح رفض
   التحويل، أو الصفحة لسه مكانها بعد مهلة قصيرة) — رسالة قصيرة واحدة وبس.

   الملف مستقل عن app.js عشان يتفحص بـnode لوحده: التخزين والموقع بيتحكموا من بره.
   ---------------------------------------------------------------------------- */
(function () {
  'use strict';
  // STAFF-LOGIN-NO-ROUTE (٢ يناير ٢٠٢٧): كان بيحوّل على '/' + key + '/' — يعني /staff/ و/client/
  //   و/partner/، ومفيش أي تطبيق على المسارات دي. التطبيقات الحقيقية تحت /app/<name>/ (public/app/).
  //   النتيجة كانت: الموظف يدخل بحسابه، يتحوّل على مسار مش موجود، يرجع لنفس شاشة الدخول، ومايشوفش
  //   أي طريق لتطبيقه. الخريطة دي من مجلدات public/app/ نفسها.
  var PATHS = { client: '/app/client/', supplier: '/app/partner/', driver: '/app/partner/', partner: '/app/partner/', staff: '/app/staff/', agent: '/app/partner/' };
  var NAMES = { client: 'تطبيق العميل', supplier: 'تطبيق الشريك', driver: 'تطبيق السائق', partner: 'تطبيق الشريك', staff: 'تطبيق الموظفين', agent: 'تطبيق الوكيل' };
  var KNOWN = { client: 1, supplier: 1, driver: 1, agent: 1, staff: 1, partner: 1 };
  var MSG = {
    ar: 'الحساب ده على تطبيق تاني — افتحه من المتصفح.',
    en: 'This account belongs to another app — open it in the browser.'
  };
  var WAIT = 3000;   // لو الصفحة لسه مكانها بعد المهلة، يبقى التحويل ماحصلش

  function lang() {
    try {
      var l = (document.documentElement && document.documentElement.getAttribute('lang')) || '';
      if (/^en/i.test(l)) return 'en';
      if (/^ar/i.test(l)) return 'ar';
    } catch (e) { }
    try { return /^en/i.test(navigator.language || '') ? 'en' : 'ar'; } catch (e) { return 'ar'; }
  }

  // رسالة قصيرة واحدة — بتستخدم toast التطبيق لو موجود، وإلا نص ثابت في الصفحة
  // رسالة الفشل بقت بتدي طريق: زرار للينك التطبيق الصح بدل نص ومفيش حاجة تتعمل
  function failFor(key) {
    var url = PATHS[key] || '';
    var msg = MSG[lang()];
    try {
      if (typeof window.toast === 'function') { window.toast(msg, true); } else { shortFail(); }
    } catch (e) { shortFail(); }
    if (!url) return false;
    try {
      var old = document.getElementById('dz-wrong-app-link');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var a = document.createElement('a');
      a.id = 'dz-wrong-app-link';
      a.href = url;
      a.textContent = (NAMES[key] || 'التطبيق الصح') + ' ←';
      a.style.cssText = 'position:fixed;inset-inline:0;bottom:16px;margin:auto;max-width:520px;z-index:9999;display:block;text-align:center;background:#0d6efd;color:#fff;padding:12px 16px;border-radius:10px;font-weight:700;text-decoration:none';
      (document.body || document.documentElement).appendChild(a);
    } catch (e) { }
    return false;
  }
  function shortFail() {
    var msg = MSG[lang()];
    try { if (typeof window.toast === 'function') { window.toast(msg, true); return; } } catch (e) { }
    try {
      var el = document.getElementById('dz-wrong-app-msg');
      if (!el) {
        el = document.createElement('div');
        el.id = 'dz-wrong-app-msg';
        el.setAttribute('role', 'alert');
        el.style.cssText = 'position:fixed;inset-inline:0;bottom:16px;margin:auto;max-width:520px;z-index:9999;background:#b00020;color:#fff;padding:12px 16px;border-radius:10px;font-weight:600;text-align:center';
        (document.body || document.documentElement).appendChild(el);
      }
      el.textContent = msg;
    } catch (e) { }
  }

  // بترجّع true لو التحويل اتعمل، false لو فشل (والرسالة القصيرة اتعرضت)
  function go(reply) {
    var key = String((reply && reply.app) || '').trim().toLowerCase();
    var here = '';
    try { here = String(location.pathname || ''); } catch (e) { }
    if (!KNOWN[key] || !PATHS[key]) { failFor(key); return false; }
    var url = PATHS[key];
    try { location.replace(url); } catch (e) { failFor(key); return false; }
    // الحارس: لو لسه في نفس الصفحة بعد المهلة، التحويل ماحصلش
    try {
      setTimeout(function () {
        var now = '';
        try { now = String(location.pathname || ''); } catch (e) { }
        if (now === here) failFor(key);
      }, WAIT);
    } catch (e) { }
    return true;
  }

  try { window.dzWrongAppGo = go; } catch (e) { }
})();
