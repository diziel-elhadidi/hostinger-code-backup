/* ordererr.js — ORDER-SUBMIT-SILENT-NOOP (٣١ ديسمبر ٢٠٢٦، أمر main)
   أي خطأ في مسار الطلب لازم المستخدم يشوفه. المشكلة: رسالة الخطأ كانت بتتكتب في عنصر
   جوه المودال؛ لو المودال اتقفل (أو العنصر مش معروض) الرسالة بتضيع والمستخدم يشوف ضغطة من غير نتيجة.
   الدالة دي: بتكتب الرسالة في العنصر لو كان معروض، ولو مش معروض بتطلعها توست بره المودال.
   مستخدمة من public/app.js، وليها تيست في test/barrier-ORDER-SUBMIT-ERROR-AFTER-CLOSE.test.js. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzOrderErr = api.show;
})(typeof window !== 'undefined' ? window : null, function () {
  function visible(el) {
    try { return !!(el && el.isConnected && (el.getClientRects().length > 0 || el.offsetParent !== null)); } catch (e) { return false; }
  }
  function show(errEl, e, o) {
    o = o || {};
    var tr = typeof o.tr === 'function' ? o.tr : function (s) { return s; };
    var toast = typeof o.toast === 'function' ? o.toast : function () { };
    var cancelled = !!(e && e.cancelled);           // إلغاء المستخدم لنافذة كلمة المرور مش خطأ
    var raw = String((e && e.message) || '');
    var msg = cancelled ? '' : String(tr(raw) || raw || '');
    var onScreen = visible(errEl);
    if (errEl) { try { errEl.textContent = msg; } catch (x) { } }
    var outside = !!(msg && !onScreen);
    if (outside) { try { toast(msg, true); } catch (x) { } }
    return { message: msg, shownOutside: outside };
  }
  return { show: show, visible: visible };
});
