/* ديزل — شاشة الشريك · كل رقم من /api · صفر بيانات ثابتة */
(function () {
  'use strict';
  var S = { meta: null, view: 'trucks', cache: {} };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return (Math.round((+n || 0) * 100) / 100).toLocaleString('en-US'); }
  var MON = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  function dstr(s) { if (!s) return ''; var d = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s); if (isNaN(d)) return String(s); return d.getDate() + ' ' + MON[d.getMonth()]; }
  function api(path) {
    return fetch('/api' + path, { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-Requested-With': 'app' } })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { j = { error: t }; } if (!r.ok) { var er = new Error((j && j.error) || ('خطأ ' + r.status)); er.status = r.status; er.server = !!(j && j.error); throw er; } return j; }); });
  }
  function arr(x) { return Array.isArray(x) ? x : (x && Array.isArray(x.rows) ? x.rows : []); }

  function paintHeader() {
    var u = (S.meta && S.meta.user) || {};
    $('#u-name').textContent = u.name || u.username || 'شريك';
    $('#u-role').textContent = (u.role_name || 'شريك') + (u.company_name ? ' · ' + u.company_name : '');
  }

  function view() {
    var m = $('#main'); m.innerHTML = '';
    m.appendChild(el('div', 'spin', 'بيحمّل…'));
    var load = S.cache[S.view] ? Promise.resolve(S.cache[S.view]) : api('/' + ({ trucks: 'trucks', trips: 'operations', money: 'ledger', docs: 'trucks' })[S.view]);
    load.then(function (rows) {
      S.cache[S.view] = arr(rows);
      m.innerHTML = '';
      ({ trucks: renderTrucks, trips: renderTrips, money: renderMoney, docs: renderDocs })[S.view](m, S.cache[S.view]);
    }).catch(function (e) {
      m.innerHTML = '';
      m.appendChild(el('div', 'note bad', esc(e.server ? e.message : 'مش قادر أحمّل البيانات — جرّب تحديث')));
    });
  }

  function stat(n, k, acc) { return '<div class="stat' + (acc ? ' acc' : '') + '"><div class="n">' + num(n) + '</div><div class="k">' + esc(k) + '</div></div>'; }

  function renderTrucks(m, rows) {
    if (!rows.length) { m.appendChild(el('div', 'card', '<div class="empty">مفيش عربيات مربوطة بحسابك لحد الآن.</div>')); return; }
    var avail = rows.filter(function (r) { return r.status === 'متاحة'; }).length;
    var bad = rows.filter(function (r) { return r.license_status && r.license_status !== 'ساري'; }).length;
    m.appendChild(el('div', 'stats', stat(rows.length, 'عربية', 1) + stat(avail, 'متاحة') + stat(rows.length - avail, 'مشغولة') + stat(bad, 'تراخيص محتاجة نظر')));
    var c = el('div', 'card');
    c.appendChild(el('div', 'card-h', '<div class="card-t">عربياتي</div><div class="xs muted">' + num(rows.length) + '</div>'));
    rows.forEach(function (r) {
      var d = el('div', 'op');
      d.innerHTML = '<div class="op-h"><div class="op-c">' + esc(r.head_plate || r.code) + '</div><span class="pill' + (r.status === 'متاحة' ? '' : ' warn') + '">' + esc(r.status || '—') + '</span></div>' +
        '<div class="op-m">' + esc(r.type || '—') + (r.tons ? ' · ' + num(r.tons) + ' طن' : '') + (r.trailer_plate ? ' · مقطورة ' + esc(r.trailer_plate) : '') + '</div>' +
        '<div class="op-m">التراخيص: ' + esc(r.license_status || '—') + (r.completeness ? ' · ' + esc(r.completeness) : '') + '</div>';
      c.appendChild(d);
    });
    m.appendChild(c);
  }

  function renderTrips(m, rows) {
    if (!rows.length) { m.appendChild(el('div', 'card', '<div class="empty">مفيش نقلات على حسابك لحد الآن.</div>')); return; }
    var live = rows.filter(function (r) { return ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].indexOf(r.status) >= 0; }).length;
    var done = rows.filter(function (r) { return r.status === 'تم التسليم' || r.status === 'مقفلة مالياً'; }).length;
    m.appendChild(el('div', 'stats', stat(rows.length, 'نقلة', 1) + stat(live, 'جارية') + stat(done, 'خلصت') + stat(rows.filter(function (r) { return r.status === 'ملغاة'; }).length, 'ملغاة')));
    var c = el('div', 'card');
    c.appendChild(el('div', 'card-h', '<div class="card-t">نقلاتي</div><div class="xs muted">آخر ' + num(Math.min(40, rows.length)) + '</div>'));
    rows.slice(0, 40).forEach(function (r) {
      var d = el('div', 'op');
      d.innerHTML = '<div class="op-h"><div class="op-c">' + esc(r.code) + '</div><span class="pill' + (r.status === 'ملغاة' ? ' bad' : '') + '">' + esc(r.status || '—') + '</span></div>' +
        '<div class="op-m">' + esc(r.from_place || '—') + ' ← ' + esc(r.to_place || '—') + '</div>' +
        '<div class="op-m">' + (r.start_date ? dstr(r.start_date) : '—') + (r.plate ? ' · ' + esc(r.plate) : '') + '</div>';
      c.appendChild(d);
    });
    m.appendChild(c);
  }

  function renderMoney(m, rows) {
    if (!rows.length) { m.appendChild(el('div', 'card', '<div class="empty">مفيش حركة مالية على حسابك لحد الآن.</div>')); return; }
    var sum = rows.reduce(function (a, r) { return a + (+r.net || 0); }, 0);
    var paid = rows.reduce(function (a, r) { return a + (+r.payment || 0); }, 0);
    m.appendChild(el('div', 'stats', stat(rows.length, 'حركة', 1) + stat(rows.length - rows.filter(function (r) { return +r.payment > 0; }).length, 'مستنية سداد')));
    var c = el('div', 'card');
    c.appendChild(el('div', 'card-h', '<div class="card-t">فلوسي</div><div class="xs muted">مجموع الحركات الظاهرة</div>'));
    var box = el('div', 'list');
    [['إجمالي المسجّل', num(sum) + ' ج.م'], ['المدفوع', num(paid) + ' ج.م']].forEach(function (p) {
      var r = el('div', 'row');
      r.innerHTML = '<div class="row-k">' + esc(p[0]) + '</div><div class="row-v">' + esc(p[1]) + '</div>';
      box.appendChild(r);
    });
    c.appendChild(box);
    m.appendChild(c);
    var l = el('div', 'card');
    l.appendChild(el('div', 'card-h', '<div class="card-t">الحركات</div><div class="xs muted">' + num(Math.min(30, rows.length)) + '</div>'));
    rows.slice(0, 30).forEach(function (r) {
      var d = el('div', 'op');
      d.innerHTML = '<div class="op-h"><div class="op-c">' + esc(r.type || r.code) + '</div><span class="pill">' + num(r.net) + ' ج.م</span></div>' +
        '<div class="op-m">' + (r.date ? dstr(r.date) : '—') + (r.party_name ? ' · ' + esc(r.party_name) : '') + (r.state ? ' · ' + esc(r.state) : '') + '</div>';
      l.appendChild(d);
    });
    m.appendChild(l);
  }

  function renderDocs(m, rows) {
    if (!rows.length) { m.appendChild(el('div', 'card', '<div class="empty">مفيش عربيات مربوطة بحسابك، فمفيش مستندات.</div>')); return; }
    var c = el('div', 'card');
    c.appendChild(el('div', 'card-h', '<div class="card-t">مستنداتي</div><div class="xs muted">' + num(rows.length) + ' عربية</div>'));
    rows.forEach(function (r) {
      var d = el('div', 'op');
      d.innerHTML = '<div class="op-h"><div class="op-c">' + esc(r.head_plate || r.code) + '</div><span class="pill' + (r.license_status && r.license_status !== 'ساري' ? ' bad' : '') + '">' + esc(r.license_status || '—') + '</span></div>' +
        '<div class="op-m">' + esc(r.type || '—') + (r.brand ? ' · ' + esc(r.brand) : '') + (r.year ? ' · ' + esc(r.year) : '') + '</div>' +
        '<div class="op-m">' + (r.license_start ? 'من ' + dstr(r.license_start) : 'تاريخ الرخصة مش مسجّل') + (r.license_unit ? ' · ' + esc(r.license_unit) : '') + '</div>';
      c.appendChild(d);
    });
    m.appendChild(c);
    m.appendChild(el('div', 'note', 'رفع المستندات وتجديدها من شاشة الإدارة لحد ما نبني رفع الشريك.'));
  }

  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () {
      S.view = b.dataset.view;
      Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (x) { x.classList.toggle('on', x === b); });
      view();
    });
  });

  api('/meta').then(function (j) { S.meta = j; paintHeader(); view(); })
    .catch(function (e) {
      var m = $('#main'); m.innerHTML = '';
      m.appendChild(el('div', 'note bad', esc(e.server ? e.message : 'محتاج تسجيل دخول بحساب شريك.')));
    });
})();
