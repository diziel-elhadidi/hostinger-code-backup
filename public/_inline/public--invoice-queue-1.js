(function () {
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function kpi(n, l, cls) { return '<div class="kpi"><div class="n ' + (cls || '') + '">' + esc(n) + '</div><div class="l">' + esc(l) + '</div></div>'; }
  function money(v, cur) { return v == null ? '—' : (Number(v).toLocaleString('en-US') + ' ' + (cur || '')); }
  function api(url, opt) { return fetch(url, Object.assign({ credentials: 'same-origin' }, opt || {})).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); }); }
  function say(txt, cls) { el('msg').innerHTML = '<span class="' + (cls || 'muted') + '">' + esc(txt) + '</span>'; }
  function load() {
    say('بيحمّل…');
    api('/api/invoices/auto-queue').then(function (x) {
      if (!x.ok) { say((x.j && (x.j.error || x.j.message)) || 'مش قادر أقرا الطابور', 'err'); return; }
      var d = x.j || {}, rows = d.rows || [];
      el('win').textContent = d.window_hours == null ? '—' : d.window_hours;
      el('kpis').innerHTML = kpi(rows.length, 'في الطابور') + kpi(d.late || 0, 'فاتت النافذة', (d.late ? 'bad' : 'ok')) + kpi(rows.filter(function (r) { return r.draft_exists; }).length, 'عليها مسودة', 'warn');
      el('rows').innerHTML = rows.length ? rows.map(function (r) {
        return '<tr>' +
          '<td>' + esc(r.op_code) + '</td>' +
          '<td>' + esc(r.client_name || r.client || '—') + '</td>' +
          '<td>' + esc(r.delivery_date || '—') + '</td>' +
          '<td>' + esc(r.hours_since_delivery == null ? '—' : r.hours_since_delivery) + (r.late ? ' <span class="pill late">فاتت</span>' : '') + '</td>' +
          '<td>' + esc(money(r.client_price, r.currency)) + '</td>' +
          '<td>' + (r.draft_exists ? '<span class="pill ok">مسودة</span>' : '<span class="muted">لأ</span>') + '</td>' +
          '<td><button class="btn" data-op="' + esc(r.op_code) + '" data-draft="' + (r.draft_exists ? '1' : '0') + '">' + (r.draft_exists ? 'إصدار المسودة' : 'إصدار فاتورة') + '</button></td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="7" class="muted">مفيش نقلات في الطابور</td></tr>';
      Array.prototype.forEach.call(el('rows').querySelectorAll('button[data-op]'), function (b) {
        b.onclick = function () {
          var op = b.getAttribute('data-op'), isDraft = b.getAttribute('data-draft') === '1';
          var ask = isDraft ? ('إصدار المسودة كفاتورة صادرة على النقلة ' + op + '؟') : ('إصدار فاتورة صادرة على النقلة ' + op + '؟ (مفيش مسودة — هتتصدر على طول)');
          if (!confirm(ask)) return;
          b.disabled = true;
          var req = isDraft
            ? api('/api/invoices/' + encodeURIComponent(op) + '/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
            : api('/api/invoices/from-op', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op_code: op }) });
          req
            .then(function (y) { if (y.ok) { say('اتصدرت فاتورة ' + ((y.j && y.j.invoice_no) || '') + ' على ' + op, 'okmsg'); load(); } else { say((y.j && (y.j.error || y.j.message)) || 'فشل الإصدار', 'err'); b.disabled = false; } })
            .catch(function (e) { say(e && e.message || 'خطأ', 'err'); b.disabled = false; });
        };
      });
      if (rows.length) say(rows.length + ' نقلة مستلمة بدون فاتورة'); else say('الطابور فاضي');
    }).catch(function (e) { say(e && e.message || 'خطأ', 'err'); });
  }
  el('r').onclick = load;
  el('gen').onclick = function () {
    el('gen').disabled = true; say('بيولّد…');
    api('/api/invoices/auto-drafts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ limit: 50 }) })
      .then(function (y) {
        el('gen').disabled = false;
        if (y.ok) { var j = y.j || {}; say('اتعمل ' + ((j.generated || []).length) + ' مسودة · اتخطى ' + ((j.skipped || []).length) + ' · فاضل ' + (j.remaining == null ? '—' : j.remaining), 'okmsg'); load(); }
        else say((y.j && (y.j.error || y.j.message)) || 'فشل التوليد', 'err');
      })
      .catch(function (e) { el('gen').disabled = false; say(e && e.message || 'خطأ', 'err'); });
  };
  load();
})();
