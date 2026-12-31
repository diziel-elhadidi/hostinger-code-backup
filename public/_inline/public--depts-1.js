(function(){
  var DEPTS={ops:'التشغيل',sales:'المبيعات',acc:'الحسابات',maint:'الصيانة',sec:'الأمن والتدقيق',it:'التقنية',mkt:'التسويق',exec:'الإدارة'};
  var R2D={'سيلز':'sales','محاسب':'acc','أوبريشن':'ops','إدارة':'exec'};
  var dept=new URLSearchParams(location.search).get('dept')||'';
  function esc(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function isDone(s){return /^(منفذ|منفذة|مكتملة)$/.test(String(s||''));}
  function ms(s){var t=Date.parse(String(s||'').replace(' ','T'));return isNaN(t)?0:t;}
  function ageDays(s){var t=ms(s);return t?Math.floor((Date.now()-t)/86400000):null;}
  if(!dept||!DEPTS[dept]){ document.getElementById('root').innerHTML='<div class="card">مفيش قسم محدد. <a href="/staff/#/hq">ارجع للمقر</a> واختار قسم.</div>'; return; }
  document.title='ديزل — '+DEPTS[dept];
  document.getElementById('dn').textContent=DEPTS[dept];
  fetch('/api/aihq/hq',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
    var org=(d&&d.org)||[], all=(d&&d.all_tasks)||[];
    var dt=all.filter(function(t){return String(t.dept||'')===dept;});
    var done=dt.filter(function(t){return isDone(t.status);});
    var open=dt.filter(function(t){return !isDone(t.status);});
    var late=open.filter(function(t){var a=ageDays(t.created_at);return a!==null&&a>3;});
    var pct=dt.length?Math.round(done.length*100/dt.length):0;
    var team=org.filter(function(e){return String(e.role||'')!=='advisor' && ((e.dept||R2D[e.role]||'exec')===dept);});
    var codes={}; team.forEach(function(e){codes[e.code]=1;});
    document.getElementById('sub').textContent='إجمالي '+dt.length+' • مقفول '+done.length+' • نسبة الإقفال '+pct+'%';
    var html='';
    html+='<div class="card"><div class="h"><div class="nm">'+esc(DEPTS[dept])+'</div>'
      +'<div class="cnt">نسبة الإقفال '+pct+'% · '+done.length+' من '+dt.length+'</div></div>'
      +'<div class="muted" style="font-size:12px">مفتوح '+open.length+' • متأخر '+late.length+'</div>'
      +'<div style="height:6px;border-radius:3px;background:var(--line,#E4E8EB);overflow:hidden;margin-top:8px"><div style="height:100%;width:'+pct+'%;background:var(--brand,#2E8FA8)"></div></div></div>';
    team.forEach(function(e){
      var mine=dt.filter(function(t){return String(t.assignee||'').trim()===e.code;});
      var mDone=mine.filter(function(t){return isDone(t.status);});
      var mOpen=mine.filter(function(t){return !isDone(t.status);});
      html+='<div class="card"><div class="h"><div class="nm">'+esc(e.name)+'</div>'
        +'<div class="cnt">'+(mine.length?Math.round(mDone.length*100/mine.length)+'% · '+mDone.length+'/'+mine.length:'0 مهام')+'</div></div>'
        +'<div class="code">'+esc(e.code)+' • '+esc(e.role||'')+' • مفتوحة '+mOpen.length+' • منفذة '+mDone.length+'</div>';
      if(mOpen.length){
        html+='<div style="margin-top:8px">';
        mOpen.slice().sort(function(a,b){return ms(a.created_at)-ms(b.created_at);}).forEach(function(t){
          var a=ageDays(t.created_at); var lt=a!==null&&a>3;
          html+='<div style="display:flex;gap:8px;align-items:flex-start;padding:6px 8px;border:1px solid var(--line,#E4E8EB);border-radius:9px;margin:4px 0">'
            +'<div style="flex:1;min-width:0;font-size:12px;font-weight:700">'+esc(t.title||t.code)+'<div class="code">'+esc(t.code)+'</div></div>'
            +'<div style="font-size:11px;font-weight:800;color:'+(lt?'#E2574C':'var(--muted,#6b7a86)')+'">'+(a!==null?'من '+a+' يوم':'')+(lt?' • متأخر':'')+'</div></div>';
        });
        html+='</div>';
      } else { html+='<div class="muted" style="font-size:12px;margin-top:6px">مفيش مهام مفتوحة</div>'; }
      html+='</div>';
    });
    var un=dt.filter(function(t){return !codes[String(t.assignee||'').trim()];});
    if(un.length){
      html+='<div class="card"><div class="h"><div class="nm">مهام مش مسندة لوكيل</div><div class="cnt">'+un.length+'</div></div><div style="margin-top:6px">';
      un.slice().sort(function(a,b){return ms(a.created_at)-ms(b.created_at);}).forEach(function(t){
        var a=ageDays(t.created_at);
        html+='<div style="display:flex;gap:8px;padding:6px 8px;border:1px dashed var(--line,#E4E8EB);border-radius:9px;margin:4px 0">'
          +'<div style="flex:1;font-size:12px;font-weight:700">'+esc(t.title||t.code)+'<div class="code">'+esc(t.code)+'</div></div>'
          +'<div style="font-size:11px;color:var(--muted,#6b7a86)">'+(a!==null?'من '+a+' يوم':'')+'</div></div>';
      });
      html+='</div></div>';
    }
    if(!dt.length&&!team.length) html='<div class="card empty">مفيش مهام ولا وكلاء في القسم ده.</div>';
    document.getElementById('root').innerHTML=html;
  }).catch(function(e){ document.getElementById('root').innerHTML='<div class="card">مش قادر أجيب بيانات القسم: '+esc(e&&e.message)+'</div>'; console.error('dept view',e); });
})();
