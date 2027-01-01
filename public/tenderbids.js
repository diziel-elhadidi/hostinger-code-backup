// tenderbids.js (واجهة) — EX-115: تقديمات الموردين على المناقصة، جوّه كارت المناقصة نفسه.
//   بتتنادى من الراوتر في app.js بعد صفحة الكيان: window.tenderBidsBox(main, code)
//   المصدر: GET /api/tenders/<code>/bids · POST /api/tenders/<code>/bids/<id>/award | reject · POST /api/tenders/<code>/invite
//   ملاحظة: الشاشة دي للستاف — سعر العميل والتكلفة والهامش والعمولة كلها مسموحة هنا (ممنوعة على المورد بس).
(function () {
  'use strict';
  function tr(s) { try { return (typeof window.tr === 'function') ? window.tr(s) : s; } catch (e) { return s; } }
  function h(tag, attrs) {
    var el = document.createElement(tag); attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k]; if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i]; if (c == null || c === false) continue;
      if (Array.isArray(c)) { c.forEach(function (x) { if (x != null && x !== false) el.appendChild(x instanceof Node ? x : document.createTextNode(String(x))); }); }
      else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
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
  function nf(n) { return n == null || n === '' ? '—' : Number(n).toLocaleString('en-US'); }
  var BADGE = { 'مقدّم': '#e3f0fb', 'مقبول': '#dcf3e3', 'مرفوض': '#f9dede', 'مسحوب': '#eee7f7' };
  function badge(s) { return h('span', { style: 'display:inline-block;padding:1px 9px;border-radius:999px;font-size:12px;border:1px solid #d9dee5;background:' + (BADGE[s] || '#eef2f3') }, tr(s || '—')); }

  async function box(main, code) {
    var host = h('div', { class: 'panel', style: 'margin-top:12px' });
    main.appendChild(host);
    host.appendChild(h('p', { class: 'muted', text: tr('بيتحمّل تقديمات الموردين…') }));
    // قايمة الموردين للدعوة (مورد · مالك فرد · بروكر) — الاسم والكود مع بعض
    var BIDDERS = [];
    try {
      var ps = await api('parties');
      if (!Array.isArray(ps)) ps = (ps && ps.rows) || [];
      BIDDERS = ps.filter(function (x) { return ['مورد', 'مالك فرد', 'بروكر'].indexOf(String(x.type || '')) >= 0; })
        .map(function (x) { return { code: x.code, name: x.name || x.name_ar || x.code, type: x.type }; })
        .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'ar'); });
    } catch (e) { BIDDERS = []; }
    var d;
    try { d = await api('tenders/' + encodeURIComponent(code) + '/bids'); }
    catch (e) { host.textContent = ''; host.appendChild(h('p', { class: 'err', text: tr('مش قادر أجيب تقديمات الموردين') + ': ' + e.message })); return; }

    function draw() {
      host.textContent = '';
      var t = d.tender || {}, bids = d.bids || [], st = d.settings || {}, cm = d.commission || {};
      host.appendChild(h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' },
        h('b', { text: tr('تقديمات الموردين') + ' (' + bids.length + ')' }),
        h('span', { style: 'flex:1' }),
        h('span', { class: 'muted', text: tr('التقديم') + ': ' + tr(st.bids_open ? 'مفتوح' : 'مقفول') + ' · ' + tr(st.invite_only ? 'بدعوة بس' : 'أي مورد معتمد') }),
        h('button', { class: 'btn ghost', onclick: function () { reload(); }, text: tr('تحديث') })));

      if (t.award_to) host.appendChild(h('p', { class: 'muted' },
        tr('الإرساء') + ': ' + t.award_to + ' · ' + nf(t.award_value) + ' · ' + tr('أرسى') + ' ' + (t.awarded_by || '—') + ' · ' + String(t.awarded_at || '').slice(0, 16).replace('T', ' ')));

      // العمولة: نسبة فاضية = صفر + تحذير، والإرساء بيمشي عادي (قرار main ١ يناير ٢٠٢٧)
      host.appendChild(h('p', { class: cm.warning ? 'err' : 'muted', style: 'font-size:12.5px' },
        tr('العمولة') + ': ' + (cm.pct ? cm.pct + '%' : '0') + (cm.warning ? ' — ' + tr(cm.warning) : '')));

      if (!bids.length) {
        host.appendChild(h('p', { class: 'muted', text: tr('مفيش تقديمات موردين على المناقصة دي لسه.') }));
      } else {
        var table = h('table', { style: 'width:100%;border-collapse:collapse' },
          h('thead', {}, h('tr', {}, ['المورد', 'البند', 'السعر', 'العربيات', 'متاح من', 'الحالة', 'جولة', 'القرار', ''].map(function (x) {
            return h('th', { style: 'text-align:start;padding:6px 8px;background:#eef2f6;color:#16232b;font-size:13px', text: tr(x) });
          }))),
          h('tbody', {}, bids.map(function (b) {
            var lane = b.lane ? ('#' + (b.lane.seq || '') + ' ' + (b.lane.from || '') + ' ← ' + (b.lane.to || '')) : tr('المناقصة كلها');
            var acts = [];
            if (b.status === 'مقدّم') {
              acts.push(h('button', { class: 'btn', style: 'padding:3px 10px;font-size:12px', text: tr('إرساء'), onclick: function () { award(b); } }));
              acts.push(h('button', { class: 'btn ghost', style: 'padding:3px 10px;font-size:12px', text: tr('رفض'), onclick: function () { rejectBid(b); } }));
            }
            return h('tr', {},
              h('td', { style: 'padding:6px 8px;font-size:13px' }, h('b', { text: b.party_name || b.party }), h('div', { class: 'muted', style: 'font-size:12px', text: (b.party_type || '') + ' · ' + (b.party || '') })),
              h('td', { style: 'padding:6px 8px;font-size:13px', text: lane }),
              h('td', { style: 'padding:6px 8px;font-size:13px' }, h('b', { text: nf(b.price) }), h('span', { class: 'muted', style: 'font-size:12px', text: ' ' + (b.cur || '') + (b.price_unit ? ' / ' + b.price_unit : '') })),
              h('td', { style: 'padding:6px 8px;font-size:13px', text: nf(b.trucks) }),
              h('td', { style: 'padding:6px 8px;font-size:13px', text: b.available_from || '—' }),
              h('td', { style: 'padding:6px 8px' }, badge(b.status)),
              h('td', { style: 'padding:6px 8px;font-size:13px', text: String(b.round || 1) }),
              h('td', { style: 'padding:6px 8px;font-size:12px', class: 'muted', text: b.decided_at ? ((b.decided_by || '') + ' · ' + String(b.decided_at).slice(0, 16).replace('T', ' ')) : '—' }),
              h('td', { style: 'padding:6px 8px;white-space:nowrap' }, acts));
          })));
        host.appendChild(h('div', { style: 'overflow:auto' }, table));
      }

      // بعد الإرساء: تحويل المناقصة لعقد مفتوح وطلبات (نفس مسار tenders.convert الموجود)
      if (t.status === 'فايزة' && !t.contract) {
        host.appendChild(h('div', { style: 'margin-top:8px' },
          h('button', { class: 'btn', text: tr('تحويل لعقد وطلبات'), onclick: async function (ev) {
            if (!confirm(tr('تحويل المناقصة لعقد مفتوح + طلب لكل بند فايز؟'))) return;
            ev.target.disabled = true;
            try {
              var r = await api('tenders/' + encodeURIComponent(code) + '/convert', { method: 'POST', body: {} });
              alert(tr('اتحولت') + ': ' + tr('عقد') + ' ' + r.contract + (r.offers ? ' · ' + r.offers.length + ' ' + tr('طلب') : ''));
              reload();
            } catch (e) { alert(e.message); ev.target.disabled = false; }
          } })));
      }
      if (t.contract) host.appendChild(h('p', { class: 'muted', text: tr('العقد المفتوح') + ': ' + t.contract }));

      if (st.show_competitor_prices) host.appendChild(h('p', { class: 'muted', style: 'font-size:12px', text: tr('تنبيه: إعداد «المورد يشوف أسعار المنافسين» مفتوح.') }));

      // دعوة مورد (بتنفع لما «بدعوة بس» يكون مفتوح) — اختيار بالاسم والكود مش كتابة كود
      var inv = h('select', { style: 'max-width:260px' }, h('option', { value: '' }, tr('اختر المورد')),
        (BIDDERS || []).map(function (p) { return h('option', { value: p.code }, (p.name || p.code) + ' — ' + p.code + ' (' + tr(p.type || '') + ')'); }));
      host.appendChild(h('div', { style: 'display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap' },
        h('span', { class: 'muted', style: 'font-size:12.5px', text: tr('دعوة مورد للمناقصة') + (st.invite_only ? ' (' + tr('مطلوبة دلوقتي') + ')' : '') }),
        inv,
        h('button', { class: 'btn ghost', text: tr('دعوة'), onclick: async function () {
          var party = String(inv.value || '').trim(); if (!party) return;
          try { await api('tenders/' + encodeURIComponent(code) + '/invite', { method: 'POST', body: { party: party } }); inv.value = ''; reload(); }
          catch (e) { alert(e.message); }
        } })));
    }

    async function award(b) {
      var note = prompt(tr('ملاحظة الإرساء (اختياري)') + ' — ' + (b.party_name || b.party) + ' · ' + nf(b.price));
      if (note === null) return;
      try {
        var r = await api('tenders/' + encodeURIComponent(code) + '/bids/' + b.id + '/award', { method: 'POST', body: { note: note } });
        if (r && r.commission && r.commission.warning) alert(tr(r.commission.warning));
        reload();
      } catch (e) { alert(e.message); }
    }
    async function rejectBid(b) {
      var note = prompt(tr('سبب الرفض') + ' — ' + (b.party_name || b.party));
      if (note === null) return;
      try { await api('tenders/' + encodeURIComponent(code) + '/bids/' + b.id + '/reject', { method: 'POST', body: { note: note } }); reload(); }
      catch (e) { alert(e.message); }
    }
    async function reload() {
      try { d = await api('tenders/' + encodeURIComponent(code) + '/bids'); draw(); }
      catch (e) { alert(e.message); }
    }

    draw();
  }

  window.tenderBidsBox = box;
})();
