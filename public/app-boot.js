/* boot.js — DEF-058 (٣١ ديسمبر ٢٠٢٦): البلوكات الإنلاين اللي كانت في index.html
   (الثيم · اللغة · تنضيف/تسجيل الـService Worker) اتنقلت هنا عشان CSP على / ممنوع فيها
   script-src 'unsafe-inline' — والمتصفح كان بيرفضها كلها (blocked by CSP). */

;(function(){
(function(){try{var p=JSON.parse(localStorage.getItem('dz-prefs')||'{}').theme;var m=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches;var t=(p==='light'||p==='dark')?p:(p==='system'?(m?'dark':'light'):'dark');document.documentElement.setAttribute('data-theme','light');}catch(e){document.documentElement.setAttribute('data-theme','light');}})();
})();

;(function(){
/* 2026-12-18 (بند ٤٤٥): لغة الصفحة — اختيار محفوظ، وإلا لغة المتصفح، مع زر تبديل يدوي */
(function(){try{
  var K='dz-prefs';
  function prefs(){try{return JSON.parse(localStorage.getItem(K)||'{}')||{}}catch(e){return {}}}
  function save(l){var p=prefs();p.lang=l;try{localStorage.setItem(K,JSON.stringify(p))}catch(e){}}
  // UI-204 (قرار محمد ٢٥ ديسمبر): لغة الصفحة من اختيار الزائر بس — مفيش استنتاج من لغة الموبايل.
  //   قبل كده موبايل لغته إنجليزي كان يفتح LTR ثم app.js يرجّعه عربي = وميض اتجاه وزرار «ع» على صفحة عربية أصلًا.
  function pick(){var p=prefs();if(p.lang==='en')return 'en';return 'ar'}
  function apply(l){var h=document.documentElement;h.lang=l;h.dir=(l==='ar'?'rtl':'ltr');window.__dzLang=l;try{document.dispatchEvent(new CustomEvent('dz:lang',{detail:{lang:l}}))}catch(e){}}
  window.dzGetLang=pick;window.dzSetLang=function(l){save(l);apply(l)};
  apply(pick());
  document.addEventListener('DOMContentLoaded',function(){try{
    if(window.__dzLangToggle===false||document.getElementById('dz-lang-btn'))return;
    var b=document.createElement('button');b.id='dz-lang-btn';b.type='button';b.setAttribute('aria-label','تغيير اللغة');
    b.style.cssText='position:fixed;inset-inline-start:10px;bottom:74px;z-index:2147483000;width:38px;height:38px;border-radius:50%;border:1px solid rgba(0,0,0,.15);background:#fff;color:#12203f;font:700 12px/1 system-ui,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.18);cursor:pointer';
    function lab(){b.textContent=(window.__dzLang==='ar')?'EN':'ع'}
    lab();
    b.addEventListener('click',function(){window.dzSetLang(window.__dzLang==='ar'?'en':'ar');lab()});
    document.body.appendChild(b);
  }catch(e){}});
}catch(e){}})();
})();

;(function(){
/* 2026-12-08: تنضيف مرة واحدة لأي Service Worker قديم عالق — بعدها الصفحة بتسجل نسخة اليوم */(function(){try{var K='dz-sw-purge-2026-12-08';if(localStorage.getItem(K))return;localStorage.setItem(K,'1');if(!('serviceWorker' in navigator))return;navigator.serviceWorker.getRegistrations().then(function(rs){return Promise.all(rs.map(function(r){return r.unregister()}))}).then(function(){return caches.keys()}).then(function(ks){return Promise.all(ks.map(function(k){return caches.delete(k)}))}).catch(function(){})}catch(e){}})();
})();

;(function(){
if('serviceWorker' in navigator){addEventListener('load',function(){navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(function(){})})}
})();
