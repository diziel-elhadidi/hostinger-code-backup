/* ==========================================================================
   capacityview.js — شاشة «الطاقة الاستيعابية» (#/capacity)
   UJ-CAP-1 · CAP-2 · CAP-3 · CAP-4 · CAP-5 · CAP-7 · CAP-8
   البيانات: /api/capacity/* (الموديول capacity.js). التركيب: <script> في index.html + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageCapacity) return;
  var MONTH = null, DATE = null, TAB = 'coverage';
  function css() {
    if (document.getElementById('cap-css')) return;
    var s = document.createElement('style'); s.id = 'cap-css';
    s.textContent = [
      '.cap-scroll{overflow-x:auto;max-width:100%}',
      '.cap-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:10px 0}',
      '.cap-c{background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
      '.cap-c .l{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.cap-c .n{font-size:24px;font-weight:800}',
      '.cap-c.bad{border-inline-start:4px solid #b3261e}.cap-c.warn{border-inline-start:4px solid #E6A700}.cap-c.ok{border-inline-start:4px solid #1a7f4b}',
      '.cap-tbl{width:100%;border-collapse:collapse;font-size:13px}',
      '.cap-tbl th,.cap-tbl td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:right}',
      '.cap-tbl th{background:rgba(0,0,0,.03);font-size:12px;color:var(--mut,#667089)}',
      '.cap-tbl td.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums}',
      '.cap-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}',
      '.cap-al{border-radius:8px;padding:8px 10px;margin:6px 0;font-size:13px}',
      '.cap-al.bad{background:rgba(179,38,30,.12);border:1px solid #b3261e}',
      '.cap-al.warn{background:rgba(230,167,0,.14);border:1px solid #E6A700}',
      '.cap-al.info{background:rgba(0,163,163,.10);border:1px solid #00A3A3}',
      '.cap-ovl{position:fixed;inset:0;background:rgba(15,22,40,.5);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:5vh 12px;overflow:auto}',
      '.cap-box{background:var(--card,#fff);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.3);width:min(560px,96vw);padding:18px;display:flex;flex-direction:column;gap:9px}',
      '.cap-box input,.cap-box select,.cap-box textarea{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-family:inherit;font-size:13.5px;background:var(--surf,#fff);color:inherit}',
      '.cap-msg{color:#b3261e;font-size:12.5px;min-height:16px}',
      '.cap-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}'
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
  var money = function (v) { return v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 }); };
  var pctTxt = function (v) { return v == null ? '—' : nf(v, 1) + '%'; };
  function table(head, rows) { return h('div', { class: 'cap-scroll' }, tableRaw(head, rows)); }
  function tableRaw(head, rows) {
    return h('table', { class: 'cap-tbl' }, h('thead', {}, h('tr', {}, head.map(function (x) { return h('th', {}, x); }))), h('tbody', {}, rows));
  }
  function overlay(build) {
    var box = h('div', { class: 'cap-box' });
    var ov = h('div', { class: 'cap-ovl', onclick: function (e) { if (e.target === ov) ov.remove(); } }, box);
    build(box, function () { ov.remove(); });
    document.body.appendChild(ov);
    return ov;
  }
  // 2026-12-21 (بند dz-today): «النهاردة» = يوم القاهرة مش UTC. نفس dzToday في app.js، وبنسخة محلية
  // احتياطية لو الصفحة اتحمّلت لوحدها. قبل كده كان toISOString() فبين ١٠ م و٢ ص القاهرة التاريخ بيبقى امبارح.
  var dzToday = (typeof window !== 'undefined' && typeof window.dzToday === 'function') ? window.dzToday : function (when) {
    var d = when ? new Date(when) : new Date();
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10); }
  };
  function input(attrs) { return h('input', attrs || {}); }

  window.pageCapacity = async function (main) {
    css();
    var today = dzToday();
    if (!MONTH) MONTH = today.slice(0, 7);
    if (!DATE) DATE = today;
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الطاقة الاستيعابية'), h('span', { class: 'sp' }),
      h('span', { class: 'muted' }, 'الشهر'), monthInput(MONTH, function (v) { MONTH = v; window.pageCapacity(main); }),
      h('span', { class: 'muted' }, 'اليوم'), dateInput(DATE, function (v) { DATE = v; window.pageCapacity(main); })));
    var tabs = h('div', { class: 'cap-tabs' });
    [['coverage', 'التغطية والفجوة'], ['allocation', 'التوزيع بين العملاء'], ['reserve', 'حجز العربية'], ['fleet', 'استخدام الأسطول']].forEach(function (t) {
      tabs.append(h('button', { class: 'chip' + (TAB === t[0] ? ' on' : ''), onclick: function () { TAB = t[0]; window.pageCapacity(main); } }, t[1]));
    });
    main.append(tabs);
    var body = h('div', {}); main.append(body);
    try {
      if (TAB === 'coverage') await coverage(body, main);
      else if (TAB === 'allocation') await allocation(body);
      else if (TAB === 'reserve') await reserve(body, main);
      else await fleet(body);
    } catch (e) { body.append(h('div', { class: 'cap-msg' }, e.message)); }
  };

  async function coverage(body, main) {
    var r = await api('capacity/routes?month=' + encodeURIComponent(MONTH) + '&date=' + encodeURIComponent(DATE));
    var short = r.routes.filter(function (x) { return x.gap < 0; }).length;
    body.append(h('div', { class: 'cap-grid' },
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'عربيات متاحة يوم ' + fmtD(r.date)), h('div', { class: 'n', dir: 'ltr', style: 'text-align:right' }, r.available_total + ' / ' + r.trucks_total)),
      h('div', { class: 'cap-c ' + (short ? 'bad' : 'ok') }, h('div', { class: 'l' }, 'خطوط عليها نقص تغطية'), h('div', { class: 'n' }, short)),
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'خطوط متابَعة'), h('div', { class: 'n' }, r.routes.length)),
      h('div', { class: 'cap-c ' + (r.alerts.length ? 'warn' : 'ok') }, h('div', { class: 'l' }, 'تنبيهات'), h('div', { class: 'n' }, r.alerts.length))));
    if (r.alerts.length) r.alerts.slice(0, 8).forEach(function (a) { body.append(h('div', { class: 'cap-al ' + (a.level || 'info') }, a.text)); });
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'عربيات متاحة لكل خط · الطلب المتوقع · الفجوة'),
      h('p', { class: 'muted', style: 'margin-top:0' }, 'المتاح = عربيات حالتها «' + 'متاحة' + '» في منطقة الخط ومش محجوزة ولا عليها نقلة في اليوم المختار. المتوقع = توقّع مسجّل، أو متوسط التاريخ الفعلي لو مفيش توقّع.'),
      table(['الخط', 'نطاق العرض', 'متاح', 'متوقع', 'الفجوة', 'مصدر التوقّع', ''], r.routes.map(function (x) {
        return h('tr', {},
          h('td', {}, x.route),
          h('td', {}, x.scope),
          h('td', { class: 'n' }, x.supply),
          h('td', { class: 'n' }, nf(x.expected, 1)),
          h('td', { class: 'n', style: 'color:' + (x.gap < 0 ? '#b3261e' : '#1a7f4b') }, nf(x.gap, 1)),
          h('td', { class: 'muted', style: 'font-size:12px' }, x.basis),
          h('td', {}, h('button', { class: 'btn ghost sm', onclick: function () { forecastModal(x, function () { window.pageCapacity(main); }); } }, 'توقّع')));
      })), r.routes.length ? null : h('div', { class: 'muted' }, 'مفيش خطوط عليها شغل مسجّل لسه.')));
  }

  function forecastModal(row, done) {
    overlay(function (box, close) {
      var exp = input({ type: 'number', min: '0', step: '0.5', value: row.expected });
      var note = input({ type: 'text', placeholder: 'ملاحظة (اختياري)', maxlength: '200' });
      var msg = h('div', { class: 'cap-msg' });
      var save = h('button', { class: 'btn gold' }, 'حفظ التوقّع');
      save.onclick = async function () {
        msg.textContent = ''; save.disabled = true;
        try { await api('capacity/forecast', { method: 'POST', body: { route: row.route, period: MONTH, expected: exp.value, note: note.value } }); toast('اتحفظ التوقّع'); close(); done && done(); }
        catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
      };
      box.append(h('h3', {}, 'الطلب المتوقع — ' + row.route), h('label', {}, 'عدد النقلات المتوقعة في ' + fmtM(MONTH)), exp, h('label', {}, 'ملاحظة'), note, msg,
        h('div', { class: 'cap-row' }, save, h('button', { class: 'btn ghost', onclick: close }, 'إلغاء')));
    });
  }

  async function allocation(body) {
    var a = await api('capacity/allocation?month=' + encodeURIComponent(MONTH));
    body.append(h('div', { class: 'cap-grid' },
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'نقلات الشهر'), h('div', { class: 'n' }, a.totals.ops)),
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'عملاء'), h('div', { class: 'n' }, a.totals.clients)),
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'خطوط'), h('div', { class: 'n' }, a.totals.routes)),
      h('div', { class: 'cap-c ' + (a.concentration > 50 ? 'warn' : '') }, h('div', { class: 'l' }, 'تركّز أكبر عميل'), h('div', { class: 'n' }, pctTxt(a.concentration)))));
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'توزيع الموارد بين العملاء'),
      table(['العميل', 'نقلات', 'نصيب النقلات', 'أطنان', 'قيمة نقلات الشهر', 'نصيب القيمة', 'عربيات', 'خطوط'], a.clients.map(function (c) {
        return h('tr', {}, h('td', {}, c.client), h('td', { class: 'n' }, c.ops), h('td', { class: 'n' }, pctTxt(c.ops_share)), h('td', { class: 'n' }, nf(c.tons, 1)), h('td', { class: 'n' }, money(c.revenue)), h('td', { class: 'n' }, pctTxt(c.revenue_share)), h('td', { class: 'n' }, c.trucks), h('td', { class: 'n' }, c.routes));
      }))));
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'توزيع الخطوط'),
      table(['الخط', 'نقلات', 'النصيب'], a.routes.map(function (r) { return h('tr', {}, h('td', {}, r.route), h('td', { class: 'n' }, r.ops), h('td', { class: 'n' }, pctTxt(r.share))); }))));
  }

  async function reserve(body, main) {
    var from = dzToday(), to = dzToday(new Date(Date.now() + 30 * 86400000));
    var r = await api('capacity/reservations?from=' + from + '&to=' + to);
    var add = h('button', { class: 'btn gold sm' }, '+ حجز جديد');
    add.onclick = function () { reserveModal(null, function () { window.pageCapacity(main); }); };
    body.append(h('div', { class: 'panel' }, h('div', { class: 'cap-row', style: 'justify-content:space-between' }, h('h4', { style: 'margin:0' }, 'حجوزات الـ٣٠ يوم القادمة'), add),
      table(['الحجز', 'العربية', 'الخط', 'من', 'إلى', 'الحالة', 'بواسطة', ''], r.rows.map(function (x) {
        return h('tr', {}, h('td', {}, x.code), h('td', {}, x.truck), h('td', {}, x.route || '—'), h('td', { class: 'n' }, fmtD(x.from_date)), h('td', { class: 'n' }, fmtD(x.to_date)), h('td', {}, x.status), h('td', {}, x.by || '—'),
          h('td', {}, x.status !== 'ملغي' ? h('button', { class: 'btn ghost sm', onclick: async function () { if (!await askConfirm('تلغي الحجز ' + x.code + '؟', 'الغاء', true)) return; try { await api('capacity/reservations/' + encodeURIComponent(x.code), { method: 'POST', body: { status: 'ملغي' } }); toast('اتلغى الحجز'); window.pageCapacity(main); } catch (e) { toast(e.message, true); } } }, 'إلغاء') : null));
      })), r.rows.length ? null : h('div', { class: 'muted' }, 'مفيش حجوزات في الفترة دي.')));
  }

  function reserveModal(done) {
    overlay(function (box, close) {
      var truck = input({ type: 'text', placeholder: 'كود العربية (مثال: TR-001)', dir: 'ltr' });
      var route = input({ type: 'text', placeholder: 'الخط (مثال: القاهرة → الإسكندرية)' });
      var f = dateInput(dzToday(), function () { });
      var t = dateInput(dzToday(new Date(Date.now() + 86400000)), function () { });
      var note = input({ type: 'text', placeholder: 'ملاحظة', maxlength: '200' });
      var msg = h('div', { class: 'cap-msg' });
      var save = h('button', { class: 'btn gold' }, 'حجز');
      save.onclick = async function () {
        msg.textContent = ''; save.disabled = true;
        try { var rr = await api('capacity/reservations', { method: 'POST', body: { truck: truck.value.trim(), route: route.value.trim(), from_date: parseD(f.value), to_date: parseD(t.value), note: note.value } }); toast('اتحجزت ' + rr.code); close(); done && done(); }
        catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
      };
      box.append(h('h3', {}, 'حجز عربية قبل النقلة'), h('label', {}, 'العربية'), truck, h('label', {}, 'الخط'), route,
        h('div', { class: 'cap-row' }, h('div', { style: 'flex:1' }, h('label', {}, 'من'), f), h('div', { style: 'flex:1' }, h('label', {}, 'إلى'), t)),
        h('label', {}, 'ملاحظة'), note, msg, h('div', { class: 'cap-row' }, save, h('button', { class: 'btn ghost', onclick: close }, 'إلغاء')));
    });
  }

  async function fleet(body) {
    var f = await api('capacity/fleet?month=' + encodeURIComponent(MONTH));
    body.append(h('div', { class: 'cap-grid' },
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'عربيات'), h('div', { class: 'n' }, f.trucks)),
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'اشتغلت في الشهر'), h('div', { class: 'n' }, f.used)),
      h('div', { class: 'cap-c ' + (f.idle_count ? 'warn' : 'ok') }, h('div', { class: 'l' }, 'عاطلة'), h('div', { class: 'n' }, f.idle_count)),
      h('div', { class: 'cap-c' }, h('div', { class: 'l' }, 'متوسط الاستخدام'), h('div', { class: 'n' }, pctTxt(f.pct)))));
    body.append(h('div', { class: 'panel' }, h('h4', {}, 'استخدام الأسطول — لكل عربية'),
      table(['العربية', 'النوع', 'الحالة', 'المقر', 'نقلات', 'أيام شغل', 'الاستخدام', 'إيراد', 'هامش %'], f.rows.map(function (x) {
        return h('tr', {}, h('td', {}, x.code), h('td', {}, x.type || '—'), h('td', {}, x.status || '—'), h('td', {}, x.base_place || '—'), h('td', { class: 'n' }, x.trips), h('td', { class: 'n' }, x.busy_days), h('td', { class: 'n' }, pctTxt(x.pct)), h('td', { class: 'n' }, money(x.revenue)), h('td', { class: 'n' }, pctTxt(x.margin_pct)));
      }))));
    if (f.by_type && f.by_type.length) body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'بالنوع'),
      table(['النوع', 'عربيات', 'نقلات', 'أيام شغل', 'الاستخدام', 'قيمة نقلات الشهر'], f.by_type.map(function (x) { return h('tr', {}, h('td', {}, x.type), h('td', { class: 'n' }, x.trucks), h('td', { class: 'n' }, x.trips), h('td', { class: 'n' }, x.busy_days), h('td', { class: 'n' }, pctTxt(x.pct)), h('td', { class: 'n' }, money(x.revenue))); }))));
  }
})();
