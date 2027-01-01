/* شاشة المطابقة الثلاثية — VENDOR-INVOICE-3WAY-MATCH-UI
   مسارات موجودة: GET /api/vendor-admin/match?invoice= · POST /api/vendor-admin/match/receipt · /approve · GET /report */
(function () {
  'use strict';
  var list = document.getElementById('list'), sum = document.getElementById('sum'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function n(v) { return v == null ? '—' : String(v); }
  function call(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { } return { status: r.status, ok: r.ok, body: j }; }); });
  }
  var ST_AR = { 'مطابقة': 'مطابقة', 'فروقات': 'فروقات', 'ناقصة البيانات': 'ناقصة البيانات' };

  function render(m) {
    sum.textContent = ''; list.textContent = '';
    var box = el('div', 'vrow'); box.setAttribute('data-summary', '1');
    [['الفاتورة', m.invoice], ['الطلب', m.ordered], ['الاستلام', m.received], ['الحالة', ST_AR[m.status] || m.status]].forEach(function (p) {
      var c = el('span', 'vmeta'); c.setAttribute('data-k', p[0]); c.textContent = p[0] + ': ' + n(p[1]); box.appendChild(c);
    });
    sum.appendChild(box);
    if (m.diffs && m.diffs.length) {
      m.diffs.forEach(function (d) {
        var r = el('div', 'vrow'); r.setAttribute('data-diff', d.between || '');
        r.appendChild(el('span', 'vcode', d.between || ''));
        if (d.note) r.appendChild(el('span', null, d.note));
        if (d.ordered != null || d.received != null) r.appendChild(el('span', null, 'طلب ' + n(d.ordered) + ' · استلام ' + n(d.received)));
        if (d.invoice != null) r.appendChild(el('span', null, 'فاتورة ' + n(d.invoice) + ' · استلام ' + n(d.received)));
        if (d.delta != null) r.appendChild(el('span', 'vmeta', 'الفرق ' + n(d.delta)));
        list.appendChild(r);
      });
    }
    var act = el('div', 'vrow');
    var recv = el('button', 'vbtn', 'تسجيل استلام'); recv.setAttribute('data-act', 'receipt');
    var appr = el('button', 'vbtn primary', 'اعتماد الدفع'); appr.setAttribute('data-act', 'approve');
    if (m.status !== 'مطابقة') { appr.setAttribute('disabled', 'disabled'); }
    recv.addEventListener('click', function () { recordReceipt(m.invoice_no); });
    appr.addEventListener('click', function () { approve(m.invoice_no); });
    act.appendChild(recv); act.appendChild(appr);
    if (m.approved) act.appendChild(el('span', 'vmeta', 'معتمد بمبلغ ' + n(m.approved.approved_amount)));
    list.appendChild(act);
  }

  function load() {
    var no = String(document.getElementById('invoice').value || '').trim();
    if (!no) { say('اكتب رقم الفاتورة الأول.', 'err'); return; }
    say(''); sum.textContent = ''; list.textContent = '';
    return call('GET', '/api/vendor-admin/match?invoice=' + encodeURIComponent(no)).then(function (r) {
      if (r.status === 403) { say('المطابقة الثلاثية للموظفين — المزود مايشوفهاش.', 'err'); return; }
      if (!r.ok) { say(r.body.error || 'تعذر تحميل المطابقة.', 'err'); return; }
      render(r.body);
    });
  }
  function recordReceipt(no) {
    var v = String(window.prompt('المبلغ المستلم فعليًا؟', '') || '').trim();
    if (!v) return;
    return call('POST', '/api/vendor-admin/match/receipt', { invoice_no: no, received_amount: Number(v) }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر تسجيل الاستلام.', 'err'); return; }
      say('اتسجل استلام ' + v + '.', 'ok'); load();
    });
  }
  function approve(no) {
    return call('POST', '/api/vendor-admin/match/approve', { invoice_no: no }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'الدفع مقفول — المطابقة مش مكتملة.', 'err'); return; }
      say('تم اعتماد الدفع.', 'ok'); load();
    });
  }
  document.getElementById('load').addEventListener('click', load);
  window.__vendorMatch = { load: load, recordReceipt: recordReceipt, approve: approve };
})();
