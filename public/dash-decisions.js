'use strict';
/* سجل القرارات — يقرا من /api/dash/decisions (جدول dash_decisions) */
(function(){
  function $(s){ return document.querySelector(s); }
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function api(p){
    return fetch('/api/dashboard/' + p, { credentials: 'same-origin', headers: { 'X-Requested-With': 'app' } }).then(function(r){
      if (r.status === 401) { location.href = '/'; throw new Error('محتاج تسجيل دخول'); }
      return r.json().then(function(j){ if (!r.ok) throw new Error((j && j.error) || ('خطأ ' + r.status)); return j; });
    });
  }
  function stClass(s){
    if (s === 'معتمد') return 'معتمد';
    if (s === 'مستني تنفيذ') return 'مستني';
    if (s === 'منفذ') return 'منفذ';
    if (s === 'ملغي') return 'ملغي';
    return '';
  }
  function when(v){
    if (!v) return '';
    var d = new Date(v);
    if (isNaN(d.getTime())) return esc(v);
    try { return d.toLocaleString('ar-EG', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return esc(v); }
  }
  function render(data){
    var rows = data.rows || [];
    $('#ttl').textContent = 'سجل القرارات — ' + rows.length;
    $('#sub').textContent = 'القرارات مجمّعة بالأقسام. الكود بيفتح بند السجل لو موجود.';
    if (!rows.length) { $('#body').innerHTML = '<div class="empty">مفيش قرارات مسجلة</div>'; return; }
    var bySec = {}, order = [];
    rows.forEach(function(r){ var s = r.section || 'بدون قسم'; if (!bySec[s]) { bySec[s] = []; order.push(s); } bySec[s].push(r); });
    var html = order.map(function(sec){
      var list = bySec[sec];
      return '<section><h2><span class="n">' + list.length + '</span>' + esc(sec) + '</h2>' +
        '<table><thead><tr><th>#</th><th>القرار</th><th class="h-w">الوقت</th><th>البند</th><th>الحالة</th><th>النوع</th></tr></thead><tbody>' +
        list.map(function(r){
          var code = r.item_code ? '<a class="ev" href="/dashboard/?q=' + encodeURIComponent(r.item_code) + '" target="_blank" rel="noopener">' + esc(r.item_code) + '</a>' : '<span>—</span>';
          return '<tr><td class="c">' + r.id + '</td><td>' + esc(r.body) + '</td>' +
                 '<td class="when h-w">' + when(r.decided_at) + '</td>' +
                 '<td>' + code + '</td>' +
                 '<td><span class="st ' + stClass(r.status) + '">' + esc(r.status || '—') + '</span></td>' +
                 '<td class="when">' + esc(r.kind || '') + '</td></tr>';
        }).join('') + '</tbody></table></section>';
    }).join('');
    $('#body').innerHTML = html;
  }
  var timer = null;
  function load(){
    var p = new URLSearchParams();
    var q = $('#q').value.trim(); if (q) p.set('q', q);
    var s = $('#f-section').value; if (s) p.set('section', s);
    var t = $('#f-status').value; if (t) p.set('status', t);
    api('decisions?' + p.toString()).then(function(d){
      if (!$('#f-section').dataset.done) {
        (d.sections || []).forEach(function(x){ var o = document.createElement('option'); o.value = x.section; o.textContent = x.section + ' (' + x.c + ')'; $('#f-section').appendChild(o); });
        (d.statuses || []).forEach(function(x){ var o = document.createElement('option'); o.value = x.status; o.textContent = x.status + ' (' + x.c + ')'; $('#f-status').appendChild(o); });
        $('#f-section').dataset.done = '1';
      }
      render(d);
    }).catch(function(e){ $('#body').innerHTML = '<div class="empty">' + esc(e.message) + '</div>'; });
  }
  $('#q').addEventListener('input', function(){ clearTimeout(timer); timer = setTimeout(load, 300); });
  $('#f-section').addEventListener('change', load);
  $('#f-status').addEventListener('change', load);
  /* مفتاح الوضع */
  (function(){
    function cur(){ try { return (JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}).theme || 'dark'; } catch (e) { return 'dark'; } }
    function eff(t){ return (t === 'auto' || t === 'system') ? ((window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light') : t; }
    function apply(t){ document.documentElement.setAttribute('data-theme', eff(t)); var b = document.querySelectorAll('#theme-sw button'); for (var i = 0; i < b.length; i++) b[i].classList.toggle('on', b[i].dataset.t === t); }
    var sw = $('#theme-sw');
    if (sw) sw.addEventListener('click', function(e){
      var t = e.target && e.target.dataset && e.target.dataset.t; if (!t) return;
      try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; p.theme = t; localStorage.setItem('dz-prefs', JSON.stringify(p)); } catch (x) {}
      apply(t);
    });
    apply(cur());
  })();
  load();
})();
