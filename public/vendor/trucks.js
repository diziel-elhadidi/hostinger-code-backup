/* شاشة ربط العربية ونقلها — VENDOR-TRUCK-UNLINK-TRANSFER-UI + VENDOR-TRUCK-LINK-HISTORY-UI
   مسارات موجودة: GET /api/vendor-admin/trucks/:code/history · POST /:code/link · POST /:code/unlink */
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

  function render(data) {
    list.textContent = '';
    (data.rows || []).forEach(function (h) {
      var r = el('div', 'vrow'); r.setAttribute('data-hist', h.status || '');
      r.appendChild(el('span', 'vcode', (h.supplier || 'بدون مزود')));
      r.appendChild(el('span', 'vmeta', h.status || ''));
      r.appendChild(el('span', null, h.reason || ''));
      r.appendChild(el('span', 'vspacer'));
      r.appendChild(el('span', 'vmeta', (h.from_at || '') + (h.updated_at ? ' → ' + h.updated_at : '')));
      list.appendChild(r);
    });
    if (!(data.rows || []).length) list.appendChild(el('p', 'vempty', 'مفيش تاريخ ربط للعربية دي.'));
  }

  function load() {
    var t = val('truck');
    if (!t) { say('اكتب كود العربية.', 'err'); return; }
    return call('GET', '/api/vendor-admin/trucks/' + encodeURIComponent(t) + '/history').then(function (r) {
      if (r.status === 403) { say('ربط العربيات للموظفين بس.', 'err'); list.textContent = ''; return; }
      if (!r.ok) { say(r.body.error || 'تعذر تحميل التاريخ.', 'err'); return; }
      say(''); render(r.body);
    });
  }

  function link() {
    var t = val('truck'), s = val('supplier'), reason = val('reason');
    if (!t || !s) { say('كود العربية وكود المزود مطلوبين.', 'err'); return; }
    if (reason.length < 5) { say('سبب النقل إلزامي (٥ حروف على الأقل).', 'err'); return; }
    return call('POST', '/api/vendor-admin/trucks/' + encodeURIComponent(t) + '/link', { supplier: s, reason: reason }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر الربط.', 'err'); return; }
      say('تم ربط ' + t + ' بـ' + s + '.', 'ok'); load();
    });
  }

  function unlink() {
    var t = val('truck'), reason = val('reason');
    if (!t) { say('اكتب كود العربية.', 'err'); return; }
    if (reason.length < 5) { say('سبب فك الربط إلزامي (٥ حروف على الأقل).', 'err'); return; }
    return call('POST', '/api/vendor-admin/trucks/' + encodeURIComponent(t) + '/unlink', { reason: reason }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر فك الربط.', 'err'); return; }
      say('تم فك ربط ' + t + '.', 'ok'); load();
    });
  }
  document.getElementById('load').addEventListener('click', load);
  document.getElementById('link').addEventListener('click', link);
  document.getElementById('unlink').addEventListener('click', unlink);
  window.__vendorTrucks = { load: load, link: link, unlink: unlink };
})();
