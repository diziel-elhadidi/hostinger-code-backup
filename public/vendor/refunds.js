/* شاشة الاسترداد وعكس القيد — VENDOR-REFUND-REVERSAL-UI
   مسارات موجودة: POST /api/vendor-admin/refunds/reverse { entry_id, reason }
                  POST /api/vendor-admin/refunds/refund { party, amount, reason } · GET /api/vendor-admin/refunds */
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
  var KIND = { reversal: 'عكس قيد', cash: 'استرداد نقدي', refund: 'استرداد' };

  function render(rows) {
    list.textContent = '';
    if (!rows.length) { list.appendChild(el('p', 'vempty', 'مفيش استردادات أو عكوس مسجلة.')); return; }
    rows.forEach(function (x) {
      var r = el('div', 'vrow'); r.setAttribute('data-refund', x.kind || '');
      r.appendChild(el('span', 'vcode', KIND[x.kind] || x.kind || ''));
      r.appendChild(el('span', null, x.amount == null ? '' : String(x.amount)));
      r.appendChild(el('span', 'vmeta', x.party || ''));
      r.appendChild(el('span', 'vmeta', x.reason || ''));
      r.appendChild(el('span', 'vspacer'));
      r.appendChild(el('span', 'vmeta', x.reversal_no || x.refund_entry_no || ''));
      list.appendChild(r);
    });
  }

  function report() {
    return call('GET', '/api/vendor-admin/refunds').then(function (r) {
      if (r.status === 403) { say('تقرير الاستردادات للإدارة والمحاسب.', 'err'); list.textContent = ''; return; }
      if (!r.ok) { say(r.body.error || 'تعذر تحميل التقرير.', 'err'); return; }
      say(''); render(r.body.rows || []);
    });
  }

  function reverse() {
    var id = Number(val('entry')), reason = val('reason');
    if (!id) { say('رقم القيد مطلوب.', 'err'); return; }
    if (reason.length < 5) { say('سبب العكس إلزامي (٥ حروف على الأقل).', 'err'); return; }
    return call('POST', '/api/vendor-admin/refunds/reverse', { entry_id: id, reason: reason }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر العكس.', 'err'); return; }
      return report().then(function () { say('اتعمل قيد عكسي للقيد ' + id + '.', 'ok'); });
    });
  }

  function refund() {
    var party = val('party'), amount = Number(val('amount')), reason = val('reason');
    if (!party) { say('كود المزود مطلوب.', 'err'); return; }
    if (!(amount > 0)) { say('المبلغ لازم يكون أكبر من صفر.', 'err'); return; }
    if (reason.length < 5) { say('سبب الاسترداد إلزامي (٥ حروف على الأقل).', 'err'); return; }
    return call('POST', '/api/vendor-admin/refunds/refund', { party: party, amount: amount, reason: reason }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر الاسترداد.', 'err'); return; }
      return report().then(function () { say('اتسجل استرداد ' + amount + ' من ' + party + '.', 'ok'); });
    });
  }
  document.getElementById('reverse').addEventListener('click', reverse);
  document.getElementById('refund').addEventListener('click', refund);
  document.getElementById('report').addEventListener('click', report);
  window.__vendorRefunds = { reverse: reverse, refund: refund, report: report };
})();
