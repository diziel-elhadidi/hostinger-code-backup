(function () {
  var t = new URLSearchParams(location.search).get('t') || '';
  var m = document.getElementById('m');
  function row(k, v) { return '<div class="row"><span class="muted">' + k + '</span><b>' + (v || '—') + '</b></div>'; }
  function dmy(v) { var t = String(v == null ? '' : v).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return '—'; var a = t.split('-'); return a[2] + '/' + a[1] + '/' + a[0]; }
  function num(v) { return v == null || v === '' || isNaN(Number(v)) ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  if (!t) { m.innerHTML = '<div class="box err">اللينك ناقص.</div>'; return; }
  fetch('/api/public/plan/' + encodeURIComponent(t), { headers: { accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error('الخطة غير موجودة أو المشاركة اتلغت')); })
    .then(function (p) {
      var price = p.est_price != null ? (Number(p.est_price).toLocaleString('en-US') + ' ' + (p.est_cur || 'EGP')) : null;
      m.innerHTML =
        '<div class="box"><div class="route">' + esc(p.from_place) + ' ← ' + esc(p.to_place) + '</div>' +
        (p.name ? '<div class="muted">' + esc(p.name) + '</div>' : '') + '</div>' +
        '<div class="box">' +
        row('نوع البضاعة', esc(p.cargo_type || p.cargo)) +
        row('نوع العربية', esc(p.truck_type)) +
        row('الحمولة', p.tons ? (num(p.tons) + ' طن') : '') +
        row('التكرار', esc(p.frequency)) +
        row('الموعد القادم', esc(dmy(p.next_date))) +
        row('المسافة', p.est_km ? (num(p.est_km) + ' كم') : '') +
        '</div>' +
        (price ? '<div class="box"><div class="muted">السعر التقديري</div><div class="price">' + esc(price) + '</div><div class="muted">تقديري — السعر النهائي بتأكده الشركة.</div></div>' : '') +
        (p.notes ? '<div class="box"><div class="muted">ملاحظات</div><div>' + esc(p.notes) + '</div></div>' : '');
    })
    .catch(function (e) { m.innerHTML = '<div class="box err">' + esc(e.message) + '</div>'; });
})();
