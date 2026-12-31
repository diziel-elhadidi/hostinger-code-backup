(function () {
  var AR = { block: 'تمنع', warn: 'تحذير', off: 'مطفية' };
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function kpi(n, l, cls) { return '<div class="kpi"><div class="n ' + (cls || '') + '">' + esc(n) + '</div><div class="l">' + esc(l) + '</div></div>'; }
  function load() {
    el('msg').textContent = 'بيحمّل…';
    fetch('/api/gates', { credentials: 'same-origin' })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { el('msg').innerHTML = '<span class="err">' + esc(x.j && (x.j.error || x.j.message) || 'مش قادر أقرا البوابات') + '</span>'; return; }
        var d = x.j || {};
        var c = d.counts || {};
        el('msg').textContent = 'افتراضي الكود: ' + (d.code_default || '—') + ' · ' + (d.gates || []).length + ' بوابة';
        el('kpis').innerHTML = kpi(c.total || 0, 'إجمالي البوابات') + kpi(c.blocking || 0, 'بتمنع', 'ok') + kpi(c.warning || 0, 'تحذير', 'warn') + kpi(c.off || 0, 'مطفية', 'bad');
        var f = d.families || {};
        var lm = f.load_move || {}, cr = f.credit || {};
        el('fam').innerHTML = 'بوابة التحميل: <b>' + esc(AR[lm.load] || lm.load || lm.error || '—') + '</b> · بوابة التحرك: <b>' + esc(AR[lm.move] || lm.move || '—') + '</b> · بوابة الائتمان: <b>' + esc(AR[cr.mode] || cr.mode || cr.error || '—') + '</b>';
        var rows = (d.gates || []).map(function (g) {
          return '<tr><td>' + esc(g.label || g.name) + '</td><td><span class="pill ' + esc(g.mode) + '">' + esc(AR[g.mode] || g.mode) + '</span></td><td class="muted">' + esc(g.source) + '</td><td class="muted">' + esc(g.setting || '—') + '</td><td>' + esc(g.warns == null ? '—' : g.warns) + '</td></tr>';
        }).join('');
        el('rows').innerHTML = rows || '<tr><td colspan="5" class="muted">مفيش بوابات</td></tr>';
        var _t = document.getElementById('rowsTitle'); if (_t) _t.textContent = 'البوابات (' + (d.gates || []).length + ')';
      })
      .catch(function (e) { el('msg').innerHTML = '<span class="err">' + esc(e && e.message || 'خطأ') + '</span>'; });
  }
  el('r').addEventListener('click', load);
  load();
})();
