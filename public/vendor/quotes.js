/* شاشة مقارنة عروض الأسعار — VENDOR-QUOTE-COMPARE-UI
   مسار موجود: GET /api/quotes?offer=CODE  (بيرجّع العروض + المقارنة: أقل/أعلى/متوسط/وسيط/فرق%) */
(function () {
  'use strict';
  var list = document.getElementById('list'), sum = document.getElementById('sum'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function num(v) { return (v == null || v === '') ? '—' : String(Math.round(Number(v) * 100) / 100); }

  function renderSummary(s) {
    sum.textContent = '';
    if (!s) return;
    var box = el('div', 'vrow');
    box.setAttribute('data-summary', '1');
    [['أقل سعر', s.lowest], ['أعلى سعر', s.highest], ['المتوسط', s.average], ['الوسيط', s.median], ['الفرق %', s.spread_pct], ['عدد العروض المسعّرة', s.priced_count]].forEach(function (p) {
      var c = el('span', 'vmeta'); c.setAttribute('data-k', p[0]); c.textContent = p[0] + ': ' + num(p[1]); box.appendChild(c);
    });
    sum.appendChild(box);
  }

  function renderQuotes(rows) {
    list.textContent = '';
    if (!rows.length) { list.appendChild(el('p', 'vempty', 'مفيش عروض مسعّرة على الطلب ده.')); return; }
    rows.forEach(function (q) {
      var row = el('div', 'vrow'); row.setAttribute('data-quote', q.code || '');
      row.appendChild(el('span', 'vcode', q.supplier_name || q.supplier || ''));
      row.appendChild(el('span', null, num(q.price)));
      row.appendChild(el('span', 'vmeta', q.status || ''));
      row.appendChild(el('span', 'vspacer'));
      row.appendChild(el('span', 'vmeta', q.code || ''));
      list.appendChild(row);
    });
  }

  function load() {
    var offer = String(document.getElementById('offer').value || '').trim();
    if (!offer) { say('اكتب كود الطلب الأول.', 'err'); return; }
    say('');
    // ٣١ ديسمبر: أرقام طلب قديم كانت بتفضل معروضة لو الطلب الجديد مش موجود — بنمسح قبل أي تحميل
    sum.textContent = ''; list.textContent = '';
    return fetch('/api/quotes?offer=' + encodeURIComponent(offer), { credentials: 'same-origin' }).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { }
        if (r.status === 403) { say('مقارنة العروض للإدارة والتشغيل.', 'err'); return; }
        if (!r.ok) { say(j.error || 'تعذر تحميل المقارنة.', 'err'); return; }
        renderSummary(j.summary || {});
        renderQuotes(j.quotes || j.rows || []);
      });
    });
  }

  document.getElementById('load').addEventListener('click', load);
  window.__vendorQuotes = { load: load };
})();
