/* شاشة تدقيق تغييرات الأسعار — VENDOR-CATALOG-SELF-UPDATE-UI-APPROVE
   مسارات موجودة: GET /api/vendor-admin/catalog/pending · POST /api/vendor-admin/catalog/approve { party, item, ok, note } */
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

  function decide(party, item, ok) {
    var note = '';
    if (!ok) {
      note = String(window.prompt('سبب الرفض (٥ حروف على الأقل)', '') || '').trim();
      if (note.length < 5) { say('سبب الرفض إلزامي (٥ حروف على الأقل).', 'err'); return; }
    }
    return call('POST', '/api/vendor-admin/catalog/approve', { party: party, item: item, ok: ok, note: note || null }).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر تنفيذ القرار.', 'err'); return; }
      return load().then(function () { say(ok ? 'تم اعتماد السعر الجديد لـ«' + item + '».' : 'تم رفض تغيير «' + item + '».', 'ok'); });
    });
  }

  function render(rows) {
    list.textContent = '';
    if (!rows.length) { list.appendChild(el('p', 'vempty', 'مفيش تغييرات أسعار مستنية تدقيق.')); return; }
    rows.forEach(function (r) {
      var row = el('div', 'vrow'); row.setAttribute('data-pending', r.party + '|' + r.item);
      row.appendChild(el('span', 'vcode', r.party || ''));
      row.appendChild(el('span', null, r.item || ''));
      row.appendChild(el('span', 'vmeta', 'من ' + (r.price == null ? '—' : r.price) + ' إلى ' + (r.new_price == null ? '—' : r.new_price)));
      row.appendChild(el('span', 'vspacer'));
      var okBtn = el('button', 'vbtn primary', 'اعتمد'); okBtn.setAttribute('data-act', 'approve');
      var noBtn = el('button', 'vbtn danger', 'ارفض'); noBtn.setAttribute('data-act', 'reject');
      okBtn.addEventListener('click', function () { decide(r.party, r.item, true); });
      noBtn.addEventListener('click', function () { decide(r.party, r.item, false); });
      row.appendChild(okBtn); row.appendChild(noBtn);
      list.appendChild(row);
    });
  }

  function load() {
    return call('GET', '/api/vendor-admin/catalog/pending').then(function (r) {
      if (r.status === 403) { say('تدقيق الأسعار للموظفين بس.', 'err'); list.textContent = ''; return; }
      if (!r.ok) { say(r.body.error || 'تعذر تحميل القايمة.', 'err'); return; }
      render(r.body.rows || []);
    });
  }
  document.getElementById('load').addEventListener('click', load);
  load();
  window.__vendorCatalogApprove = { load: load, decide: decide };
})();
