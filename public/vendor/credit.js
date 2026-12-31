/* شاشة سقف الائتمان — VENDOR-CREDIT-LIMIT-UI
   مسارات موجودة: GET /api/vendor-admin/credit (تقرير) · GET /credit/check?party=&amount= · POST /credit/limit */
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
  var ST = { 'داخل السقف': 'ok', 'قرب السقف': 'soon', 'تجاوز': 'exp', 'بدون سقف': 'ok' };

  function render(g) {
    list.textContent = '';
    var r = el('div', 'vrow'); r.setAttribute('data-credit', g.status || '');
    r.appendChild(el('span', 'vcode', g.party || ''));
    r.appendChild(el('span', 'vstate ' + (ST[g.status] || 'ok'), g.status || ''));
    r.appendChild(el('span', null, 'السقف: ' + (g.limit == null ? 'بدون' : g.limit)));
    r.appendChild(el('span', null, 'المستخدم: ' + (g.used == null ? '—' : g.used)));
    r.appendChild(el('span', 'vmeta', 'المتاح: ' + (g.remaining == null ? '—' : g.remaining)));
    list.appendChild(r);
  }

  function save() {
    var party = val('party'), limit = Number(val('limit')), warn = Number(val('warn') || 70);
    if (!party) { say('كود المزود مطلوب.', 'err'); return; }
    if (!(limit >= 0)) { say('السقف لازم يكون صفر أو أكبر.', 'err'); return; }
    return call('POST', '/api/vendor-admin/credit/limit', { party: party, limit: limit, warn_pct: warn }).then(function (r) {
      if (r.status === 403) { say('سقف الائتمان لمدير النظام أو التنفيذي.', 'err'); return; }
      if (!r.ok) { say(r.body.error || 'تعذر الحفظ.', 'err'); return; }
      say('تم حفظ السقف ' + limit + ' لـ' + party + '.', 'ok'); check();
    });
  }

  function check() {
    var party = val('party'), amount = val('limit');
    if (!party) { say('كود المزود مطلوب.', 'err'); return; }
    var url = '/api/vendor-admin/credit/check?party=' + encodeURIComponent(party) + (amount ? '&amount=' + encodeURIComponent(amount) : '');
    return call('GET', url).then(function (r) {
      if (r.status === 403) { say('فحص سقف مزود تاني للإدارة بس.', 'err'); list.textContent = ''; return; }
      if (!r.ok) { say(r.body.error || 'تعذر الفحص.', 'err'); return; }
      say(''); render(r.body);
    });
  }
  document.getElementById('save').addEventListener('click', save);
  document.getElementById('check').addEventListener('click', check);
  window.__vendorCredit = { save: save, check: check };
})();
