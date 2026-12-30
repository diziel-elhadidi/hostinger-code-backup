/* ==========================================================================
   kpiview.js — شاشة «المؤشرات والتقارير» (#/kpi)
   UJ-RP-1 · RP-2 · RP-4 · RP-6 · RP-7 · RP-8 · RP-9 · UJ-SLS-6 · UJ-SLS-9 · UJ-PLN-11
   البيانات: /api/kpi/* (الموديول kpi.js). التركيب: سطر <script> في index.html + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageKpi) return;
  var MONTH = null, TAB = 'board';
  function css() {
    if (document.getElementById('kpi-css')) return;
    var s = document.createElement('style'); s.id = 'kpi-css';
    s.textContent = [
      '.kpi-scroll{overflow-x:auto;max-width:100%}',
      '.kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin:10px 0}',
      '.kpi-c{background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
      '.kpi-c .l{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.kpi-c .n{font-size:26px;font-weight:800;line-height:1.2;margin-top:2px}',
      '.kpi-c .h{font-size:11.5px;color:var(--mut,#667089);margin-top:2px}',
      '.kpi-c .d{font-size:12px;font-weight:700;margin-top:4px}',
      '.kpi-c.ok{border-inline-start:4px solid #1a7f4b}.kpi-c.warn{border-inline-start:4px solid #E6A700}.kpi-c.bad{border-inline-start:4px solid #b3261e}',
      '.kpi-tbl{width:100%;border-collapse:collapse;font-size:13px}',
      '.kpi-tbl th,.kpi-tbl td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:right}',
      '.kpi-tbl th{background:rgba(0,0,0,.03);font-size:12px;color:var(--mut,#667089)}',
      '.kpi-tbl td.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums}',
      '.kpi-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}',
      '.kpi-tabs .chip{cursor:pointer}',
      '.kpi-msg{color:#b3261e;font-size:12.5px;min-height:16px}',
      '.kpi-al{border-radius:8px;padding:8px 10px;margin:6px 0;font-size:13px}',
      '.kpi-al.bad{background:rgba(179,38,30,.12);border:1px solid #b3261e}',
      '.kpi-al.warn{background:rgba(230,167,0,.14);border:1px solid #E6A700}',
      '.kpi-al.info{background:rgba(0,163,163,.10);border:1px solid #00A3A3}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function nf(v, d) { return v == null || v === '' ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d == null ? 1 : d }); }
  function money(v) { return v == null || v === '' ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 }); }
  function pctTxt(v) { return v == null ? '—' : nf(v, 1) + '%'; }
  function deltaTxt(v, unit, invert) {
    if (v == null) return h('span', { class: 'muted' }, 'لا توجد مقارنة');
    var up = v >= 0, good = invert ? !up : up;
    return h('span', { style: 'color:' + (good ? '#1a7f4b' : '#b3261e') }, (up ? '▲ ' : '▼ ') + nf(Math.abs(v), 1) + (unit || ''));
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
  function table(head, rows) { return h('div', { class: 'kpi-scroll' }, tableRaw(head, rows)); }
  function tableRaw(head, rows) {
    return h('table', { class: 'kpi-tbl' },
      h('thead', {}, h('tr', {}, head.map(function (x) { return h('th', {}, x); }))),
      h('tbody', {}, rows));
  }

  window.pageKpi = async function (main) {
    css();
    if (window.__kpiTab) { TAB = String(window.__kpiTab); window.__kpiTab = null; }   // UJ-RP-12: بطاقة «الوكيل والوقود» في شاشة التقارير تفتح التبويب ده
    var month = MONTH || new Date().toISOString().slice(0, 7);
    MONTH = month;
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'المؤشرات والتقارير'), h('span', { class: 'sp' }), monthInput(month, function (v) { MONTH = v; window.pageKpi(main); })));
    var tabs = h('div', { class: 'kpi-tabs' });
    [['board', 'لوحة المؤشرات'], ['sales', 'المبيعات'], ['tasks', 'المهام'], ['agentfuel', 'الوكيل والوقود'], ['report', 'التقرير الشهري'], ['targets', 'الأهداف']].forEach(function (t) {
      tabs.append(h('button', { class: 'chip' + (TAB === t[0] ? ' on' : ''), onclick: function () { TAB = t[0]; window.pageKpi(main); } }, t[1]));
    });
    main.append(tabs);
    var body = h('div', {}); main.append(body);
    try {
      if (TAB === 'board') await board(body, month);
      else if (TAB === 'sales') await sales(body, month);
      else if (TAB === 'tasks') await tasks(body, month);
      else if (TAB === 'agentfuel') await agentFuel(body, month);
      else if (TAB === 'report') await report(body, month);
      else await targets(body);
    } catch (e) { body.append(h('div', { class: 'kpi-msg' }, e.message)); }
  };

  async function board(body, month) {
    var d = await api('kpi?month=' + encodeURIComponent(month));
    var grid = h('div', { class: 'kpi-grid' });
    d.cards.forEach(function (c) {
      var val = (c.key === 'on_time' && c.value == null) ? 'محتاج تسجيل ميعاد التسليم على العرض' : (c.unit === '%' ? pctTxt(c.value) : (c.key === 'revenue' ? money(c.value) : nf(c.value, 0)));
      grid.append(h('div', { class: 'kpi-c ' + c.status },
        h('div', { class: 'l' }, c.label + (c.target != null ? ' · الهدف ' + c.target + c.unit : '')),
        h('div', { class: 'n' }, val),
        h('div', { class: 'd' }, 'مقارنة بالشهر السابق: ', deltaTxt(c.delta, c.unit, c.key === 'deficit')),
        h('div', { class: 'h' }, c.hint)));
    });
    body.append(grid);
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'آخر ٦ شهور'),
      table(['الشهر', 'نقلات', 'إيراد', 'الالتزام', 'العجز', 'الاستخدام', 'الهامش'], d.series.map(function (r) {
        return h('tr', {}, h('td', {}, fmtM(r.month)), h('td', { class: 'n' }, nf(r.ops, 0)), h('td', { class: 'n' }, money(r.revenue)),
          h('td', { class: 'n' }, pctTxt(r.on_time)), h('td', { class: 'n' }, pctTxt(r.deficit)), h('td', { class: 'n' }, pctTxt(r.utilization)), h('td', { class: 'n' }, pctTxt(r.margin_pct)));
      }))));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' },
      h('h4', {}, 'جودة التسجيل'),
      h('p', { class: 'muted', style: 'margin-top:0' }, 'هذه الأرقام توضح على كم نقلة حُسبت النسبة فعلًا، حتى لا تُحسب نسبة على بيانات ناقصة.'),
      table(['البند', 'العدد'], [
        h('tr', {}, h('td', {}, 'نقلات منفّذة'), h('td', { class: 'n' }, nf(d.current.delivered, 0))),
        h('tr', {}, h('td', {}, 'مسجّل عليها «تمت في الميعاد؟»'), h('td', { class: 'n' }, nf(d.current.on_time.rated, 0))),
        h('tr', {}, h('td', {}, 'من غير تحديد الميعاد'), h('td', { class: 'n' }, nf(d.current.on_time.unrated, 0))),
        h('tr', {}, h('td', {}, 'عربيات متاحة بلا شغل'), h('td', { class: 'n' }, nf(d.current.utilization.idle, 0)))
      ])));
  }

  async function sales(body, month) {
    var r = await api('kpi/sales?month=' + encodeURIComponent(month));
    var b = r.board, pe = r.per_employee;
    body.append(h('div', { class: 'kpi-grid' },
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'إجمالي المبيعات'), h('div', { class: 'n' }, money(b.totals.revenue))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'الهامش'), h('div', { class: 'n' }, money(b.totals.margin)), h('div', { class: 'h' }, pctTxt(b.totals.margin_pct))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'النقلات'), h('div', { class: 'n' }, nf(b.totals.ops, 0))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'موظفين ببيع'), h('div', { class: 'n' }, nf(b.totals.employees, 0)))));
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'لوحة المبيعات — لكل موظف'),
      table(['الموظف', 'نقلات', 'إيراد', 'هامش', 'هامش %', 'عملاء', 'متوسط النقلة', 'نصيب من الإيراد'], b.rows.map(function (x) {
        return h('tr', {}, h('td', {}, x.name), h('td', { class: 'n' }, nf(x.ops, 0)), h('td', { class: 'n' }, money(x.revenue)), h('td', { class: 'n' }, money(x.margin)), h('td', { class: 'n' }, pctTxt(x.margin_pct)), h('td', { class: 'n' }, nf(x.clients, 0)), h('td', { class: 'n' }, money(x.avg_price)), h('td', { class: 'n' }, pctTxt(x.share_pct)));
      })), b.rows.length ? null : h('div', { class: 'muted' }, 'لا توجد نقلات منفّذة في هذا الشهر.')));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'تقرير مبيعات لكل موظف — ٣ شهور'),
      table(['الموظف', fmtM(pe.months[0]), fmtM(pe.months[1]), fmtM(pe.months[2]), 'الفرق', 'أفضل عميل'], pe.rows.map(function (x) {
        return h('tr', {}, h('td', {}, x.name),
          h('td', { class: 'n' }, money(x.months[0].revenue)), h('td', { class: 'n' }, money(x.months[1].revenue)), h('td', { class: 'n' }, money(x.months[2].revenue)),
          h('td', { class: 'n' }, deltaTxt(x.delta_pct, '%')),
          h('td', {}, x.top_client ? x.top_client.name + ' · ' + money(x.top_client.revenue) : '—'));
      }))));
  }

  async function tasks(body, month) {
    var t = await api('kpi/tasks?month=' + encodeURIComponent(month));
    body.append(h('div', { class: 'kpi-grid' },
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'إجمالي المهام'), h('div', { class: 'n' }, nf(t.totals.total, 0))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'منجزة'), h('div', { class: 'n' }, nf(t.totals.done, 0)), h('div', { class: 'h' }, pctTxt(t.totals.done_pct))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'في موعدها'), h('div', { class: 'n' }, pctTxt(t.totals.on_time_pct))),
      h('div', { class: 'kpi-c ' + (t.totals.overdue ? 'bad' : '') }, h('div', { class: 'l' }, 'متأخرة مفتوحة'), h('div', { class: 'n' }, nf(t.totals.overdue, 0)))));
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'الإنتاجية لكل موظف'),
      table(['الموظف', 'مهام', 'منجزة', 'مفتوحة', 'متأخرة', 'في الموعد', 'نسبة الإنجاز', 'متوسط التأخير (يوم)'], t.rows.map(function (x) {
        return h('tr', {}, h('td', {}, x.name), h('td', { class: 'n' }, nf(x.total, 0)), h('td', { class: 'n' }, nf(x.done, 0)), h('td', { class: 'n' }, nf(x.open, 0)), h('td', { class: 'n' }, nf(x.overdue, 0)), h('td', { class: 'n' }, pctTxt(x.on_time_pct)), h('td', { class: 'n' }, pctTxt(x.done_pct)), h('td', { class: 'n' }, nf(x.avg_delay_days, 1)));
      })), t.rows.length ? null : h('div', { class: 'muted' }, 'لا توجد مهام في هذا الشهر.')));
  }

  // UJ-RP-12: تقرير الوكيل والوقود — كل وكيل بشهره مع استهلاك الوقود على العربيات اللي بيديرها
  async function agentFuel(body, month) {
    var d = await api('kpi/agent-fuel?month=' + encodeURIComponent(month));
    var t = d.totals || {};
    body.append(h('div', { class: 'kpi-grid' },
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'وكلاء في التقرير'), h('div', { class: 'n' }, nf(t.agents, 0))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'نقلات الشهر'), h('div', { class: 'n' }, nf(t.month_trips, 0))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'عمولة الشهر'), h('div', { class: 'n' }, money(t.month_commission))),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'وقود الشهر (جنيه)'), h('div', { class: 'n' }, money(t.fuel_egp)), h('div', { class: 'h' }, nf(t.fuel_liters, 0) + ' لتر · ' + nf(t.fuel_fills, 0) + ' تعبئة')),
      h('div', { class: 'kpi-c' }, h('div', { class: 'l' }, 'وقود لكل نقلة'), h('div', { class: 'n' }, money(t.fuel_per_trip))),
      h('div', { class: 'kpi-c' + (t.no_agent_egp > 0 ? ' warn' : '') }, h('div', { class: 'l' }, 'وقود على عربيات بلا وكيل'), h('div', { class: 'n' }, money(t.no_agent_egp)))));
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'الوكيل والوقود — ' + fmtM(d.month)),
      table(['الوكيل', 'نسبة', 'نقلات الشهر', 'عمولة الشهر', 'عربيات', 'وقود (لتر)', 'وقود (جنيه)', 'وقود/نقلة', 'نصيب من الوقود', 'رصيد مستحق'], (d.rows || []).map(function (x) {
        return h('tr', {}, h('td', {}, x.name + ' '), h('td', { class: 'n' }, pctTxt(x.trip_pct)), h('td', { class: 'n' }, nf(x.month_trips, 0)), h('td', { class: 'n' }, money(x.month_commission)),
          h('td', { class: 'n' }, nf(x.trucks, 0)), h('td', { class: 'n' }, nf(x.fuel_liters, 0)), h('td', { class: 'n' }, money(x.fuel_egp)), h('td', { class: 'n' }, money(x.fuel_per_trip)),
          h('td', { class: 'n' }, pctTxt(x.fuel_share_pct)), h('td', { class: 'n' }, money(x.balance)));
      })), (d.rows || []).length ? null : h('div', { class: 'muted' }, 'لا يوجد وكلاء مسجلون في التقرير.')));
    body.append(h('p', { class: 'muted', style: 'font-size:12px' }, 'النقلات والعمولة من نفس أرقام غرفة الوكلاء. الوقود من تعبئات الشهر على العربيات المرتبطة بالوكيل (ربط نشط). «وقود على عربيات بلا وكيل» إجمالي الشهر كله ' + money(t.all_egp) + ' جنيه، منه ' + money(t.no_agent_egp) + ' على عربيات غير مرتبطة بأي وكيل.'));
    body.append(h('div', { class: 'dz-acts', style: 'margin-top:10px' }, h('button', { class: 'btn ghost', onclick: function () { window.print(); } }, 'طباعة')));
  }

  async function report(body, month) {
    var r = await api('kpi/report?month=' + encodeURIComponent(month));
    if (r.alerts && r.alerts.length) r.alerts.forEach(function (a) { body.append(h('div', { class: 'kpi-al ' + (a.level || 'info') }, a.text)); });
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'الحجم والربح — ' + fmtM(r.month)),
      table(['البند', 'القيمة'], [
        h('tr', {}, h('td', {}, 'نقلات (كلها / منفّذة / مفتوحة / ملغاة)'), h('td', { class: 'n' }, [r.volume.ops, r.volume.delivered, r.volume.open, r.volume.cancelled].join(' / '))),
        h('tr', {}, h('td', {}, 'الإيراد'), h('td', { class: 'n' }, money(r.volume.revenue))),
        h('tr', {}, h('td', {}, 'التكلفة'), h('td', { class: 'n' }, money(r.volume.cost))),
        h('tr', {}, h('td', {}, 'الهامش'), h('td', { class: 'n' }, money(r.volume.margin) + ' (' + pctTxt(r.volume.margin_pct) + ')'))
      ])));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'الجودة والطاقة'),
      table(['المؤشر', 'القيمة', 'التفصيل'], [
        h('tr', {}, h('td', {}, 'الالتزام بالمواعيد'), h('td', { class: 'n' }, pctTxt(r.quality.on_time.pct)), h('td', {}, r.quality.on_time.on_time + ' في الميعاد من ' + r.quality.on_time.rated + ' مسجلة')),
        h('tr', {}, h('td', {}, 'نسبة العجز'), h('td', { class: 'n' }, pctTxt(r.quality.deficit.pct_ops)), h('td', {}, r.quality.deficit.ops + ' نقلة · مبلغ ' + money(r.quality.deficit.amount))),
        h('tr', {}, h('td', {}, 'استخدام العربيات'), h('td', { class: 'n' }, pctTxt(r.capacity.utilization_pct)), h('td', {}, r.capacity.used + ' شغالة من ' + r.capacity.trucks + ' · ' + r.capacity.idle + ' عاطلة'))
      ])));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'أكبر العملاء'),
      table(['العميل', 'نقلات', 'إيراد', 'هامش %'], r.clients.map(function (x) { return h('tr', {}, h('td', {}, x.key), h('td', { class: 'n' }, nf(x.ops, 0)), h('td', { class: 'n' }, money(x.revenue)), h('td', { class: 'n' }, pctTxt(x.margin_pct))); }))));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'أكبر الخطوط'),
      table(['الخط', 'نقلات', 'إيراد', 'هامش %'], r.routes.map(function (x) { return h('tr', {}, h('td', {}, x.key), h('td', { class: 'n' }, nf(x.ops, 0)), h('td', { class: 'n' }, money(x.revenue)), h('td', { class: 'n' }, pctTxt(x.margin_pct))); }))));
    body.append(h('div', { class: 'dz-acts', style: 'margin-top:10px' }, h('button', { class: 'btn ghost', onclick: function () { window.print(); } }, 'طباعة')));
  }

  async function targets(body) {
    var r = await api('kpi/settings');
    var t = r.targets, msg = h('div', { class: 'kpi-msg' });
    var f = {};
    [['on_time_target', 'الالتزام بالمواعيد %'], ['deficit_target', 'أقصى نسبة عجز %'], ['utilization_target', 'استخدام العربيات %'], ['satisfaction_target', 'رضا العميل (من ٥)'], ['ticket_sla_hours', 'مهلة رد الدعم (ساعة)'], ['coverage_min_trucks', 'أقل عربيات متاحة لكل خط'], ['history_weeks', 'أسابيع التاريخ للتوقّع'], ['reserve_horizon_days', 'مدى الحجز المسبق (يوم)']].forEach(function (p) {
      f[p[0]] = h('input', { type: 'number', min: '0', value: t[p[0]], style: 'width:110px;padding:6px 8px;border:1px solid var(--line);border-radius:8px' });
      body.append(h('div', { style: 'display:flex;gap:10px;align-items:center;margin:6px 0;flex-wrap:wrap' }, h('label', { style: 'min-width:220px' }, p[1]), f[p[0]]));
    });
    var save = h('button', { class: 'btn gold' }, 'حفظ الأهداف');
    save.onclick = async function () {
      msg.textContent = ''; save.disabled = true;
      var b = {}; Object.keys(f).forEach(function (k) { b[k] = f[k].value; });
      try { await api('kpi/settings', { method: 'POST', body: b }); toast('اتحفظت الأهداف'); } catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
    };
    body.append(h('div', { class: 'dz-acts', style: 'margin-top:10px' }, save), msg,
      h('p', { class: 'muted' }, 'هذه الأهداف هي التي تحدد لون كل مؤشر على اللوحة (أخضر/أصفر/أحمر)، وتستخدمها شاشة الطاقة الاستيعابية وشاشة خدمة العملاء كذلك.'));
  }
})();
