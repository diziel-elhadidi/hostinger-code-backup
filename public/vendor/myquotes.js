/* شاشة عروضي + سحب العرض — VENDOR-QUOTE-REJECT-WITHDRAW-UI
   مسارات موجودة: GET /api/portal/home (بيرجّع quotes للمزود) · POST /api/portal/quotes/:code { cancel, note } */
(function () {
  'use strict';
  var list = document.getElementById('list'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function money(v) { return v == null || v === '' ? '—' : String(v); }

  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body || {}) })
      .then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { } return { status: r.status, ok: r.ok, body: j }; }); });
  }

  function withdraw(code) {
    var note = String((document.querySelector('[data-note="' + code + '"]') || {}).value || '').trim();
    if (note.length < 5) { say('سبب الانسحاب مطلوب (٥ حروف على الأقل).', 'err'); return; }
    return post('/api/portal/quotes/' + encodeURIComponent(code), { cancel: true, note: note }).then(function (r) {
      if (!r.ok) { say((r.body && r.body.error) || 'تعذر الانسحاب.', 'err'); return; }
      say('تم سحب العرض ' + code + '.', 'ok'); load();
    });
  }

  function row(q) {
    var r = el('div', 'vrow'); r.setAttribute('data-quote', q.code || '');
    r.appendChild(el('span', 'vcode', q.offer || ''));
    r.appendChild(el('span', null, money(q.price)));
    r.appendChild(el('span', 'vmeta', q.state || q.status || ''));
    r.appendChild(el('span', 'vspacer'));
    if (q.can_withdraw) {
      var inp = el('input'); inp.setAttribute('data-note', q.code); inp.setAttribute('placeholder', 'سبب السحب');
      var b = el('button', 'vbtn danger', 'اسحب العرض'); b.setAttribute('data-act', 'withdraw');
      b.addEventListener('click', function () { withdraw(q.code); });
      r.appendChild(inp); r.appendChild(b);
    } else {
      r.appendChild(el('span', 'vmeta', 'الانسحاب مش متاح'));
    }
    return r;
  }

  function load() {
    return fetch('/api/portal/home', { credentials: 'same-origin' }).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { }
        list.textContent = '';
        if (!r.ok) { say(j.error || 'تعذر تحميل عروضك.', 'err'); return; }
        var qs = j.quotes || [];
        if (!qs.length) { list.appendChild(el('p', 'vempty', 'مفيش عروض عليك دلوقتي.')); return; }
        qs.forEach(function (q) { list.appendChild(row(q)); });
      });
    });
  }
  load();
  window.__vendorMyQuotes = { load: load, withdraw: withdraw };
})();
