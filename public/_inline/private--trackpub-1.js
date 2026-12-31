(function () {
  var code = '';
  var wm = location.pathname.replace(/\/+$/, '').match(/\/w\/([A-Za-z0-9_-]{24,64})$/);
  var watchTok = wm ? wm[1] : '';
  var m = location.pathname.replace(/\/+$/, '').match(/\/track\/([A-Za-z0-9_-]{3,32})$/);
  if (m) code = m[1];
  if (!code) { var q = new URLSearchParams(location.search); code = (q.get('c') || q.get('code') || '').trim(); }
  var $ = function (id) { return document.getElementById(id); };

  if (!code && watchTok) code = 'w';   //   صفحة مشاركة: الكود قادم من التوكن لا من المسار
  if (!code) {
    $('loading').hidden = true; $('dead').hidden = false;
    $('dead').textContent = 'افتح الصفحة بكود الشحنة أو امسح الـ QR المطبوع على البوليصة.';
    return;
  }

  var map = null, trail = null, pin = null;

  function fmtDate(v) {   // 2026-12-08: صيغة تاريخ واحدة في الصفحة كلها (يوم-شهر-سنة)
    var t = String(v == null ? '' : v).trim();
    var m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return m[3] + '-' + m[2] + '-' + m[1];
    return t.slice(0, 10);
  }

  function drawMap(d) {
    if (!window.L) return;
    if (!map) {
      map = L.map('map', { zoomControl: true }).setView([27.5, 30.8], 6);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
      setTimeout(function () { map.invalidateSize(); }, 80);
    }
    var pts = (d.path || []).map(function (p) { return [p[0], p[1]]; });
    if (trail) { trail.remove(); trail = null; }
    if (pts.length > 1) trail = L.polyline(pts, { color: '#F5B301', weight: 4, opacity: .85 }).addTo(map);
    var all = pts.slice();
    if (d.live && d.live.lat != null) {
      var ll = [d.live.lat, d.live.lng];
      all.push(ll);
      var color = d.live.state === 'live' ? '#1fa855' : '#8a97a3';
      if (!pin) pin = L.circleMarker(ll, { radius: 9, color: '#fff', weight: 3, fillColor: color, fillOpacity: 1 }).addTo(map);
      else { pin.setLatLng(ll); pin.setStyle({ fillColor: color }); }
    }
    if (all.length) map.fitBounds(L.latLngBounds(all).pad(0.25), { maxZoom: 13 });
  }

  function render(d) {
    $('loading').hidden = true; $('app').hidden = false;
    $('code').textContent = d.code || '';
    $('from').textContent = d.from_place || '—';
    $('to').textContent = d.to_place || '—';
    var meta = [];
    var plate = (d.driver && d.driver.plate) || '';
    if (plate) meta.push('لوحة الشاحنة: ' + plate);
    if (d.cargo) meta.push(d.cargo);
    if (d.tons) meta.push(d.tons + ' طن');
    $('meta').textContent = meta.join(' • ');

    var locked = !!(d.lock && d.lock.locked);
    var st = $('status'); st.innerHTML = '';
    var b = document.createElement('span');
    b.className = 'badge ' + (locked ? 'bad' : (d.live && d.live.state === 'live' ? 'ok' : 'warn'));
    b.textContent = locked ? 'التتبع مقفول' : (d.live && d.live.state === 'live' ? 'على الطريق الآن' : (d.status || '—'));
    st.appendChild(b);

    if (locked) {
      var lb = $('lockbox'); lb.hidden = false;
      var when = d.lock.at ? '<bdi dir="ltr">' + fmtDate(d.lock.at) + '</bdi>' : '';
      lb.innerHTML = d.lock.reason === 'delivered'
        ? 'الشحنة اتسلّمت' + (when ? ' بتاريخ ' + when : '') + ' — التتبع المباشر اتقفل، والمراحل تحت بتفضل ظاهرة.'
        : (d.lock.reason === 'cancelled' ? 'النقلة ملغية — التتبع مقفول.' : 'صلاحية رابط التتبع خلصت (٣٠ يوم من إنشاء النقلة) — المراحل تحت بتفضل ظاهرة.');
      $('mapbox').hidden = true;
    } else {
      $('lockbox').hidden = true; $('mapbox').hidden = false;
    }

    var ul = $('stages'); ul.innerHTML = '';
    (d.stages || []).forEach(function (s) {
      var li = document.createElement('li');
      if (s.done) li.className = 'done';
      var bb = document.createElement('b'); bb.textContent = s.label || ''; li.appendChild(bb);
      var sm = document.createElement('small');
      sm.textContent = s.done ? (s.at ? fmtDate(s.at) : 'تم') : 'لسه';
      sm.setAttribute('dir', 'ltr'); sm.style.textAlign = 'right';
      li.appendChild(sm); ul.appendChild(li);
    });

    if (!locked) drawMap(d);
    var note = $('posnote');
    if (locked) note.textContent = '';
    else if (d.live) note.textContent = (d.live.state === 'live' ? 'آخر تحديث للموقع من ' : 'آخر موقع مسجّل من ') + (d.live.age_min || 0) + ' دقيقة.';
    else note.textContent = d.location_locked ? 'الشحنة جارية بس لسه مفيش موقع مسجّل.' : 'مفيش موقع مسجّل للشحنة دي لحد الآن.';
  }

  function load() {
    var apiUrl = watchTok ? ('/api/public/watch/' + encodeURIComponent(watchTok)) : ('/api/public/track/' + encodeURIComponent(code));
    fetch(apiUrl, { headers: { 'X-Requested-With': 'app' } })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        if (!x.ok) { $('loading').hidden = true; $('dead').hidden = false; $('dead').textContent = (x.j && x.j.error) || 'الشحنة غير موجودة بهذا الكود.'; return; }
        render(x.j);
      })
      .catch(function () { $('loading').hidden = true; $('dead').hidden = false; $('dead').textContent = 'تعذر تحميل بيانات الشحنة. جرّب تحديث الصفحة.'; });
  }
  load();
  setInterval(function () { if (!document.hidden) load(); }, 20000);
})();
