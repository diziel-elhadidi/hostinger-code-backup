(function(){
  var code=new URLSearchParams(location.search).get('code')||'';
  function paint(){
    fetch('/api/aihq/notifs',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){
      var mine=(d.notifications||[]).filter(function(n){return String(n.agent_code||'')===code;});
      var un=mine.filter(function(n){return !n.read_at;}).length;
      var b=document.getElementById('bell'); if(!b) return;
      b.textContent='\uD83D\uDD14'+(un?(' '+un):'');
      b.onclick=function(){
        var ov=document.createElement('div');
        ov.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2000;display:flex;align-items:flex-start;justify-content:center;padding:40px 16px';
        var k=document.createElement('div');
        k.style.cssText='background:var(--card,#fff);border:1px solid var(--line,#E4E8EB);border-radius:16px;padding:14px;max-width:520px;width:100%;max-height:75vh;overflow:auto;text-align:start';
        var hd=document.createElement('div'); hd.style.cssText='font-weight:900;font-size:14px;margin-bottom:8px'; hd.textContent='إشعارات '+code+' — '+un+' غير مقروء'; k.appendChild(hd);
        mine.slice(0,40).forEach(function(n){
          var r=document.createElement('div'); r.style.cssText='padding:6px 8px;border:1px solid var(--line,#E4E8EB);border-radius:9px;margin:3px 0';
          var a=document.createElement('div'); a.style.cssText='font-size:11.5px;font-weight:700'; a.textContent=String(n.text||''); r.appendChild(a);
          var m=document.createElement('div'); m.style.cssText='font-size:10px;color:var(--muted,#6b7a86)'; m.textContent=String(n.type||'')+' • '+String(n.created_at||'').slice(0,16); r.appendChild(m);
          k.appendChild(r);
        });
        var cl=document.createElement('div'); cl.style.cssText='margin-top:10px;text-align:center;padding:8px;border:1px solid var(--line,#E4E8EB);border-radius:10px;font-size:12px;font-weight:800;cursor:pointer'; cl.textContent='إغلاق';
        cl.onclick=function(){ov.remove();}; k.appendChild(cl);
        ov.appendChild(k); document.body.appendChild(ov);
      };
    }).catch(function(e){ console.error('person bell', e&&e.message); });
  }
  paint();
})();
