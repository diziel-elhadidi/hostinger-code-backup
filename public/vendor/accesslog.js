/* شاشة سجل الوصول — VENDOR-DATA-ISOLATION-UI-ACCESSLOG
   مسار موجود: GET /api/vendor-admin/read-log?party=&limit=  (موظفين بس) */
(function () {
  'use strict';
  var list = document.getElementById('list'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var ENT = { party: 'بيانات المزود', vendor_docs: 'مستنداته', account_roles: 'أدوار حسابه', vendor_credit_limits: 'حد الائتمان', vendor_settlements: 'التسويات' };

  function load() {
    var p = String(document.getElementById('party').value || '').trim();
    var url = '/api/vendor-admin/read-log?limit=100' + (p ? '&party=' + encodeURIComponent(p) : '');
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { }
        list.textContent = '';
        if (r.status === 403) { say('سجل الوصول للموظفين بس.', 'err'); return; }
        if (!r.ok) { say(j.error || 'تعذر تحميل السجل.', 'err'); return; }
        var rows = j.rows || [];
        say(rows.length ? '' : 'مفيش قراءات مسجّلة لحد الآن.');
        rows.forEach(function (x) {
          var row = el('div', 'vrow'); row.setAttribute('data-log', String(x.id));
          row.appendChild(el('span', 'vcode', x.username || ('#' + x.user_id)));
          row.appendChild(el('span', 'vmeta', x.party || ''));
          row.appendChild(el('span', null, ENT[x.entity] || x.entity || ''));
          row.appendChild(el('span', 'vmeta', x.path || ''));
          row.appendChild(el('span', 'vspacer'));
          row.appendChild(el('span', 'vmeta', x.at || ''));
          list.appendChild(row);
        });
      });
    });
  }
  document.getElementById('load').addEventListener('click', load);
  window.__vendorAccessLog = { load: load };
})();
