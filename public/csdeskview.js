/* ==========================================================================
   csdeskview.js — شاشة «خدمة العملاء» (#/csdesk)
   UJ-CS-06 رضا العميل · UJ-CS-07 سجل التذاكر
   البيانات: /api/csdesk/* (الموديول csdesk.js). التركيب: <script> في index.html + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageCsdesk) return;
  var MONTH = null, TAB = 'tickets', STATUS = '';
  function css() {
    if (document.getElementById('csd-css')) return;
    var s = document.createElement('style'); s.id = 'csd-css';
    s.textContent = [
      '.csd-scroll{overflow-x:auto;max-width:100%}',
      '.csd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:10px 0}',
      '.csd-c{background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
      '.csd-c .l{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.csd-c .n{font-size:24px;font-weight:800}',
      '.csd-c.bad{border-inline-start:4px solid #b3261e}.csd-c.warn{border-inline-start:4px solid #E6A700}.csd-c.ok{border-inline-start:4px solid #1a7f4b}',
      '.csd-tbl{width:100%;border-collapse:collapse;font-size:13px}',
      '.csd-tbl th,.csd-tbl td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:right}',
      '.csd-tbl th{background:rgba(0,0,0,.03);font-size:12px;color:var(--mut,#667089)}',
      '.csd-tbl td.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums}',
      '.csd-tbl tbody tr{cursor:pointer}',
      '.csd-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}',
      '.csd-ovl{position:fixed;inset:0;background:rgba(15,22,40,.5);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:5vh 12px;overflow:auto}',
      '.csd-box{background:var(--card,#fff);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.3);width:min(600px,96vw);padding:18px;display:flex;flex-direction:column;gap:9px}',
      '.csd-box input,.csd-box select,.csd-box textarea{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-family:inherit;font-size:13.5px;background:var(--surf,#fff);color:inherit}',
      '.csd-box textarea{min-height:90px;resize:vertical}',
      '.csd-msg{color:#b3261e;font-size:12.5px;min-height:16px}',
      '.csd-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.csd-bar{height:10px;background:rgba(0,0,0,.08);border-radius:99px;overflow:hidden}',
      '.csd-bar i{display:block;height:100%;background:#00A3A3}'
    ].join('\n');
    document.head.appendChild(s);
  }
  // ---- تواريخ بالعُرف المصري: dd/mm/yyyy (قرار Main 2026-12-20: ممنوع MM/DD/YYYY) ----
  function fmtD(v) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(v || '')); return m ? (m[3] + '/' + m[2] + '/' + m[1]) : (v ? String(v) : '—'); }
  function fmtM(v) { var m = /^(\d{4})-(\d\d)$/.exec(String(v || '')); return m ? (m[2] + '/' + m[1]) : String(v || ''); }
  function parseD(t) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim()); if (!m) return null; var d = +m[1], mo = +m[2], y = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null; return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function parseM(t) { var m = /^(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim()); if (!m) return null; var mo = +m[1], y = +m[2]; if (mo < 1 || mo > 12) return null; return y + '-' + String(mo).padStart(2, '0'); }
  function box(ph, val) { return h('input', { type: 'text', dir: 'ltr', placeholder: ph, value: val, style: 'padding:6px 8px;border:1px solid var(--line);border-radius:8px;font-family:inherit;width:110px;text-align:center' }); }
  function dateInput(iso, onchange) {
    var i = box('dd/mm/yyyy', fmtD(iso));
    i.onchange = function () { var v = parseD(i.value); if (!v) { i.style.borderColor = '#b3261e'; return; } i.style.borderColor = ''; onchange(v); };
    return i;
  }
  function monthInput(ym, onchange) {
    var i = box('mm/yyyy', fmtM(ym));
    i.onchange = function () { var v = parseM(i.value); if (!v) { i.style.borderColor = '#b3261e'; return; } i.style.borderColor = ''; onchange(v); };
    return i;
  }
  var nf = function (v, d) { return v == null || v === '' ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d == null ? 1 : d }); };
  function table(head, rows) { return h('div', { class: 'csd-scroll' }, tableRaw(head, rows)); }
  function tableRaw(head, rows) { return h('table', { class: 'csd-tbl' }, h('thead', {}, h('tr', {}, head.map(function (x) { return h('th', {}, x); }))), h('tbody', {}, rows)); }
  function overlay(build) {
    var box = h('div', { class: 'csd-box' });
    var ov = h('div', { class: 'csd-ovl', onclick: function (e) { if (e.target === ov) ov.remove(); } }, box);
    build(box, function () { ov.remove(); });
    document.body.appendChild(ov);
    return ov;
  }

  window.pageCsdesk = async function (main) {
    css();
    if (!MONTH) MONTH = new Date().toISOString().slice(0, 7);
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'خدمة العملاء'), h('span', { class: 'sp' }),
      h('span', { class: 'muted' }, 'الشهر'), monthInput(MONTH, function (v) { MONTH = v; window.pageCsdesk(main); })));
    var tabs = h('div', { class: 'csd-tabs' });
    [['tickets', 'سجل التذاكر'], ['sat', 'رضا العميل']].forEach(function (t) {
      tabs.append(h('button', { class: 'chip' + (TAB === t[0] ? ' on' : ''), onclick: function () { TAB = t[0]; window.pageCsdesk(main); } }, t[1]));
    });
    main.append(tabs);
    var body = h('div', {}); main.append(body);
    try { if (TAB === 'tickets') await tickets(body, main); else await sat(body, main); }
    catch (e) { body.append(h('div', { class: 'csd-msg' }, e.message)); }
  };

  async function tickets(body, main) {
    var r = await api('csdesk/tickets' + (STATUS ? '?status=' + encodeURIComponent(STATUS) : ''));
    var s = r.summary;
    body.append(h('div', { class: 'csd-grid' },
      h('div', { class: 'csd-c' }, h('div', { class: 'l' }, 'مفتوحة'), h('div', { class: 'n' }, s.open)),
      h('div', { class: 'csd-c ' + (s.overdue ? 'bad' : 'ok') }, h('div', { class: 'l' }, 'فاتت مهلتها'), h('div', { class: 'n' }, s.overdue)),
      h('div', { class: 'csd-c' }, h('div', { class: 'l' }, 'مقفولة'), h('div', { class: 'n' }, s.closed)),
      h('div', { class: 'csd-c ' + (s.urgent ? 'warn' : '') }, h('div', { class: 'l' }, 'عالية/عاجلة مفتوحة'), h('div', { class: 'n' }, s.urgent))));
    var add = h('button', { class: 'btn gold sm' }, '+ تذكرة جديدة');
    add.onclick = function () { ticketModal(null, function () { window.pageCsdesk(main); }); };
    var filt = h('select', { onchange: function (e) { STATUS = e.target.value; window.pageCsdesk(main); }, style: 'padding:6px 8px;border:1px solid var(--line);border-radius:8px' },
      h('option', { value: '' }, 'كل الحالات'),
      ['جديد', 'تحت المعالجة', 'بانتظار العميل', 'تم الحل', 'مغلق بدون حل'].map(function (x) { return h('option', { value: x, selected: STATUS === x ? '' : null }, x); }));
    body.append(h('div', { class: 'panel' }, h('div', { class: 'csd-row', style: 'justify-content:space-between;margin-bottom:6px' }, h('h4', { style: 'margin:0' }, 'التذاكر'), h('div', { class: 'csd-row' }, filt, add)),
      table(['الكود', 'العميل', 'الموضوع', 'النوع', 'الأولوية', 'الحالة', 'فُتحت', 'المهلة', 'المسؤول'], r.rows.map(function (x) {
        return h('tr', { onclick: function () { ticketModal(x, function () { window.pageCsdesk(main); }); } },
          h('td', {}, x.code), h('td', {}, x.party_name || x.party || '—'), h('td', {}, x.subject), h('td', {}, x.category || '—'), h('td', {}, x.priority || '—'),
          h('td', {}, x.overdue ? h('span', { style: 'color:#b3261e;font-weight:700' }, x.status + ' ⚠') : x.status),
          h('td', { class: 'n' }, fmtD(x.opened_at)), h('td', { class: 'n' }, fmtD(x.due_at)), h('td', {}, x.assignee || '—'));
      })), r.rows.length ? null : h('div', { class: 'muted' }, 'لا توجد تذاكر بعد.')));
  }

  function ticketModal(row, done) {
    overlay(function (box, close) {
      var isNew = !row;
      var party = h('input', { type: 'text', placeholder: 'كود العميل (اختياري)', dir: 'ltr', value: row ? (row.party || '') : '' });
      var op = h('input', { type: 'text', placeholder: 'كود النقلة (اختياري)', dir: 'ltr', value: row ? (row.operation || '') : '' });
      var subject = h('input', { type: 'text', placeholder: 'موضوع التذكرة', maxlength: '200', value: row ? row.subject : '' });
      var cat = h('select', {}, ['تأخير تسليم', 'تلف بضاعة', 'خطأ فاتورة', 'تعامل السائق', 'سعر', 'أخرى'].map(function (x) { return h('option', { value: x, selected: row && row.category === x ? '' : null }, x); }));
      var pri = h('select', {}, ['منخفضة', 'متوسطة', 'عالية', 'عاجلة'].map(function (x) { return h('option', { value: x, selected: row && row.priority === x ? '' : null }, x); }));
      var st = row ? h('select', {}, ['جديد', 'تحت المعالجة', 'بانتظار العميل', 'تم الحل', 'مغلق بدون حل'].map(function (x) { return h('option', { value: x, selected: row.status === x ? '' : null }, x); })) : null;
      var asg = h('input', { type: 'text', placeholder: 'المسؤول', maxlength: '60', value: row ? (row.assignee || '') : '' });
      var res = row ? h('textarea', { placeholder: 'الحل المكتوب (لازم عند الإغلاق)' }) : null;
      if (res) res.value = row.resolution || '';
      var msg = h('div', { class: 'csd-msg' });
      var save = h('button', { class: 'btn gold' }, isNew ? 'فتح التذكرة' : 'حفظ');
      save.onclick = async function () {
        msg.textContent = ''; save.disabled = true;
        try {
          if (isNew) { var rr = await api('csdesk/tickets', { method: 'POST', body: { party: party.value.trim(), operation: op.value.trim(), subject: subject.value, category: cat.value, priority: pri.value, assignee: asg.value } }); toast('اتفتحت ' + rr.code); }
          else { await api('csdesk/tickets/' + encodeURIComponent(row.code), { method: 'POST', body: { status: st.value, assignee: asg.value, resolution: res.value } }); toast('اتحدثت ' + row.code); }
          close(); done && done();
        } catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
      };
      box.append(h('h3', {}, isNew ? 'تذكرة جديدة' : row.code + ' — ' + row.subject));
      if (!isNew) box.append(h('div', { class: 'csd-row' }, h('span', { class: 'muted' }, 'فُتحت ' + fmtD(row.opened_at)), h('span', { class: 'muted' }, 'المسؤول: ' + (row.assignee || '—'))));
      box.append(h('label', {}, 'العميل'), party, h('label', {}, 'النقلة'), op, h('label', {}, 'الموضوع'), subject,
        h('div', { class: 'csd-row' }, h('div', { style: 'flex:1' }, h('label', {}, 'النوع'), cat), h('div', { style: 'flex:1' }, h('label', {}, 'الأولوية'), pri)));
      if (!isNew) box.append(h('label', {}, 'الحالة'), st, h('label', {}, 'الحل'), res);
      box.append(h('label', {}, 'المسؤول'), asg, msg, h('div', { class: 'csd-row' }, save, h('button', { class: 'btn ghost', onclick: close }, 'إغلاق')));
    });
  }

  async function sat(body, main) {
    var s = await api('csdesk/satisfaction?month=' + encodeURIComponent(MONTH));
    body.append(h('div', { class: 'csd-grid' },
      h('div', { class: 'csd-c ' + (s.status === 'none' ? '' : (s.status === 'ok' ? 'ok' : 'bad')) }, h('div', { class: 'l' }, 'متوسط الرضا (من ٥)'), h('div', { class: 'n' }, s.avg == null ? '—' : nf(s.avg, 2)), h('div', { class: 'l', style: 'font-weight:400' }, 'الهدف ' + s.target)),
      h('div', { class: 'csd-c' }, h('div', { class: 'l' }, 'تقييمات'), h('div', { class: 'n' }, s.count)),
      h('div', { class: 'csd-c' }, h('div', { class: 'l' }, 'نقلات منفّذة'), h('div', { class: 'n' }, s.delivered)),
      h('div', { class: 'csd-c' }, h('div', { class: 'l' }, 'نسبة الاستجابة'), h('div', { class: 'n' }, s.response_rate == null ? '—' : nf(s.response_rate, 1) + '%'))));
    var inv = h('button', { class: 'btn gold sm' }, 'تقييم نقلة');
    inv.onclick = function () { satModal(function () { window.pageCsdesk(main); }); };
    body.append(h('div', { class: 'panel' }, h('div', { class: 'csd-row', style: 'justify-content:space-between;margin-bottom:6px' }, h('h4', { style: 'margin:0' }, 'التوزيع'), inv),
      s.distribution.map(function (d) {
        var share = s.count ? Math.round((d.n / s.count) * 100) : 0;
        return h('div', { style: 'margin:6px 0' }, h('div', { class: 'csd-row', style: 'justify-content:space-between' }, h('span', {}, d.score + ' نجوم'), h('span', { class: 'muted' }, d.n + ' (' + share + '%)')), h('div', { class: 'csd-bar' }, h('i', { style: 'width:' + share + '%' })));
      })));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'الرضا لكل عميل'),
      table(['العميل', 'تقييمات', 'المتوسط'], s.clients.map(function (c) { return h('tr', {}, h('td', {}, c.client), h('td', { class: 'n' }, c.n), h('td', { class: 'n' }, nf(c.avg, 2))); })), s.clients.length ? null : h('div', { class: 'muted' }, 'لا توجد تقييمات في هذا الشهر.')));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'الاتجاه — ٦ شهور'),
      table(['الشهر', 'المتوسط', 'عدد التقييمات'], s.trend.map(function (t) { return h('tr', {}, h('td', {}, fmtM(t.month)), h('td', { class: 'n' }, t.avg == null ? '—' : nf(t.avg, 2)), h('td', { class: 'n' }, t.n)); }))));
    if (s.low && s.low.length) body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'تقييمات ١–٢ (محتاجة متابعة)'),
      table(['النقلة', 'العميل', 'التقييم', 'التعليق'], s.low.map(function (x) { return h('tr', {}, h('td', {}, x.operation), h('td', {}, x.party_name || x.party || '—'), h('td', { class: 'n' }, x.score), h('td', {}, x.comment || '—')); }))));
  }

  function satModal(done) {
    overlay(function (box, close) {
      var op = h('input', { type: 'text', placeholder: 'كود النقلة', dir: 'ltr' });
      var score = h('select', {}, [5, 4, 3, 2, 1].map(function (n) { return h('option', { value: String(n) }, n + ' نجوم'); }));
      var comment = h('textarea', { placeholder: 'تعليق العميل (اختياري)' });
      var msg = h('div', { class: 'csd-msg' });
      var save = h('button', { class: 'btn gold' }, 'تسجيل');
      save.onclick = async function () {
        msg.textContent = ''; save.disabled = true;
        try { await api('csdesk/satisfaction', { method: 'POST', body: { operation: op.value.trim(), score: score.value, comment: comment.value } }); toast('اتسجل التقييم'); close(); done && done(); }
        catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
      };
      box.append(h('h3', {}, 'تقييم رضا عميل'), h('label', {}, 'النقلة'), op, h('label', {}, 'التقييم'), score, h('label', {}, 'التعليق'), comment, msg,
        h('div', { class: 'csd-row' }, save, h('button', { class: 'btn ghost', onclick: close }, 'إلغاء')));
    });
  }
})();
