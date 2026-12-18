/* i18n-boot.js — بيحمّل /i18n-en.js بس لما الصفحة تكون إنجليزي. متعدّلوش من غير مراجعة. */
(function () {
  'use strict';
  var lang = 'ar';
  try {
    var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {};
    if (p.lang === 'en' || p.lang === 'ar') lang = p.lang;
    else {
      var ls = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || ''];
      lang = ls.some(function (l) { return /^ar\b/i.test(l); }) ? 'ar' : (ls.some(function (l) { return /^en\b/i.test(l); }) ? 'en' : 'ar');
    }
  } catch (e) {}
  try {
    var q = (new URL(location.href).searchParams.get('lang') || '').toLowerCase();
    if (q === 'en' || q === 'ar') lang = q;
  } catch (e) {}
  if (lang !== 'en') return;
  window.DZ_I18N_AUTO = 1;
  var s = document.createElement('script');
  s.src = '/i18n-en.js';
  s.async = false;
  (document.head || document.documentElement).appendChild(s);
})();
