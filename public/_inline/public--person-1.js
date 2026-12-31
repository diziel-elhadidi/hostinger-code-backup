(function(){
  var code = new URLSearchParams(location.search).get('code') || '';
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function pill(s){var c=/منفذ|مكتمل/.test(s)?'done':/قيد التنفيذ/.test(s)?'run':/انتظار|اعتماد/.test(s)?'wait':'';return '<span class="pill '+c+'">'+esc(s||'—')+'</span>';}
  fetch('/api/aihq/hq',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
    var org=(d&&d.org)||[], me=null;
    for(var i=0;i<org.length;i++) if(org[i].code===code) me=org[i];
    var list=((d&&d.tasks_by_person)||{})[code]||[];
    if(!me){ document.getElementById('nm').textContent='مفيش موظف بالكود ده';
      document.getElementById('sub').textContent=code||'—';
      document.getElementById('root').innerHTML='<div class="card empty">مفيش حد بالكود '+esc(code)+'. ارجع للمقر واختار اسم من كروت الأقسام.</div>'; return; }
    document.getElementById('nm').textContent=me.name;
    document.getElementById('sub').textContent=me.role+(me.dept?(' • '+me.dept):'')+' • '+me.code;
    document.title='ديزل — '+me.name;
    var total=me.tasks||0, done=me.done||0, open=total-done, pct=total?Math.round(done/total*100):0;   // النسبة = منفذ ÷ مسند (لا متوسط pct)
    var h='<div class="card"><div class="grid">'
      +'<div class="cell"><div class="k">مهام مسندة</div><div class="v">'+total+'</div></div>'
      +'<div class="cell"><div class="k">مفتوحة</div><div class="v">'+open+'</div></div>'
      +'<div class="cell"><div class="k">منفذة</div><div class="v">'+done+'</div></div>'
      +'<div class="cell"><div class="k">نسبة الإنجاز</div><div class="v">'+(total?pct+'%':'—')+'</div></div>'
      +'</div><div class="bar"><i style="width:'+(total?pct:0)+'%"></i></div>'
      +'<div class="sub" style="font-size:11.5px">'+(total?('النسبة = المنفذ ('+done+') ÷ المسند ('+total+')'):'0 مهام مسندة في النظام')+'</div></div>';
    if(list.length){
      h+='<div class="card"><table><thead><tr><th>الكود</th><th>المهمة</th><th>الحالة</th><th>الأولوية</th><th>الموعد</th><th>المشروع</th></tr></thead><tbody>'
        +list.map(function(t){return '<tr><td dir="ltr">'+esc(t.code)+'</td><td>'+esc(t.title)+'</td><td>'+pill(t.status)+'</td><td>'+esc(t.priority||'—')+'</td><td dir="ltr">'+esc(String(t.due||'—').slice(0,10))+'</td><td>'+esc(t.project||'—')+'</td></tr>';}).join('')
        +'</tbody></table></div>';
    } else { h+='<div class="card empty">مفيش مهام مسندة للشخص ده في النظام.</div>'; }
    document.getElementById('root').innerHTML=h;
  }).catch(function(e){ document.getElementById('root').innerHTML='<div class="card empty">مش قادر أجيب البيانات.</div>'; });
})();
