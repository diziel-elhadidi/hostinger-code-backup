// UI-026: اتشال من verify.html لأن CSP (script-src 'self') بيمنع الـinline.
(function () {
  var f = document.getElementById('f'), code = document.getElementById('code'), go = document.getElementById('go'), res = document.getElementById('res');
  function show(cls, title, lines) {
    res.className = 'res show ' + cls;
    res.textContent = '';
    var b = document.createElement('b'); b.textContent = title; res.appendChild(b);
    (lines || []).forEach(function (t) { var d = document.createElement('div'); d.textContent = t; res.appendChild(d); });
  }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var c = String(code.value || '').trim();
    if (!c) return;
    go.disabled = true;
    show('warn', 'بنتحقق…', []);
    fetch('/api/bol-verify/' + encodeURIComponent(c), { headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (x) {
        if (x.s === 200 && x.j && x.j.verify_code) {
          var lines = ['رقم النسخة: ' + (x.j.version == null ? '—' : x.j.version)];
          if (x.j.latest) show('ok', 'البوليصة سارية — ودي أحدث نسخة', lines);
          else show('warn', 'البوليصة سارية — بس فيه نسخة أحدث منها', lines.concat(['اطلب أحدث نسخة من الشركة قبل الاستخدام.']));
        } else if (x.s === 404) {
          show('bad', 'مفيش بوليصة بالكود ده', ['راجع الكود من البوليصة الأصلية. لو الكود صح، اتصل بديزل.']);
        } else if (x.s === 429) {
          show('warn', 'محاولات كتير في وقت قصير', ['استنى دقيقة وجرب تاني.']);
        } else {
          show('bad', 'مش قادرين نتحقق دلوقتي', ['حاول تاني بعد شوية.']);
        }
      })
      .catch(function () { show('bad', 'مش قادرين نوصل للسيرفر', ['اتأكد من الاتصال وجرب تاني.']); })
      .then(function () { go.disabled = false; });
  });
  // UI-328: الرابط اللي جاي من رسالة/QR فيه ?code= — الصفحة كانت بتتجاهله فيخترع الزائر الكود بإيده
  var q = new URLSearchParams(location.search).get('code');
  if (q) { code.value = q; go.click(); }
})();
