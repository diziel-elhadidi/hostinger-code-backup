(function(){
  var rows=[], filterBad=false, q='';
  var el=function(id){return document.getElementById(id)};
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function cell(x,okText,noText){
    if(!x) return '<span class="none">—</span>';
    if(x.ok) return '<span class="ok">✓ '+(okText||'')+'</span>'+(x.exp?'<span class="sub">'+esc(x.exp)+'</span>':(x.birth?'<span class="sub">ميلاد '+esc(x.birth)+' · محافظة '+esc(x.gov||'')+'</span>':''))
    return '<span class="no">✗ '+esc(x.why||noText||'')+'</span>';
  }
  function render(){
    var list=rows.filter(function(r){
      if(filterBad&&r.ready) return false;
      if(q&&String(r.code).toLowerCase().indexOf(q)<0&&String(r.name||'').toLowerCase().indexOf(q)<0) return false;
      return true;
    });
    if(!rows.length){ el('table').innerHTML='<div class="empty">مفيش سواقين مسجلين على القاعدة دي. التقرير شغال — مفيش بيانات لسه.</div>'; return; }
    var h='<table><thead><tr><th>الكود</th><th>الاسم</th><th>رخصة القيادة</th><th>الرقم القومي</th><th>صورة الوش</th><th class="hide-s">الحساب</th><th>الناقص</th></tr></thead><tbody>';
    for(var i=0;i<list.length;i++){
      var r=list[i];
      h+='<tr class="'+(r.ready?'ready':'blocked')+'">'+
         '<td>'+esc(r.code)+'</td>'+
         '<td>'+esc(r.name||'—')+'</td>'+
         '<td>'+cell(r.license)+'</td>'+
         '<td>'+cell(r.nid)+'</td>'+
         '<td>'+cell(r.face)+'</td>'+
         '<td class="hide-s">'+(r.account&&r.account.ok?'<span class="ok">✓ شغال</span>':'<span class="no">✗ موقوف</span>')+'</td>'+
         '<td>'+(r.ready?'<span class="ok">جاهز</span>':'<span class="no">'+esc((r.missing_labels||[]).join(' · '))+'</span>')+'</td></tr>';
    }
    h+='</tbody></table>';
    if(!list.length) h+='<div class="empty" style="margin-top:12px">مفيش نتايج مطابقة للفلتر.</div>';
    el('table').innerHTML=h;
  }
  function boot(d){
    rows=d.rows||[];
    el('c-all').textContent=d.total||0;
    el('c-ready').textContent=d.ready||0;
    el('c-blocked').textContent=d.blocked||0;
    el('c-day').textContent=d.today||'—';
    var names={license:'رخصة القيادة',nid:'الرقم القومي',face:'صورة الوش',account:'الحساب'};
    var br=d.by_reason||{}, ch=[];
    for(var k in br) if(br[k]) ch.push('<span class="chip">'+esc(names[k]||k)+': '+br[k]+'</span>');
    el('chips').innerHTML=ch.join('');
    render();
  }
  el('q').addEventListener('input',function(e){q=String(e.target.value||'').trim().toLowerCase();render()});
  el('f-all').addEventListener('click',function(){filterBad=false;el('f-all').setAttribute('aria-pressed','true');el('f-bad').setAttribute('aria-pressed','false');render()});
  el('f-bad').addEventListener('click',function(){filterBad=true;el('f-all').setAttribute('aria-pressed','false');el('f-bad').setAttribute('aria-pressed','true');render()});
  fetch('/api/assign-gate/report',{credentials:'same-origin'}).then(function(r){
    return r.json().then(function(j){ if(!r.ok) throw new Error(j&&j.error||('HTTP '+r.status)); return j; });
  }).then(boot).catch(function(e){
    el('err').hidden=false; el('err').textContent='مقدرناش نجيب التقرير: '+(e&&e.message||e);
    el('table').innerHTML='<div class="empty">التقرير مش متاح دلوقتي.</div>';
  });
})();
