// theme-init.js — 2026-12-11: كان inline في index.html، وCSP (script-src 'self' من غير unsafe-inline) بيمنعه
// فكان الوضع الغامق لا يُطبق قبل أول رسم. وهذا الملف يُحمّل من 'self' فيتجاوز الـCSP.
(function(){try{var p=JSON.parse(localStorage.getItem('dz-prefs')||'{}').theme;var m=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches;var t=(p==='light'||p==='dark')?p:(p==='system'?(m?'dark':'light'):'dark');document.documentElement.setAttribute('data-theme',t);}catch(e){document.documentElement.setAttribute('data-theme','dark');}})();
