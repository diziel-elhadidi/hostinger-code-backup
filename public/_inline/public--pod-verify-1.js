(function () {
  var f = document.getElementById('f'), code = document.getElementById('code'), go = document.getElementById('go'), res = document.getElementById('res');
  function show(cls, title, lines) {
    res.className = 'res show ' + cls;
    res.textContent = '';
    var b = document.createElement('b'); b.textContent = title; res.appendChild(b);
    (lines || []).forEach(function (t) { var d = document.createElement('div'); d.textContent = t; res.appendChild(d); });
  }
  function run(c) {
    if (!c) return;
    go.disabled = true;
    show('warn', 'بنتحقق…', []);
    fetch('/api/pod-verify/' + encodeURIComponent(c), { headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
      .then(function (x) {
        if (x.s === 200 && x.j && x.j.verify_code) {
          show('ok', 'التقرير صادر — إثبات تسليم موثّق', ['رقم النقلة: ' + (x.j.operation || '—'), 'تاريخ الإصدار: ' + (x.j.issued_at || '—')]);
        } else if (x.s === 404) {
          show('bad', 'مفيش تقرير بالكود ده', ['راجع الكود من التقرير الأصلي. لو الكود صح، اتصل بديزل.']);
        } else if (x.s === 429) {
          show('warn', 'محاولات كتير في وقت قصير', ['استنى دقيقة وجرب تاني.']);
        } else {
          show('bad', 'مش قادرين نتحقق دلوقتي', ['حاول تاني بعد شوية.']);
        }
      })
      .catch(function () { show('bad', 'مش قادرين نوصل للسيرفر', ['اتأكد من الاتصال وجرب تاني.']); })
      .then(function () { go.disabled = false; });
  }
  f.addEventListener('submit', function (ev) { ev.preventDefault(); run(String(code.value || '').trim()); });
  var q = new URLSearchParams(location.search).get('code');
  if (q) { code.value = q; run(String(q).trim()); }
})();
