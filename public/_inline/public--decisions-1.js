var NAMES={it:"التقنية",ops:"التشغيل",sales:"المبيعات",mkt:"التسويق",acc:"الحسابات",sec:"الأمن والتدقيق",maint:"الصيانة",exec:"الإدارة"};
var $=function(s){return document.querySelector(s);};
function esc(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;"}[c];});}
function msg(t,cls){var m=$("#msg");m.textContent=t||"";m.className="msg "+(cls||"");}
function render(list){
  var box=$("#list");box.innerHTML="";
  $("#cnt").textContent=list.length?("إجمالي "+list.length):"";
  if(!list.length){box.innerHTML='<div class="card" style="color:var(--mut);font-size:13px">مفيش قرارات لسه.</div>';return;}
  list.forEach(function(d){
    var open=String(d.status||"")==="جديد";
    var el=document.createElement("div");el.className="row";
    el.innerHTML='<div class="t"><div class="ti">'+esc(d.title||d.text||"")+'</div>'
      +(d.title&&d.text?'<div class="bo">'+esc(d.text)+'</div>':'')
      +(d.needs_analysis?'<div class="meta" style="color:#ffb74d;font-weight:900">مستني تحليل المستشارين</div>':'')
      +(d.analysis?'<div class="meta" style="white-space:normal"><b>التحليل:</b> '+esc(d.analysis)+'</div>':'')
      +((d.to_ref||d.routing_reason)?'<div class="meta" style="white-space:normal"><b>رايح لمين:</b> '+esc(d.to_ref||"—")+' — <b>والسبب:</b> '+esc(d.routing_reason||"—")+'</div>':'')
      +((d.opinions&&d.opinions.length)?'<div class="meta" style="white-space:normal"><b>توجيه المستشارين:</b><br>'+d.opinions.map(function(o){return esc(o.advisor_code||"")+": "+esc(o.opinion||"—")+(o.warning?" • تحذير: "+esc(o.warning):"")+(o.recommendation?" • توصية: "+esc(o.recommendation):"");}).join("<br>")+"</div>":"")
      +'<div class="meta">'+esc(NAMES[d.dept]||d.dept||"—")+' • في إيد '+esc(d.holder||"—")+' • '+esc(String(d.created_at||"").slice(0,10))+'</div></div>'
      +'<span class="badge '+(open?"b-new":"b-done")+'">'+(open?"مفتوح":"مقفول")+'</span>';
    box.appendChild(el);
  });
}
function load(){
  fetch("/api/aihq/decisions",{credentials:"same-origin",cache:"no-store",headers:{accept:"application/json"}})
    .then(function(r){
      if(r.status===403||r.status===401){$("#formCard").style.display="none";render([]);$("#list").innerHTML='<div class="card" style="color:var(--red);font-weight:800">الصفحة دي للمالك بس.</div>';return null;}
      return r.json();
    })
    .then(function(d){ if(d) render((d&&d.decisions)||[]); })
    .catch(function(e){msg("تعذّر تحميل القايمة: "+e.message,"err");});
}
$("#save").onclick=function(){
  var title=$("#ti").value.trim(),body=$("#tx").value.trim(),dept=$("#dp").value;
  if(!title){msg("اكتب عنوان القرار","err");return;}
  if(!body){msg("اكتب نص القرار","err");return;}
  if(!dept){msg("اختار القسم","err");return;}
  var b=$("#save");b.disabled=true;msg("بيتحفظ…","");
  fetch("/api/aihq/decisions",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify({title:title,body:body})})
    .then(function(r){return r.json().then(function(j){return {ok:r.ok,j:j};});})
    .then(function(x){
      b.disabled=false;
      if(!x.ok){msg((x.j&&x.j.error)||"مقدرناش نحفظ","err");return;}
      msg("اتحفظ ✓","ok"); setTimeout(function(){ location.href="/staff/?cb="+Date.now()+"#/hq"; }, 900);
      $("#ti").value="";$("#tx").value="";$("#dp").value="";
      load();
    })
    .catch(function(e){b.disabled=false;msg("مقدرناش نحفظ: "+e.message,"err");});
};
load();

  (function(){ try { if (/[?&]new=1/.test(location.search)) { var f = document.querySelector("input,textarea,select"); if (f) { f.focus(); f.scrollIntoView({block:"center"}); } } } catch (e) { console.error("new=1 focus", e && e.message); } })();
