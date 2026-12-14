// sw-boot.js — 2026-12-11: كان inline في index.html، وCSP (script-src 'self') بيمنعه.
// الملف ده بيتحمّل من 'self'، فتنضيف الـService Worker القديم وتسجيل الجديد بيشتغلوا.
// ---- extracted from index.html (CSP: script-src self) ----
/* 2026-12-08: تنضيف مرة واحدة لأي Service Worker قديم عالق — بعدها الصفحة بتسجل نسخة اليوم */(function(){try{var K='dz-sw-purge-2026-12-08';if(localStorage.getItem(K))return;localStorage.setItem(K,'1');if(!('serviceWorker' in navigator))return;navigator.serviceWorker.getRegistrations().then(function(rs){return Promise.all(rs.map(function(r){return r.unregister()}))}).then(function(){return caches.keys()}).then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).catch(function(){})}catch(e){}})();

// ---- extracted from index.html (CSP: script-src self) ----
if('serviceWorker' in navigator){addEventListener('load',function(){navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(function(){})})}
