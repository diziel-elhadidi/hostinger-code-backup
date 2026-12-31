'use strict';
// ============================================================================
// public/insnotice-ui.js — شاشة «إخطار التأمين» (INSURER-NOTICE-GATE · DEF-044)
//
// البوابة بتمنع «تم التحميل» لو مفيش إخطار لشركة التأمين على النقلة. الراوت لوحده مش كفاية:
// من غير شاشة، البوابة هتقفل التشغيل والناس مش عارفة تسجّل منين. الشاشة دي بتعرض النقلات
// اللي ناقصة إخطار (من السيرفر — مصدر واحد) وبزرار تسجيل لكل واحدة بقناة من القايمة.
// ============================================================================
(function () {
  function api(path, opt) {
    var o = Object.assign({ credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' } }, opt || {});
    if (o.body && typeof o.body !== 'string') o.body = JSON.stringify(o.body);
    return fetch('/api/' + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error((d && (d.error || d.message)) || ('HTTP ' + r.status));
        return d;
      });
    });
  }
  function el(tag, attrs) {
    var e = document.createElement(tag || 'div'); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null) return;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k === 'style') e.setAttribute('style', v); else e.setAttribute(k, v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i]; if (c == null || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x != null && x !== false) e.appendChild(x.nodeType ? x : document.createTextNode(String(x))); });
      else e.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return e;
  }

  window.pageInsNotice = function (main) {
    main.textContent = '';
    var host = el('div', {});
    main.appendChild(host);
    var load = function () {
      host.textContent = '';
      host.appendChild(el('div', { class: 'dz-empty', text: 'يحمّل…' }));
      return api('ins-notice/pending').then(function (d) {
        host.textContent = '';
        host.appendChild(el('div', { class: 'dz-dec-h' },
          el('h2', {}, 'إخطار شركة التأمين'),
          el('span', { class: 'dz-mut', text: 'ناقص إخطار: ' + d.pending + ' · مسجّل قبل كده: ' + d.notified_total })));
        host.appendChild(el('div', { class: 'dz-mut', style: 'margin:0 0 8px',
          text: 'مفيش تحميل لنقلة من غير إخطار لشركة التأمين. سجّل الإخطار بقناته هنا قبل «تم التحميل».' }));
        if (!d.rows.length) {
          host.appendChild(el('div', { class: 'dz-empty', text: 'مفيش نقلات ناقصة إخطار — كله مسجّل.' }));
          return;
        }
        var box = el('div', {});
        d.rows.forEach(function (r) {
          var sel = el('select', { class: 'dz-sel', style: 'padding:4px;border-radius:6px' });
          (d.channels || []).forEach(function (ch) { sel.appendChild(el('option', { value: ch, text: ch })); });
          var msg = el('span', { class: 'dz-mut', text: '' });
          var btn = el('button', { class: 'dz-btn sm', onclick: function () {
            btn.disabled = true; msg.textContent = 'بيسجّل…';
            api('operations/' + encodeURIComponent(r.code) + '/ins-notice', { method: 'POST', body: { channel: sel.value } })
              .then(function () { return load(); })
              .catch(function (e) { btn.disabled = false; msg.textContent = 'تعذّر: ' + e.message; });
          } }, 'سجّل الإخطار');
          box.appendChild(el('div', { class: 'row', style: 'display:flex;gap:8px;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:8px;margin:0 0 6px;background:var(--card,rgba(0,0,0,.03))' },
            el('div', {}, el('b', { text: r.code }),
              el('span', { class: 'dz-mut', text: ' · ' + (r.status || '') + ' · ' + (r.start_date || '') }),
              (String(r.status || '') !== 'جاري التنفيذ' && String(r.status || '') !== '')
                ? el('span', { class: 'dz-b warn', style: 'margin-inline-start:8px;padding:1px 6px;border-radius:6px;background:#fdf0d5', text: 'عدّت التحميل — تسجيل بأثر رجعي' })
                : null),
            el('div', { style: 'display:flex;gap:6px;align-items:center' }, sel, btn, msg)));
        });
        host.appendChild(box);
      }).catch(function (e) {
        host.textContent = '';
        host.appendChild(el('div', { class: 'dz-card red' }, el('h3', {}, 'تعذّر تحميل الشاشة'), el('div', { class: 'dz-why', text: e.message })));
      });
    };
    return load();
  };
})();
