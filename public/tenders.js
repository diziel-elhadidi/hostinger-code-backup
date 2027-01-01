// شاشة المناقصات (WP-55) — لوحة + كارت مناقصة بكل خطواتها: تسعير ببنود، مراجعة، تقديم، نتيجة، تحويل لعقد وطلبات.
// مستقلة بنفسها: بتستخدم /api/tenders/* والكيان tenders، وبتتعرض من الراوتر في app.js على #/tenders.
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
    function push(el2, c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) { c.forEach(function (x) { push(el2, x); }); return; }
      if (c instanceof Node) el2.appendChild(c); else el2.appendChild(document.createTextNode(String(c)));
    }
    for (var i = 2; i < arguments.length; i++) push(el, arguments[i]);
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
  function toast(t, err) {
    if (typeof window.toast === 'function') return window.toast(t, err);
    var d = h('div', { text: t, style: 'position:fixed;bottom:20px;inset-inline-start:20px;background:' + (err ? '#8a1c1c' : '#0f3f4c') + ';color:#fff;padding:10px 14px;border-radius:8px;z-index:9999' });
    document.body.appendChild(d); setTimeout(function () { d.remove(); }, err ? 6000 : 2800);
  }
  var today = function () { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var nf = function (n) { return n == null || n === '' ? '—' : Number(n).toLocaleString('en-US'); };
  var esc = function (s) { return String(s == null ? '' : s); };

  var CSS = '.tn-wrap,.tn-md{--tn-b:#d9dee5;--tn-m:#5b6675;color:#16232b}'
    + '.tn-wrap{background:#fff;border-radius:12px;padding:10px 12px;color-scheme:light}'
    + '.tn-md{color-scheme:light}'
    + '.tn-wrap .tn-kpis,.tn-md .tn-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:10px 0}'
    + '.tn-wrap .tn-kpi,.tn-md .tn-kpi{border:1px solid var(--tn-b);border-radius:10px;padding:10px 12px;background:#f8fafc;color:#16232b}'
    + '.tn-md .tn-kpi b{color:#0f2b36}'
    + '.tn-md select,.tn-md input[type=date],.tn-md input[type=file]{background:#fff !important;color:#16232b !important;-webkit-text-fill-color:#16232b}'
    + '.tn-wrap select,.tn-md select{appearance:none;-webkit-appearance:none;background-image:none}'
    + '.tn-wrap option,.tn-md option{background:#fff;color:#16232b}'
    + '.tn-wrap .tn-bar select,.tn-md .tn-bar select,.tn-wrap .tn-grid select,.tn-md .tn-grid select{background:#fff !important;color:#16232b !important;-webkit-text-fill-color:#16232b}'
    + '.tn-wrap .tn-bar input,.tn-md .tn-bar input,.tn-wrap .tn-grid input,.tn-md .tn-grid input,.tn-wrap .tn-grid textarea,.tn-md .tn-grid textarea{background:#fff !important;color:#16232b !important;-webkit-text-fill-color:#16232b}'
    + '.tn-wrap .tn-kpi b{display:block;font-size:22px;line-height:1.3}'
    + '.tn-wrap .tn-kpi span{color:var(--tn-m);font-size:12px}'
    + '.tn-wrap table.tn{width:100%;border-collapse:collapse;margin-top:6px}'
    + '.tn-wrap table.tn th,.tn-wrap table.tn td{padding:8px 10px;border-bottom:1px solid var(--tn-b);text-align:start;font-size:13.5px;vertical-align:top}'
    + '.tn-wrap table.tn th{background:#eef2f6;color:#16232b;font-weight:700}'
    + '.tn-wrap table.tn tbody tr,.tn-md table.tn tbody tr{background:#fff}'
    + '.tn-wrap table.tn td,.tn-md table.tn td{color:#16232b !important;background:#fff !important}'
    + '.tn-md table.tn{width:100%;border-collapse:collapse;margin-top:6px}'
    + '.tn-md table.tn th,.tn-md table.tn td{padding:8px 10px;border-bottom:1px solid #d9dee5;text-align:start;font-size:13.5px}'
    + '.tn-wrap table.tn th,.tn-md table.tn th{background:#eef2f6 !important;color:#16232b !important}'
    + '.tn-wrap h2,.tn-wrap h4,.tn-md h3,.tn-md h4{color:#0f2b36}'
    + '.tn-wrap table.tn tr.tn-row{cursor:pointer}.tn-wrap table.tn tr.tn-row:hover{background:rgba(198,149,45,.08)}'
    + '.tn-badge{display:inline-block;padding:1px 9px;border-radius:999px;font-size:12px;border:1px solid var(--tn-b);white-space:nowrap}'
    + '.tn-ov{position:fixed;inset:0;background:rgba(9,20,26,.55);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:18px;overflow:auto}'
    + '.tn-md{background:#fff;color:#16232b;border-radius:12px;width:min(1080px,100%);padding:16px 18px;box-shadow:0 18px 60px rgba(0,0,0,.35)}'
    + '.tn-md h3{margin:0 0 4px}.tn-md h4{margin:14px 0 6px}'
    + '.tn-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px 14px;margin:8px 0}'
    + '.tn-grid .f{display:flex;flex-direction:column;gap:3px}.tn-grid .f.full{grid-column:1/-1}'
    + '.tn-grid label{font-size:12px;color:var(--tn-m)}'
    + '.tn-wrap input,.tn-wrap select,.tn-wrap textarea,.tn-md input,.tn-md select,.tn-md textarea{background:#fff !important;color:#16232b !important;border:1px solid #c9d2db !important;border-radius:7px;padding:6px 8px;font:inherit;width:100%;box-sizing:border-box}'
    + '.tn-btn{background:#1f6b7e;color:#fff;border:0;border-radius:7px;padding:7px 12px;font:inherit;cursor:pointer}'
    + '.tn-btn.ghost{background:#fff;color:#16232b;border:1px solid var(--tn-b)}'
    + '.tn-btn.warn{background:#a4381f}.tn-btn.ok{background:#1a7f37}'
    + '.tn-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0}'
    + '.tn-note{color:var(--tn-m);font-size:12.5px}'
    + '.tn-events{max-height:200px;overflow:auto;font-size:12.5px}'
    + '.tn-alert{border:1px solid #c0392b;border-radius:10px;padding:8px 12px;margin:8px 0;background:#fff6f6;color:#7a1c12}'
    + '.tn-soft{border:1px solid #c8a24a;border-radius:10px;padding:8px 12px;margin:8px 0;background:#fffdf3;color:#16232b}';

  function styleOnce() {
    if (document.getElementById('tn-css')) return;
    var s = document.createElement('style'); s.id = 'tn-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  var STATUS_BG = { 'جديدة': '#eef0f3', 'قيد التسعير': '#fff4d6', 'قيد المراجعة': '#ffe3cc', 'جاهزة للتقديم': '#e3f0fb', 'تم التقديم': '#dce9f7', 'فايزة': '#dcf3e3', 'خاسرة': '#f9dede', 'ملغاة': '#eceaea', 'مسحوبة': '#eee7f7' };
  function badge(st) { return h('span', { class: 'tn-badge', style: 'background:' + (STATUS_BG[st] || '#eef0f3') }, esc(st || '—')); }

  var LISTS = {};
  function lists() {
    try { LISTS = (window.S && S.meta && S.meta.lists) || {}; } catch (e) { LISTS = {}; }
    return LISTS;
  }
  function opts(name, def) { var v = lists()[name]; return Array.isArray(v) && v.length ? v : (def || []); }

  function modalBox(title, body, actions, width) {
    styleOnce();
    var ov = h('div', { class: 'tn-ov', onclick: async function (e) { if (e.target !== ov) return; if (!await askConfirm('تقفل النافذة؟ اللي اتكتب فيها هيضيع.')) return; ov.remove(); } });
    var md = h('div', { class: 'tn-md', style: width ? 'width:min(' + width + 'px,100%)' : null },
      h('div', { class: 'tn-bar' }, h('h3', {}, title), h('span', { style: 'flex:1' }),
        h('button', { class: 'tn-btn ghost', onclick: function () { ov.remove(); } }, 'إغلاق')),
      body,
      actions && actions.length ? h('div', { class: 'tn-bar', style: 'margin-top:12px;border-top:1px solid var(--tn-b);padding-top:10px' }, actions) : null);
    ov.appendChild(md); document.body.appendChild(ov);
    return { ov: ov, close: function () { ov.remove(); } };
  }

  function field(label, input, full) { return h('div', { class: 'f' + (full ? ' full' : '') }, h('label', {}, label), input); }
  function input(t, v, ph) { return h('input', { type: t || 'text', value: v == null ? '' : v, placeholder: ph || '' }); }
  function selectOf(name, v, def) {
    var list = opts(name, def);
    return h('select', {}, h('option', { value: '' }, '—'), list.map(function (o) { return h('option', { value: o, selected: String(v || '') === String(o) ? 'selected' : null }, o); }));
  }

  async function pageTenders(main) {
    styleOnce();
    main.textContent = '';
    var wrap = h('div', { class: 'tn-wrap' });
    main.appendChild(wrap);
    var body = h('div', {});
    wrap.appendChild(h('div', { class: 'tn-bar' },
      h('h2', { style: 'margin:0' }, 'المناقصات والعقود الكبيرة'),
      h('span', { style: 'flex:1' }),
      h('button', { class: 'tn-btn', onclick: function () { newTender(); } }, '+ مناقصة جديدة'),
      h('button', { class: 'tn-btn ghost', onclick: function () { draw(); } }, 'تحديث')));
    wrap.appendChild(h('p', { class: 'tn-note' }, 'مناقصة بتتسجل برقمها ومواعيدها، تتسعّر ببنود وتراجع، تتقدّم، ونتيجتها بتتحول لعقد مفتوح وطلبات أو لخسارة بسبب مسجل.'));
    wrap.appendChild(body);

    async function draw() {
      body.textContent = '';
      body.appendChild(h('p', { class: 'tn-note' }, 'بيتحمّل…'));
      var b, rows;
      try { b = await api('tenders/board'); rows = await api('tenders'); } catch (e) { body.textContent = ''; body.appendChild(h('div', { class: 'tn-alert' }, 'مش قادر أجيب المناقصات: ' + e.message)); return; }
      if (!Array.isArray(rows)) rows = (rows && rows.rows) || [];
      body.textContent = '';
      var c = b.counts || {}, m = b.money || {};
      body.appendChild(h('div', { class: 'tn-kpis' },
        kpi(c.total, 'إجمالي المناقصات'), kpi(c.open, 'مفتوحة'), kpi(c.won, 'فايزة'),
        kpi(b.win_rate == null ? '—' : b.win_rate + '%', 'نسبة الفوز'),
        kpi(nf(m.pipeline) + ' ج.م', 'قيمة تقديرية مفتوحة'), kpi(nf(m.won_value) + ' ج.م', 'قيمة فايزة')));
      if (b.late && b.late.length) body.appendChild(h('div', { class: 'tn-alert' },
        h('b', {}, 'مواعيد عدّت من غير تقديم: '),
        b.late.map(function (t) { return h('div', {}, '• ' + t.code + ' — ' + esc(t.title) + ' — ' + esc(t.deadline) + ' (متأخر ' + Math.abs(t.days_left) + ' يوم)'); })));
      if (b.upcoming && b.upcoming.length) body.appendChild(h('div', { class: 'tn-soft' },
        h('b', {}, 'مواعيد تقديم قريبة (٣٠ يوم): '),
        b.upcoming.map(function (t) { return h('div', {}, '• ' + t.code + ' — ' + esc(t.title) + ' — ' + esc(t.deadline) + (t.days_left === 0 ? ' (النهاردة)' : ' (فاضل ' + t.days_left + ' يوم)')); })));
      body.appendChild(h('h4', {}, 'كل المناقصات (' + rows.length + ')'));
      if (!rows.length) { body.appendChild(h('p', { class: 'tn-note' }, 'مفيش مناقصات مسجلة لسه — اضغط «+ مناقصة جديدة».')); return; }
      var head = ['الكود', 'رقم الجهة', 'الموضوع', 'الجهة', 'آخر ميعاد', 'الحالة', 'عرضنا', 'الترسية', 'قناة'];
      body.appendChild(h('div', { style: 'overflow:auto' }, h('table', { class: 'tn' },
        h('thead', {}, h('tr', {}, head.map(function (x) { return h('th', {}, x); }))),
        h('tbody', {}, rows.map(function (t) {
          var d = t.deadline ? Math.round((Date.parse(String(t.deadline).slice(0, 10)) - Date.parse(today())) / 86400000) : null;
          return h('tr', { class: 'tn-row', onclick: function () { card(t.code, draw); } },
            h('td', {}, h('b', {}, t.code)), h('td', {}, esc(t.ref_no)), h('td', {}, esc(t.title)), h('td', {}, esc(t.issuer)),
            h('td', {}, esc(t.deadline), d != null && d < 0 && !['فايزة', 'خاسرة', 'ملغاة', 'مسحوبة'].includes(t.status) ? h('span', { class: 'tn-badge', style: 'background:#f9dede;margin-inline-start:6px' }, 'متأخر') : (d != null && d >= 0 && d <= 7 ? h('span', { class: 'tn-badge', style: 'background:#fff4d6;margin-inline-start:6px' }, 'فاضل ' + d) : null)),
            h('td', {}, badge(t.status)), h('td', {}, nf(t.price_total)), h('td', {}, nf(t.award_value)), h('td', {}, esc(t.channel)));
        })))));
    }
    function kpi(v, l) { return h('div', { class: 'tn-kpi' }, h('b', {}, v == null ? '—' : v), h('span', {}, l)); }

    async function newTender() {
      var parties = [];
      try { parties = await api('parties'); } catch (e) { parties = []; }
      if (!Array.isArray(parties)) parties = (parties && parties.rows) || [];
      var clients = parties.filter(function (p) { return ['عميل مباشر', 'عميل باطن'].includes(p.type); });
      var iTitle = input('text', '', 'مثال: نقل أسمنت — ٣ مسارات'), iRef = input('text'), iIssuer = input('text', '', 'اسم الجهة'),
        iParty = h('select', {}, h('option', { value: '' }, '— اختياري (مطلوب للتحويل لعقد) —'), clients.map(function (p) { return h('option', { value: p.code }, p.code + ' — ' + p.name); })),
        iChan = selectOf('tender_channels', ''), iOwner = input('text'), iAnn = input('date'), iDead = input('date', ''), iTime = input('text', '', 'HH:MM'),
        iOpen = input('date'), iBond = input('number'), iBondSt = selectOf('tender_bond_status', 'غير مطلوب'), iEst = input('number'), iCur = selectOf('currencies', 'ج.م', ['ج.م']),
        iScope = h('textarea', { rows: 2 }), iNotes = h('textarea', { rows: 2 });
      var m = modalBox('مناقصة جديدة', h('div', {},
        h('div', { class: 'tn-grid' },
          field('موضوع المناقصة *', iTitle), field('رقم المناقصة عند الجهة', iRef), field('الجهة الطالبة *', iIssuer), field('الجهة كعميل مسجل', iParty),
          field('قناة الوصول', iChan), field('مسؤول المتابعة', iOwner), field('تاريخ الإعلان', iAnn), field('آخر ميعاد تقديم *', iDead),
          field('ساعة آخر ميعاد', iTime), field('موعد فتح المظاريف', iOpen), field('التأمين الابتدائي', iBond), field('حالة التأمين', iBondSt),
          field('القيمة التقديرية', iEst), field('العملة', iCur), field('نطاق العمل / المسارات', iScope, true), field('ملاحظات', iNotes, true))),
        [h('button', { class: 'tn-btn', onclick: async function () {
          if (!iTitle.value.trim() || !iIssuer.value.trim() || !iDead.value) return toast('الموضوع والجهة وآخر ميعاد إجباريين', true);
          try {
            var r = await api('tenders', { method: 'POST', body: {
              title: iTitle.value.trim(), ref_no: iRef.value.trim() || null, issuer: iIssuer.value.trim(), issuer_party: iParty.value || null,
              channel: iChan.value || null, owner: iOwner.value.trim() || null, announced_at: iAnn.value || null, deadline: iDead.value,
              deadline_time: iTime.value.trim() || null, opening_at: iOpen.value || null, bond_value: iBond.value || null, bond_status: iBondSt.value || 'غير مطلوب',
              estimated_value: iEst.value || null, currency: iCur.value || null, scope_desc: iScope.value.trim() || null, notes: iNotes.value.trim() || null, status: 'جديدة'
            } });
            m.close(); toast('اتسجلت المناقصة ' + (r.code || '')); draw(); if (r.code) card(r.code, draw);
          } catch (e) { toast(e.message, true); }
        } }, 'حفظ المناقصة')]);
    }

    await draw();
  }

  async function card(code, after) {
    var t;
    try { t = await api('tenders/' + encodeURIComponent(code) + '/card'); } catch (e) { return toast(e.message, true); }
    var m = modalBox('مناقصة ' + t.code + ' — ' + esc(t.title), h('div', {}), null, 1120);
    var refresh = function () { m.close(); card(code, after); if (after) after(); };
    var box = m.ov.querySelector('.tn-md');
    var head = h('div', {},
      h('div', { class: 'tn-bar' }, badge(t.status), h('span', { class: 'tn-note' }, 'رقم الجهة: ' + esc(t.ref_no) + ' • الجهة: ' + esc(t.issuer) + (t.issuer_party ? ' (' + esc(t.issuer_party) + ')' : '') + ' • القناة: ' + esc(t.channel)),
        h('span', { style: 'flex:1' }), t.days_left != null ? h('span', { class: 'tn-note' }, t.days_left < 0 ? 'متأخر ' + Math.abs(t.days_left) + ' يوم' : 'فاضل ' + t.days_left + ' يوم على التقديم') : null),
      h('div', { class: 'tn-kpis' },
        h('div', { class: 'tn-kpi' }, h('b', {}, nf(t.price_total)), h('span', {}, 'عرضنا (بنود)')),
        h('div', { class: 'tn-kpi' }, h('b', {}, nf(t.cost_total)), h('span', {}, 'التكلفة المتوقعة')),
        h('div', { class: 'tn-kpi' }, h('b', {}, nf(t.margin_value)), h('span', {}, 'الهامش المتوقع')),
        h('div', { class: 'tn-kpi' }, h('b', {}, esc(t.deadline || '—')), h('span', {}, 'آخر ميعاد تقديم' + (t.deadline_time ? ' ' + t.deadline_time : ''))),
        h('div', { class: 'tn-kpi' }, h('b', {}, esc(t.review_state || '—')), h('span', {}, 'مراجعة التسعير')),
        h('div', { class: 'tn-kpi' }, h('b', {}, nf(t.award_value)), h('span', {}, 'قيمة الترسية'))),
      t.scope_desc ? h('p', { class: 'tn-note' }, 'نطاق العمل: ' + esc(t.scope_desc)) : null,
      h('div', { class: 'tn-grid' },
        field('التأمين الابتدائي', h('div', { class: 'tn-note' }, nf(t.bond_value) + ' — ' + esc(t.bond_status))),
        field('القيمة التقديرية', h('div', { class: 'tn-note' }, nf(t.estimated_value) + ' ' + esc(t.currency || ''))),
        field('تقديم', h('div', { class: 'tn-note' }, (t.submitted_by ? esc(t.submitted_by) + ' — ' + esc(t.submitted_at) : 'لسه ما اتقدمتش') + (t.submission_ref ? ' • إيصال ' + esc(t.submission_ref) : ''))),
        field('النتيجة', h('div', { class: 'tn-note' }, t.result_at ? esc(t.result_at) : 'لسه') )));

    // ----- البنود -----
    var itemsBox = h('div', {});
    function drawItems() {
      itemsBox.textContent = '';
      itemsBox.appendChild(h('div', { class: 'tn-bar' }, h('b', {}, 'بنود التسعير (' + (t.items || []).length + ')'),
        h('span', { style: 'flex:1' }), h('button', { class: 'tn-btn ghost', onclick: function () { itemForm(null); } }, '+ بند')));
      if (!(t.items || []).length) { itemsBox.appendChild(h('p', { class: 'tn-note' }, 'مفيش بنود — سعّر مسار أو أكتر الأول.')); return; }
      itemsBox.appendChild(h('div', { style: 'overflow:auto' }, h('table', { class: 'tn' },
        h('thead', {}, h('tr', {}, ['#', 'من', 'إلى', 'نوع العربية', 'البضاعة', 'طن', 'نقلات', 'سعرنا/نقلة', 'تكلفتنا/نقلة', 'إجمالي', 'فايز', ''].map(function (x) { return h('th', {}, x); }))),
        h('tbody', {}, t.items.map(function (x) {
          return h('tr', {},
            h('td', {}, esc(x.seq)), h('td', {}, esc(x.from_place)), h('td', {}, esc(x.to_place)), h('td', {}, esc(x.truck_type)), h('td', {}, esc(x.cargo)),
            h('td', {}, esc(x.tons)), h('td', {}, esc(x.trips)), h('td', {}, nf(x.unit_price)), h('td', {}, nf(x.cost_price)), h('td', {}, nf(x.total)),
            h('td', {}, +x.awarded === 1 ? h('span', { class: 'tn-badge', style: 'background:#dcf3e3' }, 'فايز ' + (x.awarded_price != null ? nf(x.awarded_price) : '')) : '—'),
            h('td', {}, h('button', { class: 'tn-btn ghost', onclick: function () { itemForm(x); } }, 'تعديل'),
              h('button', { class: 'tn-btn ghost', onclick: async function () { if (!await askConfirm('حذف البند؟')) return; try { await api('tenders/' + t.code + '/items', { method: 'POST', body: { delete: true, id: x.id } }); t = await api('tenders/' + t.code + '/card'); drawItems(); } catch (e) { toast(e.message, true); } } }, 'حذف')));
        })))));
    }
    function itemForm(x) {
      var iFrom = input('text', x ? x.from_place : ''), iTo = input('text', x ? x.to_place : ''), iTruck = input('text', x ? x.truck_type : ''),
        iCargo = input('text', x ? x.cargo : ''), iTons = input('number', x ? x.tons : ''), iTrips = input('number', x ? x.trips : 1),
        iP = input('number', x ? x.unit_price : ''), iC = input('number', x ? x.cost_price : ''), iN = input('text', x ? x.note : '');
      var fm = modalBox(x ? 'تعديل بند' : 'بند تسعير جديد', h('div', { class: 'tn-grid' },
        field('من', iFrom), field('إلى', iTo), field('نوع العربية', iTruck), field('البضاعة', iCargo), field('طن', iTons), field('عدد النقلات', iTrips),
        field('سعرنا للنقلة (للعميل)', iP), field('تكلفتنا المتوقعة للنقلة', iC), field('ملاحظة', iN, true)),
        [h('button', { class: 'tn-btn', onclick: async function () {
          try {
            await api('tenders/' + t.code + '/items', { method: 'POST', body: { id: x ? x.id : null, from_place: iFrom.value, to_place: iTo.value, truck_type: iTruck.value, cargo: iCargo.value, tons: iTons.value, trips: iTrips.value, unit_price: iP.value, cost_price: iC.value, note: iN.value } });
            fm.close(); t = await api('tenders/' + t.code + '/card'); drawItems(); toast('اتحفظ البند');
          } catch (e) { toast(e.message, true); }
        } }, 'حفظ')]);
    }
    drawItems();

    // ----- إجراءات -----
    var actions = h('div', { class: 'tn-bar' },
      h('button', { class: 'tn-btn ghost', onclick: function () { reviewForm(); } }, 'مراجعة التسعير'),
      h('button', { class: 'tn-btn ghost', onclick: function () { submitForm(); } }, 'تسجيل التقديم'),
      h('button', { class: 'tn-btn ghost', onclick: function () { resultForm(); } }, 'تسجيل النتيجة'),
      h('button', { class: 'tn-btn', onclick: async function () {
        if (!await askConfirm('تحويل المناقصة لعقد مفتوح + طلب لكل بند فايز/مسعّر؟')) return;
        try { var r = await api('tenders/' + t.code + '/convert', { method: 'POST', body: {} }); toast('اتحولت: عقد ' + r.contract + (r.offers ? ' + ' + r.offers.length + ' طلب' : '')); refresh(); } catch (e) { toast(e.message, true); }
      } }, 'تحويل لعقد وطلبات'));

    function reviewForm() {
      var note = h('textarea', { rows: 2 });
      modalBox('مراجعة تسعير ' + t.code, h('div', {}, h('p', { class: 'tn-note' }, 'عرضنا ' + nf(t.price_total) + ' — التكلفة ' + nf(t.cost_total) + ' — الهامش ' + nf(t.margin_value)), field('ملاحظة', note, true)),
        [h('button', { class: 'tn-btn ghost', onclick: async function () { try { await api('tenders/' + t.code + '/review', { method: 'POST', body: { action: 'request', note: note.value } }); toast('اتطلبت المراجعة'); refresh(); } catch (e) { toast(e.message, true); } } }, 'طلب مراجعة'),
          h('button', { class: 'tn-btn ok', onclick: async function () { if (!await askConfirm('اعتماد التسعير؟ الاعتماد بيسجّل القرار على المناقصة.')) return; try { await api('tenders/' + t.code + '/review', { method: 'POST', body: { action: 'approve', note: note.value } }); toast('اتعتمد التسعير'); refresh(); } catch (e) { toast(e.message, true); } } }, 'اعتماد التسعير'),
          h('button', { class: 'tn-btn warn', onclick: async function () { if (!await askConfirm('رفض التسعير؟ الرفض بيسجّل القرار على المناقصة.')) return; try { await api('tenders/' + t.code + '/review', { method: 'POST', body: { action: 'reject', note: note.value } }); toast('اترفض التسعير'); refresh(); } catch (e) { toast(e.message, true); } } }, 'رفض')]);
    }
    function submitForm() {
      var by = input('text', t.submitted_by || ''), at = input('date', t.submitted_at || today()), ref = input('text', t.submission_ref || ''),
        meth = selectOf('tender_submit_methods', t.submission_method);
      modalBox('تقديم ' + t.code, h('div', { class: 'tn-grid' }, field('قدّمها', by), field('تاريخ التقديم', at), field('رقم الإيصال', ref), field('طريقة التقديم', meth)),
        [h('button', { class: 'tn-btn', onclick: async function () {
          try { await api('tenders/' + t.code + '/submit', { method: 'POST', body: { by: by.value, at: at.value, ref: ref.value, method: meth.value } }); toast('اتسجل التقديم'); refresh(); } catch (e) { toast(e.message, true); }
        } }, 'تسجيل التقديم')]);
    }
    function resultForm() {
      var kind = h('select', {}, h('option', { value: 'win' }, 'فوز'), h('option', { value: 'lose' }, 'خسارة'), h('option', { value: 'cancel' }, 'إلغاء'), h('option', { value: 'withdraw' }, 'سحب'));
      var val = input('number', t.award_value || ''), at = input('date', t.result_at || today()), note = h('textarea', { rows: 2 }),
        lostTo = input('text', t.lost_to || ''), why = selectOf('tender_lose_reasons', t.lose_reason), pick = h('div', {});
      (t.items || []).forEach(function (x) {
        var cb = h('input', { type: 'checkbox', checked: +x.awarded === 1 ? 'checked' : null, style: 'width:auto' });
        var pv = input('number', x.awarded_price != null ? x.awarded_price : x.unit_price, 'سعر الترسية');
        pick.appendChild(h('div', { class: 'tn-bar' }, cb, h('span', { style: 'min-width:220px' }, esc(x.seq) + '. ' + esc(x.from_place) + ' ← ' + esc(x.to_place)), pv));
        cb._x = x; cb._p = pv;
      });
      var winBox = h('div', {}, h('h4', {}, 'الفوز'), h('div', { class: 'tn-grid' }, field('قيمة الترسية *', val), field('تاريخ النتيجة', at)), h('p', { class: 'tn-note' }, 'علّم البنود اللي فازت واكتب سعر الترسية لوختلف عن سعرنا:'), pick);
      var loseBox = h('div', {}, h('h4', {}, 'الخسارة'), h('div', { class: 'tn-grid' }, field('سبب الخسارة *', why), field('المنافس الفايز', lostTo), field('تاريخ النتيجة', at)));
      modalBox('نتيجة ' + t.code, h('div', {}, field('النتيجة', kind), winBox, loseBox, field('ملاحظة', note, true)),
        [h('button', { class: 'tn-btn', onclick: async function () {
          var body = { result: kind.value, at: at.value, note: note.value };
          if (kind.value === 'win') {
            body.award_value = val.value; body.items = [];
            pick.querySelectorAll('input[type=checkbox]').forEach(function (cb) { if (cb.checked) body.items.push({ id: cb._x.id, price: cb._p.value }); });
          } else { body.lose_reason = why.value; body.lost_to = lostTo.value; body.lose_note = note.value; }
          try { await api('tenders/' + t.code + '/result', { method: 'POST', body: body }); toast('اتسجلت النتيجة'); refresh(); } catch (e) { toast(e.message, true); }
        } }, 'حفظ النتيجة')]);
    }

    // ----- المستندات -----
    var docsBox = h('div', {});
    function drawDocs() {
      docsBox.textContent = '';
      var kind = selectOf('tender_doc_kinds', ''), file = h('input', { type: 'file', style: 'width:auto' });
      docsBox.appendChild(h('div', { class: 'tn-bar' }, h('b', {}, 'مستندات المناقصة (' + (t.docs || []).length + ')'), h('span', { style: 'flex:1' }), kind, file,
        h('button', { class: 'tn-btn ghost', onclick: async function () {
          var f = file.files && file.files[0]; if (!f) return toast('اختار ملف', true);
          var rd = new FileReader();
          rd.onload = async function () {
            try { await api('attachments', { method: 'POST', body: { entity: 'tenders', code: t.code, kind: kind.value || 'أخرى', name: f.name, data: String(rd.result || '') } }); toast('اترفع المستند'); t = await api('tenders/' + t.code + '/card'); drawDocs(); } catch (e) { toast(e.message, true); }
          };
          rd.readAsDataURL(f);
        } }, 'رفع')));
      if (!(t.docs || []).length) { docsBox.appendChild(h('p', { class: 'tn-note' }, 'مفيش مستندات — كراسة الشروط والتأمين والعروض.')); return; }
      docsBox.appendChild(h('table', { class: 'tn' }, h('thead', {}, h('tr', {}, ['النوع', 'الملف', 'رفعه', 'التاريخ', ''].map(function (x) { return h('th', {}, x); }))),
        h('tbody', {}, t.docs.map(function (d) {
          return h('tr', {}, h('td', {}, esc(d.kind)), h('td', {}, esc(d.name)), h('td', {}, esc(d.created_by)), h('td', {}, esc(String(d.created_at || '').slice(0, 16).replace('T', ' '))),
            h('td', {}, h('a', { class: 'tn-btn ghost', href: '/api/attachments/' + d.id + '/file', target: '_blank', rel: 'noopener', style: 'text-decoration:none' }, 'فتح')));
        }))));
    }
    drawDocs();

    var evBox = h('div', { class: 'tn-events' }, (t.events || []).map(function (e) { return h('div', {}, esc(String(e.at || '').slice(0, 16).replace('T', ' ')) + ' — ' + esc(e.note || e.kind) + (e.by_name ? ' (' + esc(e.by_name) + ')' : '')); }));
    var noteIn = input('text', '', 'ملاحظة على المناقصة…');
    var logBox = h('div', {}, h('div', { class: 'tn-bar' }, h('b', {}, 'سجل المناقصة'), h('span', { style: 'flex:1' }), noteIn,
      h('button', { class: 'tn-btn ghost', onclick: async function () { if (!noteIn.value.trim()) return; try { await api('tenders/' + t.code + '/note', { method: 'POST', body: { note: noteIn.value } }); t = await api('tenders/' + t.code + '/card'); refresh(); } catch (e) { toast(e.message, true); } } }, 'إضافة')), evBox);

    var relBox = h('div', {});
    if (t.contract) relBox.appendChild(h('div', { class: 'tn-soft' }, h('b', {}, 'العقد المفتوح: '), h('a', { href: '#/opencontracts/' + encodeURIComponent(t.contract) }, t.contract), ' • طلبات: ' + (t.offers || []).map(function (o) { return o.code; }).join('، ')));

    box.appendChild(h('div', {}, head, h('h4', {}, 'التسعير'), itemsBox, h('h4', {}, 'الخطوات'), actions, relBox, h('h4', {}, 'المستندات'), docsBox, h('h4', {}, 'السجل'), logBox));
    // EX-115: تقديمات الموردين على المناقصة (بوكس مستقل: tenderbids.js)
    var bidsHost = h('div', { style: 'margin-top:10px' });
    box.appendChild(bidsHost);
    try { if (typeof window.tenderBidsBox === 'function') window.tenderBidsBox(bidsHost, t.code); } catch (e) { }
  }

  window.pageTenders = pageTenders;
  window.tnOpen = card;
})();
