// حاسبة التراخيص — شاشة الإدارة (DEC-155). الوحدة مقفولة افتراضيًا وتظهر للأدمن فقط.
(function () {
  'use strict';
/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

  function h(tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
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
    var d = h('div', { class: 'dz-toast', text: t, style: 'position:fixed;bottom:20px;inset-inline-start:20px;background:#0f3f4c;color:#fff;padding:10px 14px;border-radius:8px;z-index:9999' });
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2800);
  }

  var CSS = '.lic-wrap{padding:4px 0}' +
    '.lic-wrap .lic-card{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:12px;margin-bottom:10px}' +
    '.lic-wrap h2{margin:0;font-size:20px}' +
    '.lic-wrap input,.lic-wrap select{background:#0b2027;color:#eaf3f5;border:1px solid #2b5561;border-radius:6px;padding:6px 8px;font:inherit;min-width:90px}' +
    '.lic-wrap button{background:#1f6b7e;color:#fff;border:0;border-radius:6px;padding:7px 12px;font:inherit;cursor:pointer}' +
    '.lic-wrap button:hover{filter:brightness(1.1)}' +
    '.lic-wrap .lic-chip{color:#fff;padding:2px 9px;border-radius:6px;font-size:13px}' +
    '.lic-wrap .lic-on{background:#1f6b7e}.lic-wrap .lic-off{background:#b23b3b}' +
    '.lic-wrap .lic-warn{background:rgba(201,139,43,.16);border:1px solid rgba(201,139,43,.5);border-inline-start:4px solid #c98b2b;color:#ffd88a;border-radius:8px;padding:10px 12px;margin-bottom:10px}' +
    '.lic-wrap table{width:100%;border-collapse:collapse}' +
    '.lic-wrap th,.lic-wrap td{padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.09);text-align:start;color:#eaf3f5;font-size:14px}' +
    '.lic-wrap th{background:rgba(255,255,255,.05);font-weight:600}' +
    '.lic-wrap tfoot td{border-top:2px solid rgba(255,255,255,.2);font-weight:700}' +
    '.lic-wrap .lic-mut{opacity:.75}';
  function ensureCss(){ if(document.getElementById('lic-css')) return; var st=document.createElement('style'); st.id='lic-css'; st.textContent=CSS; document.head.appendChild(st); }
  var money = function (n) { return (Math.round((Number(n) || 0) * 100) / 100).toLocaleString(dzLoc()); };

  window.pageLicCalc = async function (main) {
    main.textContent = '';
    ensureCss();
    var wrap = h('div', { class: 'lic-wrap' });
    main.appendChild(wrap);
    var st = null;

    async function load() {
      st = await api('liccalc');
      draw();
    }
    function draw() {
      wrap.textContent = '';
      var s = st.settings;
      wrap.appendChild(h('div', { class: 'lic-card' },
        h('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' },
          h('h2', { style: 'margin:0' }, 'حاسبة التراخيص'),
          h('span', { class: 'lic-chip ' + (st.enabled ? 'lic-on' : 'lic-off') }, st.enabled ? 'مفتوحة' : 'مقفولة'),
          h('button', { class: 'dz-btn ' + (st.enabled ? 'ghost' : ''), onclick: async function () {
            try { st = await api('liccalc/toggle', { method: 'POST', body: { enabled: st.enabled ? 0 : 1 } }); toast(st.enabled ? 'الوحدة اتفتحت' : 'الوحدة اتقفلت'); draw(); } catch (e) { toast(e.message); }
          } }, st.enabled ? 'اقفل الوحدة' : 'افتح الوحدة')
        ),
        h('p', { class: 'lic-mut', style: 'margin:8px 0 0' }, 'التسعير يتحسب برمجيًا: رسوم حكومية + هامش خدمة + مصاريف إنهاء. الوحدة مقفولة افتراضيًا لحد بدء التشغيل، وبتظهر للإدارة بس.')
      ));

      if (!s.confirmed) wrap.appendChild(h('div', { class: 'lic-warn' },
        h('b', {}, 'هذه الأرقام مرجع مبدئي ومنشورة — وتحتاج تأكيدًا من الجهاز قبل التشغيل. '),
        h('span', { class: 'dz-mut' }, 'كلها قابلة للتعديل من الجدول تحت.'),
        h('div', { style: 'margin-top:8px' }, h('button', { class: 'dz-btn sm', onclick: async function () {
          var note = prompt('ملاحظة التأكيد (اسم الجهة/المرجع)') || '';
          try { st = await api('liccalc/confirm', { method: 'POST', body: { confirmed: 1, note: note } }); toast('اتأكدت الأرقام'); draw(); } catch (e) { toast(e.message); }
        } }, 'أكدت الأرقام (الجهاز)'))
      ));

      // الهامش ومصاريف الإنهاء
      var mt = h('select', {}, [['pct', 'نسبة %'], ['amount', 'مبلغ ثابت']].map(function (o) { return h('option', { value: o[0], selected: s.margin_type === o[0] ? true : null }, o[1]); }));
      var mv = h('input', { type: 'number', step: '0.01', value: s.margin_value, style: 'width:110px' });
      var ff = h('input', { type: 'number', step: '0.01', value: s.finish_fees, style: 'width:120px' });
      wrap.appendChild(h('div', { class: 'lic-card', style: 'display:flex;gap:12px;flex-wrap:wrap;align-items:end' },
        h('label', {}, 'هامش الخدمة', mt), h('label', {}, 'قيمته', mv), h('label', {}, 'مصاريف إنهاء', ff),
        h('button', { class: 'dz-btn', onclick: async function () {
          try { st = await api('liccalc/settings', { method: 'POST', body: { margin_type: mt.value, margin_value: mv.value, finish_fees: ff.value } }); toast('اتحفظت إعدادات التسعير'); draw(); } catch (e) { toast(e.message); }
        } }, 'حفظ التسعير')
      ));

      // الجدول
      var tb = h('tbody', {});
      st.services.forEach(function (r) {
        var inp = h('input', { type: 'number', step: '0.01', value: r.fee, style: 'width:110px' });
        tb.appendChild(h('tr', {},
          h('td', {}, r.name),
          h('td', { class: 'lic-mut' }, r.category || '—'),
          h('td', {}, inp),
          h('td', {}, h('button', { class: 'dz-btn sm ghost', onclick: async function () {
            try { st = await api('liccalc/service', { method: 'POST', body: { id: r.id, fee: inp.value } }); toast('تم الحفظ: ' + r.name); draw(); } catch (e) { toast(e.message); }
          } }, 'حفظ')),
          h('td', {}, money(r.price)),
          h('td', { class: 'lic-mut' }, r.note || '—')
        ));
      });
      wrap.appendChild(h('div', { class: 'lic-card', style: 'padding:0;overflow:auto' },
        h('table', {},
          h('thead', {}, h('tr', {}, ['الخدمة', 'الفئة', 'الرسم الحكومي', '', 'سعر الباقة', 'ملاحظة'].map(function (t) { return h('th', {}, t); }))),
          tb,
          h('tfoot', {}, h('tr', {},
            h('td', { colspan: 4, style: 'text-align:end;font-weight:700' }, 'إجمالي باقة مجمعة (كل الخدمات + مصاريف الإنهاء)'),
            h('td', { style: 'font-weight:700' }, money(st.totals.bundle)),
            h('td', { class: 'lic-mut' }, 'خدمات: ' + money(st.totals.services) + ' + إنهاء: ' + money(s.finish_fees))
          ))
        )
      ));
    }
    try { await load(); } catch (e) { wrap.appendChild(h('p', { class: 'err', text: e.message })); }
  };
})();
