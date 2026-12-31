/* شاشة رفض/تصحيح فاتورة المزود — VENDOR-INVOICE-REJECT-CORRECT-UI
   مسارات موجودة: POST /api/vendor-admin/invoices/reject · /correct · GET /events?invoice_no= */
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
    if (!rows.length) { list.appendChild(el('p', 'vempty', 'مفيش أحداث على الفاتورة دي.')); return; }
    rows.forEach(function (e) {
      var r = el('div', 'vrow'); r.setAttribute('data-event', e.action || '');
      r.appendChild(el('span', 'vcode', e.action || ''));
      r.appendChild(el('span', null, e.reason || ''));
      r.appendChild(el('span', 'vmeta', (e.original_total != null ? 'الأصل ' + e.original_total : '') + (e.new_total != null ? ' ← ' + e.new_total : '')));
      r.appendChild(el('span', 'vspacer'));
      r.appendChild(el('span', 'vmeta', e.at || ''));
      list.appendChild(r);
    });
  }

  function load() {
    var no = val('invoice');
    if (!no) { say('اكتب رقم الفاتورة.', 'err'); return; }
    return call('GET', '/api/vendor-admin/invoices/events?invoice_no=' + encodeURIComponent(no)).then(function (r) {
      if (r.status === 403) { say('الرفض والتصحيح للمحاسبة والإدارة.', 'err'); list.textContent = ''; return; }
      if (!r.ok) { say(r.body.error || 'تعذر تحميل الأحداث.', 'err'); return; }
      say(''); render(r.body.rows || r.body.events || []);
    });
  }

  function reject() {
    var no = val('invoice'), reason = val('reason');
    if (!no) { say('اكتب رقم الفاتورة.', 'err'); return; }
    if (reason.length < 5) { say('سبب الرفض إلزامي (٥ حروف على الأقل).', 'err'); return; }
    return call('POST', '/api/vendor-admin/invoices/reject', { invoice_no: no, reason: reason }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر الرفض.', 'err'); return; }
      say('اترفضت الفاتورة ' + no + '.', 'ok'); load();
    });
  }

  function correct() {
    var no = val('invoice'), total = Number(val('total')), reason = val('reason');
    if (!no) { say('اكتب رقم الفاتورة.', 'err'); return; }
    if (!(total > 0)) { say('الإجمالي المصحح لازم يكون أكبر من صفر.', 'err'); return; }
    if (reason.length < 5) { say('سبب التصحيح إلزامي (٥ حروف على الأقل).', 'err'); return; }
    return call('POST', '/api/vendor-admin/invoices/correct', { invoice_no: no, total: total, reason: reason }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر التصحيح.', 'err'); return; }
      say('اتعملت فاتورة مصححة للأصل ' + no + ' بإجمالي ' + total + '.', 'ok'); load();
    });
  }

  document.getElementById('load').addEventListener('click', load);
  document.getElementById('reject').addEventListener('click', reject);
  document.getElementById('correct').addEventListener('click', correct);
  window.__vendorInvoice = { load: load, reject: reject, correct: correct };
})();
