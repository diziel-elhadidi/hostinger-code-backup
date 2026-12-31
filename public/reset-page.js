// UI-026: اتشال من reset.html لأن CSP (script-src 'self') بيمنع الـinline.
(function(){
  var t = new URLSearchParams(location.search).get('t') || '';
  var f = document.getElementById('f'), b = document.getElementById('b'), msg = document.getElementById('msg');
  var p1 = document.getElementById('p1'), p2 = document.getElementById('p2'), lead = document.getElementById('lead');
  function say(txt, cls){ msg.textContent = txt; msg.className = cls || ''; }
  if (!/^[a-f0-9]{48}$/.test(t)) { b.disabled = true; say('الرابط غير صالح أو ناقص. اطلب رابطًا جديدًا من شاشة الدخول.', 'err'); return; }
  f.addEventListener('submit', function(ev){
    ev.preventDefault();
    if (p1.value.length < 8) return say('كلمة المرور 8 أحرف على الأقل.', 'err');
    if (p1.value !== p2.value) return say('كلمتا المرور غير متطابقتين.', 'err');
    b.disabled = true; say('جارٍ الحفظ…');
    fetch('/api/pwreset/confirm', { method:'POST', headers:{'Content-Type':'application/json','x-requested-with':'app'}, body: JSON.stringify({ link_token: t, password: p1.value, password2: p2.value }) })
      .then(function(r){ return r.json().then(function(j){ return { ok: r.ok, j: j }; }); })
      .then(function(x){
        if (!x.ok) { b.disabled = false; return say((x.j && x.j.error) || 'تعذّر الحفظ. حاول مرة أخرى.', 'err'); }
        f.style.display = 'none'; lead.style.display = 'none';
        say('اتغيرت كلمة المرور. كل الأجهزة التانية خرجت. تقدر تدخل بالجديدة دلوقتي.', 'ok');
        var a = document.createElement('a'); a.href = '/'; a.textContent = 'الدخول إلى ديزل'; a.style.cssText = 'display:inline-block;margin-top:14px;color:var(--acc);font-weight:700';
        msg.appendChild(document.createElement('br')); msg.appendChild(a);
      })
      .catch(function(){ b.disabled = false; say('تعذّر الاتصال. حاول مرة أخرى.', 'err'); });
  });
})();
