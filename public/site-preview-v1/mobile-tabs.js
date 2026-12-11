/* Diziel — تاب بار الموبايل للصفحات الستاتيك */
(function(){
  if(window.__dzTabs)return;window.__dzTabs=1;
  var ICO={home:'M3 11.2 12 4l9 7.2V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',grid:'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',calc:'M6 3.5h12v17H6zM9 7.5h6M9 12h2.2M12.8 12H15M9 16h2.2M12.8 16H15',pin:'M12 21c4.2-4.4 6.5-7.6 6.5-10.5a6.5 6.5 0 1 0-13 0C5.5 13.4 7.8 16.6 12 21zM12 13a2.6 2.6 0 1 0 0-5.2A2.6 2.6 0 0 0 12 13z',dots:'M6 12h.01M12 12h.01M18 12h.01'};
  var TABS={ar:[['الرئيسية','#/ar','home'],['الخدمات','#/ar/services','grid'],['احسب السعر','#/ar/estimate','calc'],['تتبّع شحنة','#/ar/track','pin']],en:[['Home','#/en','home'],['Services','#/en/services','grid'],['Estimate','#/en/estimate','calc'],['Track','#/en/track','pin']]};
  var MORE={ar:[['الشركاء','#/ar/partners'],['التطبيقات','#/ar/apps'],['من نحن','#/ar/about'],['دليل الاستخدام','/guide/'],['تسجيل الدخول','https://dashboard.diziel.app/#login']],en:[['Partners','#/en/partners'],['Apps','#/en/apps'],['About','#/en/about'],['User guide','/guide/'],['Sign in','https://dashboard.diziel.app/#login']]};
  var VARS=['--bg','--surface','--raised','--ink','--muted','--line','--line2','--brand','--brand-ink','--acc','--shade','--shadow'];
  var SPA=!!document.querySelector('.dz-head');
  function link(h){return (!SPA&&h.charAt(0)==='#')?'/'+h:h;}
  function ic(n,s){return '<svg width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="'+(n==='dots'?2.6:1.8)+'" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+ICO[n]+'"/></svg>';}
  function lang(){var h=(location.hash||'').replace(/^#/,'');if(h.indexOf('/en')===0)return 'en';if(h.indexOf('/ar')===0)return 'ar';return document.documentElement.lang==='en'?'en':'ar';}
  function norm(h){h=(h||'').replace(/^#/,'');if(!h||h==='/')return '/ar';return h.replace(/\/+$/,'');}
  var wrap=document.createElement('div');wrap.className='dz-mob';wrap.id='dz-mob';
  var nav=document.createElement('nav');nav.className='dz-tabbar';nav.setAttribute('aria-label','تنقل سريع');
  var sheet=document.createElement('div');sheet.className='dz-sheet';sheet.id='dz-sheet';
  sheet.innerHTML='<div class="dz-sheet-bg"></div><div class="dz-sheet-panel" role="dialog" aria-modal="true"><div class="dz-sheet-h"><b>المزيد</b><button type="button" class="dz-sheet-x" aria-label="إغلاق">×</button></div><div class="dz-sheet-list"></div></div>';
  wrap.appendChild(nav);wrap.appendChild(sheet);
  function syncVars(){var r=document.querySelector('.dz[data-th]');if(!r)return;var cs=getComputedStyle(r);
    VARS.forEach(function(k){var v=cs.getPropertyValue(k);if(v&&v.trim())wrap.style.setProperty(k,v.trim());});}
  function openSheet(){sheet.classList.add('open');var b=nav.querySelector('.dz-tabmore');if(b)b.setAttribute('aria-expanded','true');document.body.style.overflow='hidden';}
  function closeSheet(){sheet.classList.remove('open');var b=nav.querySelector('.dz-tabmore');if(b)b.setAttribute('aria-expanded','false');document.body.style.overflow='';}
  function render(){
    var L=lang(),cur=norm(location.hash);
    nav.innerHTML=TABS[L].map(function(t){var on=norm(t[1])===cur;return '<a href="'+link(t[1])+'"'+(on?' class="on" aria-current="page"':'')+'><span class="dz-tbi">'+ic(t[2],22)+'</span><span>'+t[0]+'</span></a>';}).join('')+'<button type="button" class="dz-tabmore" aria-expanded="false" aria-controls="dz-sheet"><span class="dz-tbi">'+ic('dots',22)+'</span><span>'+(L==='en'?'More':'المزيد')+'</span></button>';
    sheet.querySelector('.dz-sheet-h b').textContent=L==='en'?'More':'المزيد';
    sheet.querySelector('.dz-sheet-list').innerHTML=MORE[L].map(function(t){return '<a href="'+link(t[1])+'">'+t[0]+'<span aria-hidden="true">›</span></a>';}).join('');
    nav.querySelector('.dz-tabmore').addEventListener('click',function(e){e.preventDefault();openSheet();});
    sheet.querySelector('.dz-sheet-x').addEventListener('click',closeSheet);
    sheet.querySelector('.dz-sheet-bg').addEventListener('click',closeSheet);
    syncVars();
  }
  function boot(){
    if(document.body.classList.contains('embed'))return;
    document.body.appendChild(wrap);render();
    window.addEventListener('hashchange',function(){render();closeSheet();});
    if(window.MutationObserver){new MutationObserver(function(){syncVars();}).observe(document.body,{attributes:true,subtree:true,attributeFilter:['data-th','lang','dir']});}
    window.addEventListener('keydown',function(e){if(e.key==='Escape')closeSheet();});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
