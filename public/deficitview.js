
/* بند «النهاردة» (١٨ ديسمبر ٢٠٢٦): يوم القاهرة في الواجهة بدل UTC */
if (typeof window !== 'undefined' && !window.dzToday) window.dzToday = function (when) { var d = when ? new Date(when) : new Date(); try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10); } };
/* ==========================================================================
   deficitview.js — شاشة «العجز والشكاوي والاقتراحات» (v1)
   أربع تابات في مكان واحد: عجز التحصيل، عجز البضاعة، الشكاوي، الاقتراحات.
   المسار: #/deficit في تطبيق الستاف، و#/deficit في تطبيق العميل/المورد (بيشوف بياناته هو بس).
   البيانات: /api/deficit/* (الموديول deficit.js على السيرفر).
   التركيب: سطر <script> في صفحة الـindex + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageDeficit) return;

  function dzDate(v) { try { return (v && typeof fmtDate === 'function') ? fmtDate(v) : (v || '\u2014'); } catch (e) { return v || '\u2014'; } }
  var OK = '#C6EFCE', WARN = '#FFE699', BAD = '#F8CBAD', INFO = '#BDD7EE', GREY = '#E7E9EE';
  var TABS = [
    { k: 'collection', label: 'عجز التحصيل' },
    { k: 'cargo', label: 'عجز البضاعة' },
    { k: 'complaints', label: 'الشكاوي' },
    { k: 'suggestions', label: 'الاقتراحات' }
  ];
  var STATUS_BG = {
    'تجاوز حد الائتمان': BAD, 'متأخر': WARN, 'مستحق': INFO,
    'بانتظار القرار': WARN, 'معتمد': OK, 'مرفوض': BAD, 'ملغى': GREY, 'بدون بلاغ': BAD, 'متخصم': OK,
    'مفتوح': BAD, 'تحت المعالجة': WARN, 'تم الحل': OK, 'مغلق بدون حل': GREY,
    'جديد': INFO, 'قيد المراجعة': WARN, 'منفذ': OK
  };

  function css() {
    if (document.getElementById('dfx-css')) return;
    var s = document.createElement('style'); s.id = 'dfx-css';
    s.textContent = [
      '.dfx-kpi{cursor:pointer;border:1px solid var(--line);background:var(--card);border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:2px;min-width:150px}',
      '.dfx-kpi.on{outline:2px solid var(--accent,#00C2CB);outline-offset:1px}',
      '.dfx-kpi .n{font-size:22px;font-weight:800;color:var(--ink,#1F2A44)}',
      '.dfx-kpi .l{font-size:12px;color:var(--mut,#667089)}',
      '.dfx-kpi.bad .n{color:#b3261e}',
      '.dfx-tbl{max-height:none}',
      '.dfx-tbl td.n,.dfx-tbl th.n{text-align:left;direction:ltr;font-variant-numeric:tabular-nums}',
      '.dfx-tbl tfoot td{background:#fff7e0;font-weight:700}',
      '.dfx-empty{background:var(--card,#fff);border:1px dashed var(--line);border-radius:12px;padding:26px;text-align:center;color:var(--mut,#667089);font-size:13px}',
      '.dfx-ovl{position:fixed;inset:0;background:rgba(15,22,40,.5);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:4vh 12px;overflow:auto}',
      '.dfx-box{background:var(--card,#fff);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.3);width:min(620px,96vw);padding:18px;display:flex;flex-direction:column;gap:10px}',
      '.dfx-box h3{margin:0;font-size:17px;color:var(--ink,#1F2A44)}',
      '.dfx-box label{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.dfx-box input,.dfx-box textarea,.dfx-box select{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-family:inherit;font-size:13.5px;background:var(--surf,#fff);color:inherit}',
      '.dfx-box textarea{min-height:110px;resize:vertical}',
      '.dfx-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.dfx-msg{color:#b3261e;font-size:12.5px;min-height:16px}',
      '.dfx-tag{font-size:11px;color:var(--mut,#667089);border:1px solid var(--line);border-radius:999px;padding:2px 9px}',
      '.dfx-tbl tbody tr{cursor:pointer}',
      '.dfx-tbl td.pay,.dfx-tbl th.pay{white-space:nowrap}'
    ].join('\n');
    document.head.appendChild(s);
  }

  var nf = function (v) { return v == null || v === '' ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
  var money = function (v) { return v == null || v === '' ? '—' : nf(v); };
  function badge(st) { if (!st) return '—'; return h('span', { class: 'badge', style: 'background:' + (STATUS_BG[st] || GREY) }, st); }
  function today() { return dzToday(); }

  /* ------------------------------ المودالات ------------------------------ */
  function overlay(build) {
    var box = h('div', { class: 'dfx-box' });
    var ov = h('div', { class: 'dfx-ovl', onclick: function (e) { if (e.target === ov) ov.remove(); } }, box);
    build(box, function () { ov.remove(); });
    document.body.appendChild(ov);
    return ov;
  }
  function openComplaint(done) {
    overlay(function (box, close) {
      var type = h('select', {}, h('option', { value: 'شكوى عميل' }, 'شكوى عميل'), h('option', { value: 'شكوى مورد' }, 'شكوى مورد'));
      var title = h('input', { type: 'text', placeholder: 'مثال: تأخير في التسليم / تعامل السائق', maxlength: '160' });
      var op = h('input', { type: 'text', placeholder: 'كود النقلة (اختياري)', dir: 'ltr' });
      var details = h('textarea', { placeholder: 'اكتب التفاصيل: إيه اللي حصل، امتى، ومين المعني' });
      var msg = h('div', { class: 'dfx-msg' });
      var save = h('button', { class: 'btn gold' }, 'تسجيل الشكوى');
      save.onclick = async function () {
        msg.textContent = '';
        save.disabled = true;
        try { var r = await api('deficit/complaints', { method: 'POST', body: { type: type.value, title: title.value, details: details.value, operation: op.value.trim() } }); toast('اتسجلت الشكوى ' + r.code); close(); done && done(); }
        catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
      };
      box.append(h('h3', {}, 'شكوى جديدة'), h('label', {}, 'النوع'), type, h('label', {}, 'العنوان'), title, h('label', {}, 'النقلة'), op, h('label', {}, 'التفاصيل'), details, msg,
        h('div', { class: 'dfx-row' }, save, h('button', { class: 'btn ghost', onclick: close }, 'إلغاء')));
    });
  }
  function openSuggestion(done) {
    overlay(function (box, close) {
      var kind = h('select', {}, ['تحسين', 'شكوى إجراء', 'فكرة جديدة', 'أخرى'].map(function (x) { return h('option', { value: x }, x); }));
      var title = h('input', { type: 'text', placeholder: 'عنوان الاقتراح', maxlength: '160' });
      var details = h('textarea', { placeholder: 'اكتب الاقتراح والسبب والفايدة المتوقعة' });
      var msg = h('div', { class: 'dfx-msg' });
      var save = h('button', { class: 'btn gold' }, 'إرسال الاقتراح');
      save.onclick = async function () {
        msg.textContent = ''; save.disabled = true;
        try { var r = await api('deficit/suggestions', { method: 'POST', body: { kind: kind.value, title: title.value, details: details.value } }); toast('اتسجل الاقتراح ' + r.code); close(); done && done(); }
        catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
      };
      box.append(h('h3', {}, 'اقتراح جديد'), h('label', {}, 'النوع'), kind, h('label', {}, 'العنوان'), title, h('label', {}, 'التفاصيل'), details, msg,
        h('div', { class: 'dfx-row' }, save, h('button', { class: 'btn ghost', onclick: close }, 'إلغاء')));
    });
  }
  function openSuggestionDetail(row, canDecide, done) {
    overlay(function (box, close) {
      var msg = h('div', { class: 'dfx-msg' });
      var resp = h('textarea', { placeholder: 'الرد على صاحب الاقتراح' });
      resp.value = row.response || '';
      var acts = h('div', { class: 'dfx-row' });
      if (canDecide) {
        [['قيد المراجعة', 'قيد المراجعة'], ['منفذ', 'تنفيذ'], ['مرفوض', 'رفض']].forEach(function (pair) {
          acts.append(h('button', { class: 'btn ' + (pair[0] === 'مرفوض' ? 'danger' : 'gold') + ' sm' }, pair[1]));
          acts.lastChild.onclick = async function () {
            msg.textContent = '';
            try { await api('deficit/suggestions/' + encodeURIComponent(row.code), { method: 'POST', body: { status: pair[0], response: resp.value } }); toast('اتحدث الاقتراح ' + row.code); close(); done && done(); }
            catch (e) { msg.textContent = e.message; }
          };
        });
      }
      box.append(h('h3', {}, row.code + ' — ' + row.title), h('div', { class: 'dfx-row' }, badge(row.status), h('span', { class: 'dfx-tag' }, row.date || ''), h('span', { class: 'dfx-tag' }, row.party_name || row.by || ''), h('span', { class: 'dfx-tag' }, row.kind || '')),
        h('div', { style: 'white-space:pre-wrap;line-height:1.8;font-size:13.5px' }, row.details || ''),
        canDecide ? [h('label', {}, 'الرد'), resp] : (row.response ? h('div', {}, h('b', {}, 'الرد: '), row.response) : null),
        msg, h('div', { class: 'dfx-row' }, acts, h('button', { class: 'btn ghost', onclick: close }, 'إغلاق')));
    });
  }
  function openComplaintDetail(row, canDecide, done) {
    overlay(function (box, close) {
      var msg = h('div', { class: 'dfx-msg' });
      var res = h('textarea', { placeholder: 'الحل أو القرار' }); res.value = row.resolution || '';
      var acts = h('div', { class: 'dfx-row' });
      if (canDecide) {
        [['تحت المعالجة', 'تحت المعالجة'], ['تم الحل', 'إغلاق كمحلولة'], ['مغلق بدون حل', 'إغلاق بدون حل']].forEach(function (pair) {
          acts.append(h('button', { class: 'btn ' + (pair[0] === 'مغلق بدون حل' ? 'danger' : 'gold') + ' sm' }, pair[1]));
          acts.lastChild.onclick = async function () {
            msg.textContent = '';
            try { await api('deficit/complaints/' + encodeURIComponent(row.code), { method: 'POST', body: { status: pair[0], resolution: res.value } }); toast('اتحدثت الشكوى ' + row.code); close(); done && done(); }
            catch (e) { msg.textContent = e.message; }
          };
        });
      }
      box.append(h('h3', {}, row.code + ' — ' + row.title), h('div', { class: 'dfx-row' }, badge(row.status), h('span', { class: 'dfx-tag' }, row.type), h('span', { class: 'dfx-tag' }, row.date || ''), h('span', { class: 'dfx-tag' }, row.party_name || ''), row.operation ? h('span', { class: 'dfx-tag' }, row.operation) : null),
        h('div', { style: 'white-space:pre-wrap;line-height:1.8;font-size:13.5px' }, row.details || ''),
        canDecide ? [h('label', {}, 'الحل / القرار'), res] : (row.resolution ? h('div', {}, h('b', {}, 'الحل: '), row.resolution) : null),
        msg, h('div', { class: 'dfx-row' }, acts, h('button', { class: 'btn ghost', onclick: close }, 'إغلاق')));
    });
  }

  /* ------------------------------ الجداول ------------------------------ */
  function table(cols, rows, opts) {
    opts = opts || {};
    var head = h('tr', {}, cols.map(function (c) { return h('th', { class: [c.n ? 'n' : '', c.cls || ''].filter(Boolean).join(' ') || null }, c.label); }));
    var body = h('tbody', {}, rows.map(function (r) {
      return h('tr', { onclick: function () { opts.onRow && opts.onRow(r); } }, cols.map(function (c) { return h('td', { class: [c.n ? 'n' : '', c.cls || ''].filter(Boolean).join(' ') || null }, c.cell(r)); }));
    }));
    var foot = opts.foot ? h('tfoot', {}, h('tr', {}, cols.map(function (c) { return h('td', { class: [c.n ? 'n' : '', c.cls || ''].filter(Boolean).join(' ') || null }, opts.foot(c.k)); }))) : null;
    return h('div', { class: 'panel', style: 'padding:0;overflow:auto' }, h('table', { class: 'tbl dfx-tbl' }, h('thead', {}, head), body, foot));
  }
  function empty(txt) { return h('div', { class: 'dfx-empty' }, txt); }

  var COL = {
    collection: [
      { k: 'code', label: 'العميل', cell: function (r) { return h('div', { class: 'dfx-row', style: 'gap:6px' }, h('span', {}, r.name), h('span', { class: 'dfx-tag', dir: 'ltr' }, r.code)); } },
      { k: 'owner', label: 'المسؤول', cell: function (r) { return r.owner || 'الحسابات'; } },
      { k: 'date', label: 'أقدم فاتورة', cell: function (r) { return r.date ? (dzDate(r.date) + (r.days ? ' (' + r.days + ' يوم)' : '')) : '—'; } },
      { k: 'b0', label: '0-30', n: 1, cell: function (r) { return money(r.b0); } },
      { k: 'b30', label: '31-60', n: 1, cell: function (r) { return money(r.b30); } },
      { k: 'b60', label: '61-90', n: 1, cell: function (r) { return money(r.b60); } },
      { k: 'b90', label: '+90', n: 1, cell: function (r) { return money(r.b90); } },
      { k: 'total', label: 'إجمالي العجز', n: 1, cell: function (r) { return h('b', {}, money(r.total)); } },
      { k: 'overdue', label: 'متأخر', n: 1, cell: function (r) { return money(r.overdue); } },
      { k: 'last_payment', label: 'آخر دفعة', cls: 'pay', cell: function (r) { return r.last_payment ? dzDate(r.last_payment) : '—'; } },
      { k: 'status', label: 'الحالة', cell: function (r) { return badge(r.status); } }
    ],
    cargo: [
      { k: 'source', label: 'المصدر', cell: function (r) { return h('span', { class: 'dfx-tag' }, r.source); } },
      { k: 'code', label: 'الكود', cell: function (r) { return h('b', { dir: 'ltr' }, r.code); } },
      { k: 'date', label: 'التاريخ', cell: function (r) { return dzDate(r.date); } },
      { k: 'operation', label: 'النقلة', cell: function (r) { return r.operation || '—'; } },
      { k: 'client_name', label: 'العميل', cell: function (r) { return r.client_name || r.client || '—'; } },
      { k: 'route', label: 'الخط', cell: function (r) { return r.route || '—'; } },
      { k: 'plate', label: 'الشاحنة', cell: function (r) { return r.plate || '—'; } },
      { k: 'qty', label: 'الفرق (طن)', n: 1, cell: function (r) { return money(r.qty); } },
      { k: 'amount', label: 'المبلغ', n: 1, cell: function (r) { return money(r.amount); } },
      { k: 'owner', label: 'المسؤول', cell: function (r) { return r.owner || '—'; } },
      { k: 'status', label: 'الحالة', cell: function (r) { return badge(r.status); } }
    ],
    complaints: [
      { k: 'code', label: 'الكود', cell: function (r) { return h('b', { dir: 'ltr' }, r.code); } },
      { k: 'date', label: 'التاريخ', cell: function (r) { return dzDate(r.date); } },
      { k: 'type', label: 'النوع', cell: function (r) { return h('span', { class: 'dfx-tag' }, r.type); } },
      { k: 'title', label: 'العنوان', cell: function (r) { return r.title || '—'; } },
      { k: 'party_name', label: 'الطرف', cell: function (r) { return r.party_name || r.party || '—'; } },
      { k: 'age', label: 'مفتوحة منذ (يوم)', n: 1, cell: function (r) { return r.age == null ? '—' : r.age; } },
      { k: 'owner', label: 'المسؤول', cell: function (r) { return r.owner || '—'; } },
      { k: 'status', label: 'الحالة', cell: function (r) { return badge(r.status); } }
    ],
    suggestions: [
      { k: 'code', label: 'الكود', cell: function (r) { return h('b', { dir: 'ltr' }, r.code); } },
      { k: 'date', label: 'التاريخ', cell: function (r) { return dzDate(r.date); } },
      { k: 'party_name', label: 'مقدّم الاقتراح', cell: function (r) { return r.party_name || r.by || '—'; } },
      { k: 'kind', label: 'النوع', cell: function (r) { return h('span', { class: 'dfx-tag' }, r.kind || '—'); } },
      { k: 'title', label: 'العنوان', cell: function (r) { return r.title || '—'; } },
      { k: 'owner', label: 'المسؤول', cell: function (r) { return r.owner || '—'; } },
      { k: 'status', label: 'الحالة', cell: function (r) { return badge(r.status); } }
    ]
  };

  /* ------------------------------ الشاشة ------------------------------ */
  function build(host, opts) {
    opts = opts || {};
    css();
    var portal = !!opts.portal;
    var st = { tab: opts.tab || 'collection', data: null, q: '', status: '', busy: false };
    var kpis = h('div', { class: 'cards' });
    var tabs = h('div', { class: 'chips acc-tabs' });
    var bar = h('div', { class: 'bar' });
    var body = h('div', {});
    var note = h('div', { class: 'muted', style: 'font-size:12px;margin:2px 0 10px' }, '');
    host.append(kpis, tabs, bar, note, body);

    function count() { return st.data && st.data.counts ? st.data.counts : {}; }

    function paintKpis() {
      var c = count(); var k = [
        ['collection', 'عجز التحصيل', c.collection ? money(c.collection.total) : '—', c.collection ? (c.collection.clients + ' عميل · متأخر ' + money(c.collection.overdue)) : 'مش متاح', c.collection && c.collection.over],
        ['cargo', 'عجز البضاعة', c.cargo ? nf(c.cargo.pending) : '—', c.cargo ? ('محتاج إجراء · ' + c.cargo.rows + ' سجل') : '', c.cargo && c.cargo.pending],
        ['complaints', 'شكاوي مفتوحة', c.complaints ? nf(c.complaints.open) : '—', c.complaints ? c.complaints.rows + ' إجمالي' : '', c.complaints && c.complaints.open],
        ['suggestions', 'اقتراحات جديدة', c.suggestions ? nf(c.suggestions.fresh) : '—', c.suggestions ? c.suggestions.rows + ' إجمالي' : '', c.suggestions && c.suggestions.fresh]
      ];
      kpis.replaceChildren.apply(kpis, k.map(function (x) {
        var card = h('div', { class: 'dfx-kpi' + (st.tab === x[0] ? ' on' : '') + (x[4] ? ' bad' : ''), onclick: function () { st.tab = x[0]; load(); } },
          h('div', { class: 'n' }, x[2]), h('div', { class: 'l' }, x[1]), h('div', { class: 'l' }, x[3]));
        return card;
      }));
    }

    function paintTabs() {
      var avail = (st.data && st.data.tabs) || {};
      tabs.replaceChildren.apply(tabs, TABS.filter(function (t) { return !portal || avail[t.k]; }).map(function (t) {
        return h('button', { class: 'chip' + (st.tab === t.k ? ' on' : ''), type: 'button', onclick: function () { st.tab = t.k; st.q = ''; st.status = ''; load(); } }, t.label);
      }));
    }

    function paintBar() {
      var isCom = st.tab === 'complaints', isSug = st.tab === 'suggestions';
      var q = h('input', { type: 'search', placeholder: 'بحث بالكود أو الاسم…', value: st.q, oninput: function (e) { st.q = e.target.value; paintBody(); } });
      var kids = [q];
      if (isCom || isSug) kids.push(h('button', { class: 'btn gold sm', type: 'button', onclick: function () { (isCom ? openComplaint : openSuggestion)(reload); } }, isCom ? 'شكوى جديدة' : 'اقتراح جديد'));
      kids.push(h('button', { class: 'btn ghost sm', type: 'button', onclick: reload }, 'تحديث'));
      bar.replaceChildren.apply(bar, kids);
    }

    function filtered() {
      var rows = (st.data && st.data.rows) || [];
      var q = st.q.trim().toLowerCase();
      if (!q) return rows;
      return rows.filter(function (r) {
        return [r.code, r.name, r.client_name, r.title, r.party_name, r.owner, r.operation, r.plate, r.route].filter(Boolean).some(function (v) { return String(v).toLowerCase().indexOf(q) >= 0; });
      });
    }

    function paintBody() {
      if (!st.data) { body.replaceChildren(h('div', { class: 'dfx-empty' }, 'جاري التحميل…')); return; }
      if (st.data.error) { body.replaceChildren(h('p', { class: 'err' }, st.data.error)); return; }
      var rows = filtered(); var cols = COL[st.tab] || COL.collection;
      var t = st.data.totals || {};
      var foot = null;
      if (st.tab === 'collection' && rows.length) {
        foot = function (k) {
          if (k === 'code') return 'الإجمالي (' + (t.clients || rows.length) + ' عميل)';
          if (k === 'b0' || k === 'b30' || k === 'b60' || k === 'b90' || k === 'total' || k === 'overdue') return money(t[k]);
          return '';
        };
      }
      note.textContent = noteFor();
      if (!rows.length) { body.replaceChildren(empty(emptyFor())); return; }
      body.replaceChildren(table(cols, rows, { foot: foot, onRow: onRow }));
    }

    function noteFor() {
      if (st.tab === 'collection') return 'المبالغ بالجنيه المصري، والتحصيل بيتخصم على أقدم فاتورة الأول (FIFO) زي كشف الحساب.';
      if (st.tab === 'cargo') return '«بدون بلاغ» = فرق وزن مسجل على النقلة ومحتاج بلاغ عجز أو تسوية. «بانتظار القرار» = بلاغ مستني قرار الحسابات.';
      if (st.tab === 'complaints') return 'الشكاوي سجلات «النزاعات والحوادث» من نوع شكوى، ومتابعتها بمسؤول وحالة وتاريخ.';
      return 'الاقتراحات سجل مستقل: أي حد يكتب، والإدارة ترد وتغلق.';
    }
    function emptyFor() {
      if (st.q) return 'مفيش نتايج مطابقة للبحث.';
      if (st.tab === 'collection') return 'مفيش عملاء عليهم مبالغ مستحقة. تمام.';
      if (st.tab === 'cargo') return 'مفيش عجز بضاعة مسجل. تمام.';
      if (st.tab === 'complaints') return 'مفيش شكاوي مسجلة.';
      return 'مفيش اقتراحات لسه.';
    }
    function onRow(r) {
      if (st.tab === 'collection') { location.hash = '#/statement/' + encodeURIComponent(r.code); return; }
      if (st.tab === 'cargo') { location.hash = r.source === 'بلاغ' ? '#/shortages/' + encodeURIComponent(r.code) : '#/operations/' + encodeURIComponent(r.operation); return; }
      if (st.tab === 'complaints') { openComplaintDetail(r, !!(st.data && st.data.can && st.data.can.decide), reload); return; }
      openSuggestionDetail(r, !!(st.data && st.data.can && st.data.can.decide), reload);
    }

    async function load() {
      if (st.busy) return; st.busy = true;
      paintKpis(); paintTabs(); paintBar();
      body.replaceChildren(h('div', { class: 'dfx-empty' }, 'جاري التحميل…'));
      try {
        var head = await api('deficit');
        st.data0 = head;
        var d = await api('deficit/' + st.tab);
        st.data = d; st.data.can = head.can; st.data.tabs = head.tabs; st.data.counts = head.counts;
        if (portal && !head.tabs[st.tab]) { st.tab = (TABS.find(function (t) { return head.tabs[t.k]; }) || TABS[1]).k; return load(); }
      } catch (e) { st.data = { error: e.message }; }
      finally { st.busy = false; }
      paintKpis(); paintTabs(); paintBar(); paintBody();
    }
    async function reload() { st.data = null; await load(); }

    load();
    return { reload: reload };
  }

  /* ------------------------------ نقاط الدخول ------------------------------ */
  async function pageDeficit(main) {
    var host = h('div', { class: 'dfx-wrap', style: 'display:flex;flex-direction:column;gap:12px;max-width:1280px' },
      h('div', { class: 'head' }, h('h2', {}, 'العجز والشكاوي والاقتراحات'), h('span', { class: 'sp' }),
        h('span', { class: 'muted', style: 'font-size:12px' }, 'عجز التحصيل + عجز البضاعة + الشكاوي + الاقتراحات')));
    main.replaceChildren(host);
    build(host, { portal: false });
  }

  async function pageDeficitPortal() {
    var host = h('div', { style: 'display:flex;flex-direction:column;gap:12px' },
      h('h1', { class: 'dz-h1' }, 'العجز والشكاوي'),
      h('div', { class: 'muted', style: 'font-size:12.5px' }, 'كل اللي يخص حسابك بس: المستحق عليك، عجز بضاعة رحلاتك، شكاويك واقتراحاتك.'));
    portalShell('deficit', host);
    build(host, { portal: true });
  }

  /* ------------------------------ لينك القائمة الجانبية (ستاف) ------------------------------ */
  function navIcon() {
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '19'); svg.setAttribute('height', '19'); svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = '<path d="M12 3l9 16H3z"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path>';
    return svg;
  }
  function ensureNav() {
    try { if (typeof S !== 'undefined' && S && S.meta && S.meta.user && S.meta.user.role === 'reviewer') return; } catch (e0) { }   // reviewer: قراءة فقط
    var side = document.querySelector('.side'); if (!side) return;
    var on = (location.hash || '').indexOf('#/deficit') === 0;
    var cur = side.querySelector('a[href="#/deficit"]');
    if (cur) { cur.classList.toggle('on', on); return; }
    var a = h('a', { href: '#/deficit', title: 'العجز والشكاوي والاقتراحات', class: on ? 'on' : '' }, navIcon(), h('span', { class: 'lb' }, 'العجز والشكاوي'));
    var sh = side.querySelector('a[href="#/shortages"]') || side.querySelector('a[href="#/incidents"]');
    if (sh && sh.parentNode) { sh.parentNode.insertBefore(a, sh.nextSibling); return; }
    var grp = h('div', { class: 'grp' }, a);
    var acc = side.querySelector('.grp.acc') || side.querySelector('.user');
    if (acc && acc.parentNode) acc.parentNode.insertBefore(grp, acc); else side.append(grp);
  }
  var raf = 0;
  function soon() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; try { ensureNav(); } catch (e) { } }); }
  try { new MutationObserver(soon).observe(document.body || document.documentElement, { childList: true, subtree: true }); } catch (e) { }
  window.addEventListener('hashchange', soon);
  document.addEventListener('DOMContentLoaded', soon);

  window.pageDeficit = pageDeficit;
  window.pageDeficitPortal = pageDeficitPortal;
})();
