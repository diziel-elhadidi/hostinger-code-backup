/* شاشة السعر حسب المنطقة/العميل — VENDOR-PRICE-BY-REGION-CUSTOMER-UI
   مسارات موجودة: GET /api/vendor-admin/prices?party= · /prices/resolve · POST /prices */
(function () {
  'use strict';
  var list = document.getElementById('list'), sum = document.getElementById('sum'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function call(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { } return { status: r.status, ok: r.ok, body: j }; }); });
  }
  function val(id) { return String(document.getElementById(id).value || '').trim(); }
  var SCOPE_AR = { customer: 'عميل', region: 'منطقة', 'default': 'افتراضي' };

  function showPrice(j) {
    sum.textContent = '';
    var box = el('div', 'vrow'); box.setAttribute('data-price', j.price == null ? '' : String(j.price));
    box.appendChild(el('span', 'vcode', 'السعر: ' + (j.price == null ? 'مفيش قاعدة' : j.price)));
    box.appendChild(el('span', 'vmeta', 'المصدر: ' + (SCOPE_AR[j.scope_type] || j.scope_type || j.reason || '—')));
    if (j.scope_value) box.appendChild(el('span', 'vmeta', String(j.scope_value)));
    sum.appendChild(box);
  }

  function resolve() {
    var p = val('party'), item = val('item');
    if (!p || !item) { say('كود المزود والبند مطلوبين.', 'err'); return; }
    var url = '/api/vendor-admin/prices/resolve?party=' + encodeURIComponent(p) + '&item=' + encodeURIComponent(item)
      + (val('customer') ? '&customer=' + encodeURIComponent(val('customer')) : '')
      + (val('region') ? '&region=' + encodeURIComponent(val('region')) : '');
    return call('GET', url).then(function (r) {
      if (r.status === 403) { say('قوايم الأسعار للموظفين بس.', 'err'); return; }
      if (!r.ok) { say(r.body.error || 'تعذر حساب السعر.', 'err'); return; }
      say(''); showPrice(r.body);
    });
  }

  function loadRules() {
    var p = val('party');
    if (!p) return;
    return call('GET', '/api/vendor-admin/prices?party=' + encodeURIComponent(p)).then(function (r) {
      list.textContent = '';
      if (!r.ok) return;
      (r.body.rows || []).forEach(function (x) {
        var row = el('div', 'vrow'); row.setAttribute('data-rule', x.id);
        row.appendChild(el('span', 'vcode', x.item || ''));
        row.appendChild(el('span', null, SCOPE_AR[x.scope_type] || x.scope_type || ''));
        row.appendChild(el('span', 'vmeta', x.scope_value || ''));
        row.appendChild(el('span', 'vspacer'));
        row.appendChild(el('span', 'vmeta', String(x.price)));
        list.appendChild(row);
      });
    });
  }

  function save() {
    var p = val('party'), item = val('item'), scope = val('scope') || 'default', sv = val('scopeValue'), price = Number(val('price'));
    if (!p || !item) { say('كود المزود والبند مطلوبين.', 'err'); return; }
    if (!Number.isFinite(price) || price <= 0) { say('السعر لازم يكون أكبر من صفر.', 'err'); return; }
    var body = { party: p, item: item, scope_type: scope, price: price };
    if (sv) body.scope_value = sv;
    if (val('priority')) body.priority = Number(val('priority'));
    return call('POST', '/api/vendor-admin/prices', body).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر الحفظ.', 'err'); return; }
      return loadRules().then(function () { say('تم حفظ القاعدة.', 'ok'); });
    });
  }
  document.getElementById('resolve').addEventListener('click', resolve);
  document.getElementById('save').addEventListener('click', save);
  window.__vendorPrices = { resolve: resolve, save: save, loadRules: loadRules };
})();
