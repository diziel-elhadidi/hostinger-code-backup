'use strict';
// 2026-12-22 (أمر main): تحميل الاعتماديات الاختيارية بدون ما تقتل العملية.
// العيب اللي حصل: `require('@simplewebauthn/server')` على أول سطر في webauthn.js كان بيرمي
// MODULE_NOT_FOUND لو الحزمة مش متسطّبة، فأي مسار بينده webauthn (تعديل مستخدم/دور) بيرجّع 500.
// الموديول ناقص في شجرة الريبو (موجود في package.json ومتسطّب على برود والستيدج).
function tryRequire(name, resolver) {
  try { const r = (resolver || require)(name); return r == null ? null : r; }
  catch (e) { return null; }
}
module.exports = { tryRequire };
