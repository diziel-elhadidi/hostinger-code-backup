/* DEF-058 (31 Dec 2026): was inline in index.html and blocked by CSP (script-src 'self').
   Same code verbatim; loaded from 'self' so it runs. */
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
