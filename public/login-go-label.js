// PUBLIC-LOGIN-LABEL-26 (١ يناير ٢٠٢٧): زرار شاشة الدخول الرئيسي.
//   العيب: النص كان مكتوب في الكود 'متابعة' ومش داخل tr()، فالإنجليزي كان بيطلّع
//   «follow-up» (من قاموس الترجمة) والعربي «متابعة» بدل «دخول».
//   القاعدة: خطوات الدخول (كلمة السر · الكود · إضافة إيميل) = «دخول»/«Sign in»،
//   وخطوات استرجاع كلمة المرور = «متابعة»/«Continue» لأنها مش دخول.
(function (root) {
  function loginGoLabel(stage, tr) {
    var s = String(stage == null ? '' : stage);
    var isContinue = s.indexOf('fg-') === 0 || s === 'addmail' || s === 'addmail-otp';
    return tr(isContinue ? 'التالي' : 'دخول');
  }
  if (typeof module === 'object' && module.exports) module.exports = loginGoLabel;
  else root.dzLoginGoLabel = loginGoLabel;
})(typeof globalThis !== 'undefined' ? globalThis : this);
