/* شاشة اعتماد المزودين — VENDOR-APPROVAL-BEFORE-ACTIVE-UI
   بتنادي نفس مسارات الـAPI الموجودة:
     GET  /api/admin/vendors/pending
     POST /api/admin/vendors/:code/approve
     POST /api/admin/vendors/:code/reject  { reason }
   مفيش منطق اعتماد في الواجهة — القرار والصلاحية في السيرفر، والشاشة بتعرض النتيجة. */
(function () {
  'use strict';
  var list = document.getElementById('list');
  var msg = document.getElementById('msg');

  function say(text, kind) { msg.textContent = text || ''; msg.className = 'vmsg' + (kind ? ' ' + kind : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  function api(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { j = {}; }
        return { status: r.status, ok: r.ok, body: j };
      });
    });
  }

  function rowHtml(r) {
    var row = el('div', 'vrow'); row.setAttribute('data-code', r.code);
    row.appendChild(el('span', 'vcode', r.code));
    row.appendChild(el('span', null, r.name || ''));
    row.appendChild(el('span', 'vmeta', (r.supplier_class || '—') + ' · ' + (r.phone || '—')));
    row.appendChild(el('span', 'vmeta', r.waiting_days == null ? 'من غير تاريخ' : 'مستني ' + r.waiting_days + ' يوم'));
    row.appendChild(el('span', 'vspacer'));
    var ok = el('button', 'vbtn primary', 'اعتماد'); ok.setAttribute('data-act', 'approve');
    var no = el('button', 'vbtn danger', 'رفض'); no.setAttribute('data-act', 'reject');
    ok.addEventListener('click', function () { decide(r.code, 'approve'); });
    no.addEventListener('click', function () { askReason(row, r.code); });
    row.appendChild(ok); row.appendChild(no);
    return row;
  }

  function askReason(row, code) {
    if (row.querySelector('.vreason')) return;
    var wrap = el('div', 'vreason');
    var inp = el('input'); inp.setAttribute('placeholder', 'سبب الرفض (٥ حروف على الأقل)'); inp.setAttribute('data-role', 'reason');
    var go = el('button', 'vbtn danger', 'تأكيد الرفض'); go.setAttribute('data-act', 'reject-confirm');
    go.addEventListener('click', function () { decide(code, 'reject', inp.value); });
    wrap.appendChild(inp); wrap.appendChild(go); row.appendChild(wrap); inp.focus();
  }

  function decide(code, action, reason) {
    say('');
    var url = '/api/admin/vendors/' + encodeURIComponent(code) + '/' + action;
    api('POST', url, action === 'reject' ? { reason: reason || '' } : {}).then(function (res) {
      if (res.status === 403) { say('مالكش صلاحية اعتماد مزودين — القرار للإدارة أو مسؤول البيانات المخوّل.', 'err'); return; }
      if (res.status === 404) { say('المزود مش موجود.', 'err'); return; }
      if (!res.ok) { say((res.body && res.body.error) || 'مش عارف أنفّذ القرار.', 'err'); return; }
      say(action === 'approve' ? 'تم اعتماد ' + code + ' — بقى نشط.' : 'تم رفض ' + code + ' بسبب: ' + (res.body.reason || reason), 'ok');
      load();
    });
  }

  function load() {
    return api('GET', '/api/admin/vendors/pending').then(function (res) {
      list.textContent = '';
      if (res.status === 403) { say('مالكش صلاحية مراجعة المزودين.', 'err'); list.appendChild(el('p', 'vempty', 'مفيش حاجة تتعرض لحسابك.')); return; }
      if (!res.ok) { say((res.body && res.body.error) || 'تعذر تحميل القائمة.', 'err'); return; }
      var rows = (res.body && res.body.rows) || [];
      if (!rows.length) { list.appendChild(el('p', 'vempty', 'مفيش مزودين تحت المراجعة.')); return; }
      rows.forEach(function (r) { list.appendChild(rowHtml(r)); });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
  window.__vendorApproval = { load: load, decide: decide };
})();
