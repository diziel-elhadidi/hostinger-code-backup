/* شاشة كتالوج المزود — VENDOR-CATALOG-SELF-UPDATE-UI
   مسارات: GET/POST /api/portal/vendor/catalog (طرف المزود من الجلسة) */
(function () {
  'use strict';
  var list = document.getElementById('list'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function call(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { } return { status: r.status, ok: r.ok, body: j }; }); });
  }
  function val(id) { return String(document.getElementById(id).value || '').trim(); }

  function render(rows) {
    list.textContent = '';
    if (!rows.length) { list.appendChild(el('p', 'vempty', 'مفيش بنود في كتالوجك. ضيف أول بند من فوق.')); return; }
    rows.forEach(function (r) {
      var row = el('div', 'vrow'); row.setAttribute('data-item', r.item || '');
      row.appendChild(el('span', 'vcode', r.item || ''));
      row.appendChild(el('span', null, 'السعر: ' + (r.price == null ? '—' : r.price)));
      if (r.new_price != null) row.appendChild(el('span', 'vmeta', 'المطلوب: ' + r.new_price));
      row.appendChild(el('span', 'vmeta', 'المخزون: ' + (r.stock == null ? '—' : r.stock)));
      row.appendChild(el('span', 'vspacer'));
      row.appendChild(el('span', 'vstate ' + (r.status === 'معتمد' ? 'ok' : 'soon'), r.status || ''));
      list.appendChild(row);
    });
  }

  function load() {
    return call('GET', '/api/portal/vendor/catalog').then(function (r) {
      if (r.status === 403) { say('الكتالوج لحساب المزود.', 'err'); list.textContent = ''; return; }
      if (!r.ok) { say(r.body.error || 'تعذر تحميل الكتالوج.', 'err'); return; }
      render(r.body.rows || []);
    });
  }

  function save() {
    var item = val('item');
    if (!item) { say('اسم البند مطلوب.', 'err'); return; }
    var body = { item: item };
    if (val('price')) body.price = Number(val('price'));
    if (val('stock')) body.stock = Number(val('stock'));
    if (val('unit')) body.unit = val('unit');
    return call('POST', '/api/portal/vendor/catalog', body).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر الحفظ.', 'err'); return; }
      return load().then(function () { say('تم حفظ «' + item + '» — تغيير السعر مستني تدقيق الموظف.', 'ok'); });
    });
  }
  document.getElementById('save').addEventListener('click', save);
  load();
  window.__vendorCatalog = { load: load, save: save };
})();
