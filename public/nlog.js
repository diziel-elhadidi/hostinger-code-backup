// سجل الأرقام المرقّم (DEC-157) — كل رسالة/إجراء ياخد رقم ACT-xxx ثابت
(function () {
  'use strict';
  function h(tag, attrs) {
    var el = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i]; if (c == null || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x != null) el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
      else el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return el;
  }
  function api(path, opt) {
    var o = Object.assign({ credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-requested-with': 'app' } }, opt || {});
    if (o.body && typeof o.body !== 'string') o.body = JSON.stringify(o.body);
    return fetch('/api/' + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error((d && (d.error || d.message)) || ('HTTP ' + r.status));
        return d;
      });
    });
  }
  function toast(t) {
    if (typeof window.toast === 'function') return window.toast(t);
    var d = h('div', { text: t, style: 'position:fixed;bottom:20px;inset-inline-start:20px;background:#0f3f4c;color:#fff;padding:10px 14px;border-radius:8px;z-index:9999' });
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2800);
  }
  var CSS = '.nlg-wrap .nlg-card{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:12px;margin-bottom:10px}' +
    '.nlg-wrap input,.nlg-wrap select,.nlg-wrap textarea{background:#0b2027;color:#eaf3f5;border:1px solid #2b5561;border-radius:6px;padding:6px 8px;font:inherit}' +
    '.nlg-wrap button{background:#1f6b7e;color:#fff;border:0;border-radius:6px;padding:7px 12px;font:inherit;cursor:pointer}' +
    '.nlg-wrap table{width:100%;border-collapse:collapse}' +
    '.nlg-wrap th,.nlg-wrap td{padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.09);text-align:start;color:#eaf3f5;font-size:14px}' +
    '.nlg-wrap th{background:rgba(255,255,255,.05)}' +
    '.nlg-wrap .nlg-code{font-weight:700;color:#7fd1e0;font-variant-numeric:tabular-nums}' +
    '.nlg-wrap .nlg-next{font-size:22px;font-weight:700;color:#7fd1e0}';
  function ensureCss() { if (document.getElementById('nlg-css')) return; var st = document.createElement('style'); st.id = 'nlg-css'; st.textContent = CSS; document.head.appendChild(st); }

  window.pageNlog = async function (main) {
    main.textContent = ''; ensureCss();
    var wrap = h('div', { class: 'nlg-wrap' }); main.appendChild(wrap);
    var st = null;
    async function load() { st = await api('nlog'); draw(); }
    function draw() {
      wrap.textContent = '';
      var kind = h('select', {}, ['سؤال', 'إجابة', 'إجراء', 'إشعار'].map(function (x) { return h('option', { value: x }, x); }));
      var body = h('textarea', { placeholder: 'النص أو وصف الإجراء', rows: '2', style: 'width:100%' });
      var ref = h('input', { placeholder: 'مرجع (رقم قرار DEC-xxx / رقم رسالة)' });
      wrap.appendChild(h('div', { class: 'nlg-card' },
        h('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'سجل التواصل والأفعال'),
          h('span', { class: 'nlg-next' }, st.next),
          h('span', { class: 'nlg-code', style: 'opacity:.8' }, 'الرقم الذي سيأخذه القيد التالي')
        ),
        h('p', { style: 'margin:8px 0;opacity:.75' }, 'كل رسالة أو إجراء بيتسجل برقم ثابت ACT-xxx ويرجع في نفس النداء، ويظهر في الجدول تحت وفي الداشبورد.'),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' }, kind, ref,
          h('button', { onclick: async function () {
            try { var r = await api('nlog', { method: 'POST', body: { kind: kind.value, body: body.value, ref_no: ref.value } }); toast('اتسجل: ' + r.code); body.value = ''; ref.value = ''; await load(); } catch (e) { toast(e.message); }
          } }, 'سجّل وطلّع الرقم')),
        h('div', { style: 'margin-top:8px' }, body)
      ));
      var tb = h('tbody', {});
      st.rows.forEach(function (r) {
        tb.appendChild(h('tr', {},
          h('td', { class: 'nlg-code' }, r.code || ('ACT-' + String(r.id).padStart(3, '0'))),
          h('td', {}, r.kind),
          h('td', {}, r.body),
          h('td', {}, r.ref_no || '—'),
          h('td', {}, r.actor || '—'),
          h('td', { style: 'white-space:nowrap' }, String(r.at || '').replace('T', ' ').slice(0, 16))
        ));
      });
      wrap.appendChild(h('div', { class: 'nlg-card', style: 'padding:0;overflow:auto' },
        h('table', {},
          h('thead', {}, h('tr', {}, ['الرقم', 'النوع', 'النص', 'المرجع', 'الفاعل', 'الوقت'].map(function (t) { return h('th', {}, t); }))),
          tb
        )
      ));
    }
    try { await load(); } catch (e) { wrap.appendChild(h('p', { class: 'err', text: e.message })); }
  };
})();
