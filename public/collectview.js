/* ==========================================================================
   collectview.js — شاشة «التحصيل» (#/collect)
   UJ-RP-3 نسبة التحصيل · UJ-OPS-12 قائمة التحصيلات · UJ-PAY-01-3 إيقاف الخدمة
   البيانات: /api/collect/* (الموديول collect.js). التركيب: <script> في index.html + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageCollect) return;
  var PERIOD = null, TAB = 'rate', NODUE = false;
  function css() {
    if (document.getElementById('col-css')) return;
    var s = document.createElement('style'); s.id = 'col-css';
    s.textContent = [
      '.col-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:10px 0}',
      '.col-c{background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
      '.col-c .l{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.col-c .n{font-size:24px;font-weight:800}',
      '.col-c.ok{border-inline-start:4px solid #1a7f4b}.col-c.warn{border-inline-start:4px solid #E6A700}.col-c.bad{border-inline-start:4px solid #b3261e}',
      '.col-scroll{overflow-x:auto;max-width:100%}',
      '.col-tbl{width:100%;border-collapse:collapse;font-size:13px}',
      '.col-tbl th,.col-tbl td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:right}',
      '.col-tbl th{background:rgba(0,0,0,.03);font-size:12px;color:var(--mut,#667089)}',
      '.col-tbl td.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums}',
      '.col-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}',
      '.col-msg{color:#b3261e;font-size:12.5px;min-height:16px}',
      '.col-badge{font-size:11px;font-weight:700;border-radius:999px;padding:1px 8px;background:rgba(179,38,30,.12);color:#b3261e}',
      '.col-badge.ok{background:rgba(26,127,75,.12);color:#1a7f4b}',
      '.col-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}'
    ].join('\n');
    document.head.appendChild(s);
  }
  var money = function (v) { return v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 }); };
  var nf = function (v, d) { return v == null || v === '' ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d == null ? 1 : d }); };
  function fmtD(v) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(v || '')); return m ? (m[3] + '/' + m[2] + '/' + m[1]) : (v ? String(v) : '—'); }
  function fmtM(v) { var m = /^(\d{4})-(\d\d)$/.exec(String(v || '')); return m ? (m[2] + '/' + m[1]) : String(v || ''); }
  function parseM(t) { var m = /^(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim()); if (!m) return null; var mo = +m[1], y = +m[2]; if (mo < 1 || mo > 12) return null; return y + '-' + String(mo).padStart(2, '0'); }
  function monthBox(val, onchange) {
    var i = h('input', { type: 'text', dir: 'ltr', placeholder: 'mm/yyyy', value: fmtM(val), style: 'padding:6px 8px;border:1px solid var(--line);border-radius:8px;width:110px;text-align:center' });
    i.onchange = function () { var v = parseM(i.value); if (!v) { i.style.borderColor = '#b3261e'; return; } i.style.borderColor = ''; onchange(v); };
    return i;
  }
  function table(head, rows) {
    return h('div', { class: 'col-scroll' }, h('table', { class: 'col-tbl' },
      h('thead', {}, h('tr', {}, head.map(function (x) { return h('th', {}, x); }))),
      h('tbody', {}, rows)));
  }

  window.pageCollect = async function (main) {
    css();
    if (!PERIOD) PERIOD = new Date().toISOString().slice(0, 7);
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'التحصيل'), h('span', { class: 'sp' }),
      h('span', { class: 'muted' }, 'الفترة'), monthBox(PERIOD, function (v) { PERIOD = v; window.pageCollect(main); })));
    var tabs = h('div', { class: 'col-tabs' });
    [['rate', 'نسبة التحصيل'], ['ops', 'قائمة التحصيلات'], ['stop', 'إيقاف الخدمة']].forEach(function (t) {
      tabs.append(h('button', { class: 'chip' + (TAB === t[0] ? ' on' : ''), style: TAB === t[0] ? 'background:#B8892B;border-color:#B8892B;color:#fff' : null, onclick: function () { TAB = t[0]; window.pageCollect(main); } }, t[1]));
    });
    main.append(tabs);
    var body = h('div', {}); main.append(body);
    try {
      if (TAB === 'rate') await rateTab(body);
      else if (TAB === 'ops') await opsTab(body, main);
      else await stopTab(body, main);
    } catch (e) { body.append(h('div', { class: 'col-msg' }, e.message)); }
  };

  async function rateTab(body) {
    var r = await api('collect/rate?period=' + encodeURIComponent(PERIOD));
    var st = r.rate == null ? '' : (r.rate >= 90 ? 'ok' : r.rate >= 70 ? 'warn' : 'bad');
    body.append(h('div', { class: 'col-grid' },
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'مفوتر في الفترة'), h('div', { class: 'n' }, money(r.invoiced))),
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'محصّل في الفترة'), h('div', { class: 'n' }, money(r.collected))),
      h('div', { class: 'col-c ' + st }, h('div', { class: 'l' }, 'نسبة التحصيل'), h('div', { class: 'n' }, r.rate == null ? '—' : nf(r.rate, 1) + '%')),
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'فواتير / دفعات'), h('div', { class: 'n' }, r.invoices + ' / ' + r.payments))));
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'الاتجاه'),
      table(['الفترة', 'مفوتر', 'محصّل', 'النسبة'], r.trend.map(function (t) {
        return h('tr', {}, h('td', {}, fmtM(t.month)), h('td', { class: 'n' }, money(t.invoiced)), h('td', { class: 'n' }, money(t.collected)), h('td', { class: 'n' }, t.rate == null ? '—' : nf(t.rate, 1) + '%'));
      }))));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'لكل عميل'),
      table(['العميل', 'مفوتر', 'محصّل', 'النسبة', 'متبقّي على العميل'], r.clients.map(function (c) {
        return h('tr', {}, h('td', {}, c.client), h('td', { class: 'n' }, money(c.invoiced)), h('td', { class: 'n' }, money(c.collected)), h('td', { class: 'n' }, c.rate == null ? '—' : nf(c.rate, 1) + '%'), h('td', { class: 'n' }, money(c.outstanding)));
      })), r.clients.length ? null : h('div', { class: 'muted' }, 'لا توجد فواتير في هذه الفترة.')));
    body.append(h('p', { class: 'muted', style: 'margin-top:8px' }, 'النسبة = المحصّل في الفترة ÷ المفوتر في الفترة. الفواتير الملغاة والمسودات لا تُحسب، والدفعات الملغاة لا تُحسب.'));
  }

  async function opsTab(body, main) {
    var o = await api('collect/ops?period=' + encodeURIComponent(PERIOD) + (NODUE ? '&nodue=1' : ''));
    body.append(h('div', { class: 'col-grid' },
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'نقلات منفذة'), h('div', { class: 'n' }, o.totals.count)),
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'المستحق'), h('div', { class: 'n' }, money(o.totals.due))),
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'المحصّل'), h('div', { class: 'n' }, money(o.totals.collected))),
      h('div', { class: 'col-c ' + (o.totals.left ? 'warn' : 'ok') }, h('div', { class: 'l' }, 'المتبقي'), h('div', { class: 'n' }, money(o.totals.left)))));
    var tgl = h('button', { class: 'chip' + (NODUE ? ' on' : ''), style: NODUE ? 'background:#B8892B;border-color:#B8892B;color:#fff' : null, onclick: function () { NODUE = !NODUE; window.pageCollect(main); } }, 'بلا ميعاد صرف (' + o.totals.no_due + ')');
    body.append(h('div', { class: 'panel' }, h('div', { class: 'col-row', style: 'justify-content:space-between;margin-bottom:6px' }, h('h4', { style: 'margin:0' }, 'التحصيلات من ناحية التشغيل'), tgl),
      table(['النقلة', 'العميل', 'موظف الأوبريشن', 'تسليم', 'أيام', 'مستحق', 'محصّل', 'متبقّي', 'ميعاد الصرف'], o.rows.map(function (x) {
        return h('tr', {}, h('td', {}, h('a', { href: '#/operations/' + encodeURIComponent(x.code) }, x.code)), h('td', {}, x.client), h('td', {}, x.ops_emp || '—'),
          h('td', { class: 'n' }, fmtD(x.delivered)), h('td', { class: 'n' }, x.days == null ? '—' : x.days),
          h('td', { class: 'n' }, money(x.due)), h('td', { class: 'n' }, money(x.collected)), h('td', { class: 'n', style: x.left > 0 ? 'color:#b3261e;font-weight:700' : '' }, money(x.left)),
          h('td', {}, x.no_due ? h('span', { class: 'col-badge' }, 'بلا ميعاد صرف') : h('span', { class: 'col-badge ok' }, 'فاتورة صادرة')));
      })), h('p', { class: 'muted', style: 'margin-top:8px' }, 'المتبقّي = مستحق − محصّل من العميل. هذا ليس مدفوعًا للمورد — مدفوعات المورد تظهر في التسوية.'), o.rows.length ? null : h('div', { class: 'muted' }, 'لا توجد نقلات منفّذة في هذه الفترة.')));
  }

  async function stopTab(body, main) {
    var st = await api('collect/status');
    var cfg = (await api('collect/settings')).settings;
    body.append(h('div', { class: 'col-grid' },
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'إجمالي المستحق'), h('div', { class: 'n' }, money(st.totals.outstanding))),
      h('div', { class: 'col-c ' + (st.totals.overdue ? 'bad' : 'ok') }, h('div', { class: 'l' }, 'المتأخر'), h('div', { class: 'n' }, money(st.totals.overdue))),
      h('div', { class: 'col-c ' + (st.totals.suspended ? 'bad' : 'ok') }, h('div', { class: 'l' }, 'عملاء موقوفين'), h('div', { class: 'n' }, st.totals.suspended)),
      h('div', { class: 'col-c' }, h('div', { class: 'l' }, 'الوضع'), h('div', { class: 'n', style: 'font-size:18px' }, st.mode === 'block' ? 'منع' : st.mode === 'warn' ? 'تحذير' : 'مقفول'))));
    // حدود الإيقاف
    var days = h('input', { type: 'number', min: '0', value: cfg.service_stop_days, style: 'width:100px;padding:6px 8px;border:1px solid var(--line);border-radius:8px' });
    var minAmt = h('input', { type: 'number', min: '0', value: cfg.service_stop_min_amount, style: 'width:120px;padding:6px 8px;border:1px solid var(--line);border-radius:8px' });
    var mode = h('select', { style: 'padding:6px 8px;border:1px solid var(--line);border-radius:8px' },
      [['block', 'منع (block)'], ['warn', 'تحذير (warn)'], ['off', 'مقفول (off)']].map(function (m) { return h('option', { value: m[0], selected: cfg.service_stop_mode === m[0] ? '' : null }, m[1]); }));
    var msg = h('div', { class: 'col-msg' });
    var save = h('button', { class: 'btn sm', style: 'background:#B8892B;color:#fff;border:0;border-radius:9px;padding:6px 14px;font-weight:700;cursor:pointer' }, 'حفظ الحدود');
    // UI-117 (قرار 2026-12-23): التحويل على «منع» بيوقف عملاء عن طلب شغل جديد فورًا.
    // الحفظ كان بضغطة من غير تأكيد يقول كام عميل هيتوقف.
    var wouldStop = function () {
      var d = +days.value || 0, a = +minAmt.value || 0;
      return (st.clients || []).filter(function (c) {
        return (+c.overdue || 0) >= a && (+c.oldest_days || 0) >= d && a > 0;
      }).length;
    };
    save.onclick = async function () {
      msg.textContent = ''; if (save.disabled) return;
      if (mode.value === 'block' && cfg.service_stop_mode !== 'block') {
        var n = wouldStop();
        var okGo = await askConfirm('ستحوّل قاعدة إيقاف الخدمة إلى «منع»؟ هذا يوقف ' + n + ' عميل عن طلب شغل جديد فورًا'
          + ' (متأخر ≥ ' + (+minAmt.value || 0) + ' وأقدم تأخير ≥ ' + (+days.value || 0) + ' يوم).'
          + ' الرجوع إلى «تحذير» بعد ذلك لا يعيد الطلبات التي رُفضت.', 'حوّل على منع');
        if (!okGo) return;
      }
      save.disabled = true;
      try { await api('collect/settings', { method: 'POST', body: { service_stop_days: days.value, service_stop_min_amount: minAmt.value, service_stop_mode: mode.value } }); toast('اتحفظت الحدود'); window.pageCollect(main); }
      catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
    };
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' },
      h('h4', {}, 'قاعدة إيقاف الخدمة'),
      h('div', { class: 'col-row' }, h('span', {}, 'الوضع'), mode, h('span', {}, 'أيام التأخر'), days, h('span', {}, 'أقل مبلغ'), minAmt, save),
      msg,
      h('p', { class: 'muted', style: 'margin-top:6px' }, 'يتوقف العميل عندما يكون عليه متأخر ≥ هذا المبلغ، وأقدم فاتورة متأخرة ≥ هذه الأيام. في وضع «منع» يُرفض إنشاء عمل جديد للعميل، والاستثناء لمسؤول مالي بسبب مكتوب ويُسجَّل باسمه. يُرفع التوقف تلقائيًا بمجرد التحصيل.')));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'العملاء'),
      table(['العميل', 'مستحق', 'متأخر', 'أقدم تأخر (يوم)', 'الحالة', 'السبب'], st.clients.map(function (c) {
        return h('tr', {}, h('td', {}, c.client), h('td', { class: 'n' }, money(c.outstanding)), h('td', { class: 'n' }, money(c.overdue)), h('td', { class: 'n' }, c.oldest_days || 0),
          h('td', {}, c.suspended ? h('span', { class: 'col-badge' }, 'موقوف') : h('span', { class: 'col-badge ok' }, 'منتظم')), h('td', { class: 'muted', style: 'font-size:12px' }, c.why || '—'));
      })), st.clients.length ? null : h('div', { class: 'muted' }, 'لا توجد مستحقات.')));
  }
})();
