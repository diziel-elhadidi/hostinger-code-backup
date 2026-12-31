(function(){
  var msg=document.getElementById('dmsg'),step2=document.getElementById('dstep2');
  function say(t,ok){msg.textContent=t;msg.style.color=ok?'#0f766e':'#b91c1c';}
  function post(url,body){return fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)}).then(function(r){return r.json().then(function(j){return {s:r.status,j:j};});});}
  document.getElementById('dsend').onclick=function(){
    var contact=(document.getElementById('dcontact').value||'').trim();
    if(!contact){say('Enter the phone or email on your account.',false);return;}
    say('Sending the code...',true);
    post('/api/account-deletion-request',{contact:contact,note:(document.getElementById('dnote').value||'').trim()}).then(function(r){
      if(r.s!==200){say((r.j&&r.j.error)||'Something went wrong. Try again.',false);return;}
      if(r.j.need_code){step2.style.display='block';say('We sent a code to '+r.j.contact+'. Enter it below.',true);}
      else {say(r.j.message||'Please write to us from the email or WhatsApp registered on your account.',false);}
    }).catch(function(){say('Connection problem. Try again.',false);});
  };
  document.getElementById('dverify').onclick=function(){
    var contact=(document.getElementById('dcontact').value||'').trim(),code=(document.getElementById('dcode').value||'').replace(/\D/g,'');
    if(code.length!==6){say('The code is 6 digits.',false);return;}
    post('/api/account-deletion-request/verify',{contact:contact,code:code,note:(document.getElementById('dnote').value||'').trim()}).then(function(r){
      if(r.s!==200){say((r.j&&r.j.error)||'Wrong or expired code.',false);return;}
      var bl=(r.j&&r.j.blocks)||[];
      say('Request #'+r.j.id+' received. Deletion runs 30 days after the request date, and we email you 3 days before.'+(bl.length?' Note: the account has open obligations ('+bl.map(function(x){return x.why+' ('+x.n+')';}).join(' · ')+'). Deletion is on hold until they are cleared; financial records stay as they are.':''),true);
      step2.style.display='none';
    }).catch(function(){say('Connection problem. Try again.',false);});
  };
})();

// CSP-INLINE-HANDLERS: تحويل on*="…" لتفويض حدث واحد
(function(){
const H = {
  1: function(event){ return false },
};
document.addEventListener('click', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onclick]') : null;
  if(!el) return; const n=el.getAttribute('data-onclick'); if(H[n]) H[n].call(el,e);
});
document.addEventListener('change', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onchange]') : null;
  if(!el) return; const n=el.getAttribute('data-onchange'); if(H[n]) H[n].call(el,e);
});
})();
