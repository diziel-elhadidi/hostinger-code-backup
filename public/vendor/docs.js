/* شاشة مستندات المزود — VENDOR-DOC-EXPIRY-AUTO-SUSPEND-UI
   مسارات موجودة: GET /api/vendor-admin/docs?party= · POST /api/vendor-admin/docs/expiry
                  POST /api/vendor-admin/docs/sweep (موظف فقط) · GET /api/vendor-admin/suspensions/check?party= */
(function () {
  'use strict';
  var list = document.getElementById('list'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function api(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { } return { status: r.status, ok: r.ok, body: j }; }); });
  }
  // السيرفر بيرجّع الحالة بالعربي (ساري · قرب يخلص · منتهي) — بنحوّلها لكلاس العرض
  var CLS = { 'ساري': 'ok', 'قرب يخلص': 'soon', 'منتهي': 'expired' };
  var STATE_AR = { ok: 'ساري', soon: 'قرب يخلص', expired: 'منتهي' };

  function render(party, docs, sus) {
    list.textContent = '';
    if (sus && sus.suspended) {
      var w = el('div', 'vrow'); w.appendChild(el('span', 'vstate exp', 'استقبال الطلبات موقوف'));
      w.appendChild(el('span', null, sus.reason || ''));
      list.appendChild(w);
    }
    (docs || []).forEach(function (d) {
      var row = el('div', 'vrow'); row.setAttribute('data-doc', d.doc);
      row.appendChild(el('span', 'vcode', d.doc));
      var st = CLS[d.status] || 'ok';
      row.appendChild(el('span', 'vstate ' + (st === 'expired' ? 'exp' : st === 'soon' ? 'soon' : 'ok'), STATE_AR[st] || d.status || ''));
      row.appendChild(el('span', 'vmeta', d.expires_at ? 'ينتهي ' + d.expires_at : 'مفيش تاريخ'));
      row.appendChild(el('span', 'vmeta', d.days_left == null ? '' : (d.days_left < 0 ? 'متأخر ' + Math.abs(d.days_left) + ' يوم' : 'فاضل ' + d.days_left + ' يوم')));
      row.appendChild(el('span', 'vspacer'));
      var inp = el('input'); inp.setAttribute('data-role', 'expiry'); inp.setAttribute('placeholder', 'YYYY-MM-DD');
      inp.value = d.expires_at || '';
      var save = el('button', 'vbtn', 'حفظ التاريخ'); save.setAttribute('data-act', 'save-expiry');
      save.addEventListener('click', function () { saveExpiry(party, d.doc, inp.value); });
      row.appendChild(inp); row.appendChild(save);
      list.appendChild(row);
    });
    if (!(docs || []).length) list.appendChild(el('p', 'vempty', 'مفيش مستندات مسجّلة للمزود ده.'));
  }

  // حساب المزود: مساحته هو (/api/portal/vendor/docs) — الطرف من الجلسة، مفيش كود بيتكتب
  function loadOwn() {
    say('');
    return api('GET', '/api/portal/vendor/docs').then(function (r) {
      if (!r.ok) { say((r.body && r.body.error) || 'تعذر تحميل مستنداتك.', 'err'); return; }
      render(r.body.party, r.body.docs, r.body);
      var el2 = document.getElementById('party'); if (el2) el2.value = r.body.party || '';
    });
  }

  function load(party) {
    say('');
    return Promise.all([
      api('GET', '/api/vendor-admin/docs?party=' + encodeURIComponent(party)),
      api('GET', '/api/vendor-admin/suspensions/check?party=' + encodeURIComponent(party)),
    ]).then(function (res) {
      var d = res[0], s = res[1];
      if (d.status === 403) { say('مستندات المزود للموظف أو للمزود نفسه بس.', 'err'); list.textContent = ''; return; }
      if (!d.ok) { say((d.body && d.body.error) || 'تعذر تحميل المستندات.', 'err'); return; }
      render(party, d.body.docs, (s.ok ? s.body : null));
    });
  }

  function saveExpiry(party, doc, date) {
    return api('POST', '/api/vendor-admin/docs/expiry', { party: party, doc: doc, expires_at: date }).then(function (r) {
      if (!r.ok) { say((r.body && r.body.error) || 'تعذر حفظ التاريخ.', 'err'); return; }
      say('تم حفظ تاريخ انتهاء «' + doc + '».', 'ok'); load(party);
    });
  }

  function sweep() {
    return api('POST', '/api/vendor-admin/docs/sweep', {}).then(function (r) {
      if (r.status === 403) { say('فحص الانتهاء للموظفين بس.', 'err'); return; }
      if (!r.ok) { say((r.body && r.body.error) || 'تعذر تشغيل الفحص.', 'err'); return; }
      var b = r.body || {};
      say('اتفحص ' + (b.checked || 0) + ' مستند · تنبيه ٣٠ يوم ' + (b.warned30 || 0) + ' · ٧ أيام ' + (b.warned7 || 0) + ' · اتوقف ' + (b.suspended || 0), 'ok');
    });
  }

  document.getElementById('load').addEventListener('click', function () {
    var p = String(document.getElementById('party').value || '').trim();
    if (!p) { say('اكتب كود المزود الأول.', 'err'); return; }
    load(p);
  });
  document.getElementById('sweep').addEventListener('click', sweep);
  api('GET', '/api/portal/vendor/me').then(function (r) { if (r.ok) { document.body.setAttribute('data-mode', 'vendor'); loadOwn(); } });
  window.__vendorDocs = { load: load, loadOwn: loadOwn, sweep: sweep, saveExpiry: saveExpiry };
})();
