/* شاشة تسوية آخر الشهر — VENDOR-MONTH-END-SETTLEMENT-UI
   مسارات موجودة: GET /api/vendor-admin/settlements?party=&period= · POST /api/vendor-admin/settlements/close */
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

  function render(data) {
    sum.textContent = ''; list.textContent = '';
    var box = el('div', 'vrow'); box.setAttribute('data-summary', '1');
    var tot = data.totals || {};
    [['الفترة', data.period], ['الرصيد', tot.open_total != null ? tot.open_total : data.open_total], ['عدد البنود', (data.invoices || []).length], ['التسوية', data.settlement ? 'مقفولة' : 'مفتوحة']].forEach(function (p) {
      var c = el('span', 'vmeta'); c.setAttribute('data-k', p[0]); c.textContent = p[0] + ': ' + (p[1] == null ? '—' : p[1]); box.appendChild(c);
    });
    sum.appendChild(box);
    (data.invoices || []).forEach(function (r) {
      var row = el('div', 'vrow'); row.setAttribute('data-line', r.invoice_no || r.ref || '');
      row.appendChild(el('span', 'vcode', r.invoice_no || r.ref || ''));
      row.appendChild(el('span', null, r.total == null ? '' : String(r.total)));
      row.appendChild(el('span', 'vmeta', r.status || ''));
      list.appendChild(row);
    });
    if (!(data.invoices || []).length) list.appendChild(el('p', 'vempty', 'مفيش بنود على المزود في الفترة دي.'));
  }

  function statement() {
    var p = val('party'), per = val('period');
    if (!p || !per) { say('كود المزود والفترة مطلوبين.', 'err'); return; }
    return call('GET', '/api/vendor-admin/settlements?party=' + encodeURIComponent(p) + '&period=' + encodeURIComponent(per)).then(function (r) {
      if (r.status === 403) { say('كشف حساب المزود للموظفين أو للمزود نفسه.', 'err'); sum.textContent = ''; list.textContent = ''; return; }
      if (!r.ok) { say(r.body.error || 'تعذر تحميل الكشف.', 'err'); return; }
      say(''); render(r.body);
    });
  }

  function close() {
    var p = val('party'), per = val('period');
    if (!p || !per) { say('كود المزود والفترة مطلوبين.', 'err'); return; }
    return call('POST', '/api/vendor-admin/settlements/close', { party: p, period: per }).then(function (r) {
      if (r.status === 403) { say('قفل التسوية لمدير النظام أو التنفيذي أو المحاسب.', 'err'); return; }
      if (!r.ok) { say(r.body.error || 'تعذر القفل.', 'err'); return; }
      return statement().then(function () { say('تم قفل تسوية ' + per + ' لـ' + p + '.', 'ok'); });
    });
  }
  document.getElementById('statement').addEventListener('click', statement);
  document.getElementById('close').addEventListener('click', close);
  window.__vendorSettle = { statement: statement, close: close };
})();
