'use strict';
/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

/* ============================================================================
   clientroom.js (واجهة) — شاشة العميل
   ----------------------------------------------------------------------------
   نقلاته + بوليصة كل نقلة + مدفوعاته + مستنداته، في شاشة واحدة جوه بوابة
   العميل (#/room). كل الأرقام من /api/portal/client-room.
   نفس مكوّن الجدول الموحّد (.tbl): كود النقلة والحالة مثبتين على طرف الجدول،
   وعلى الموبايل كروت لا جدول.
   ============================================================================ */
(function () {
  if (window.pageClientRoom) return;
  var ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
  var DONE = ['تم التسليم', 'مقفلة مالياً'];

  function toneStyle(t) {
    if (t === 'good') return 'background:var(--id-good-bg);color:var(--id-good);border-color:var(--id-good-bg)';
    if (t === 'warn') return 'background:var(--id-warn-bg);color:var(--id-warn-text);border-color:var(--id-warn-line)';
    if (t === 'bad') return 'background:var(--id-bad-bg);color:var(--id-bad-text);border-color:var(--id-bad-bg)';
    if (t === 'info') return 'background:var(--id-info-bg);color:var(--id-info-text);border-color:var(--id-info-bg)';
    return 'background:var(--id-line-2);color:var(--id-text-2);border-color:var(--id-line)';
  }
  function badge(label, tone) { return h('span', { class: 'badge', style: toneStyle(tone) }, label); }
  function money(v, cur) { return v == null ? '—' : fmtNum(v, Number.isInteger(+v) ? 0 : 2) + (cur ? ' ' + cur : ''); }
  function day(v) { return v ? fmtDate(v) : '—'; }
  function stTone(s) { return ACTIVE.indexOf(s) >= 0 ? 'info' : DONE.indexOf(s) >= 0 ? 'good' : s === 'ملغاة' ? 'bad' : 'neutral'; }

  /* ---- بوليصة النقلة في نافذة ---- */
  async function openBol(no) {
    var d;
    try { d = await api('portal/client-room/bol/' + encodeURIComponent(no)); }
    catch (e) { toast(tr(e.message), true); return; }
    var b = d.bol, r = b.route || {}, p = b.parties || {}, c = b.cargo || {}, t = b.truck || {}, m = b.money || {}, dl = b.delivery || {};
    function line(l, v) { return h('div', { class: 'rv-brow' }, h('span', {}, l), h('b', {}, v == null || v === '' ? '—' : String(v))); }
    var body = h('div', { class: 'rv-bol' },
      h('div', { class: 'rv-bol-head' }, h('b', { class: 'mono', dir: 'ltr' }, b.no), badge(b.status === 'valid' ? 'سارية' : b.status, b.status === 'valid' ? 'good' : 'neutral'), h('span', { class: 'muted', dir: 'ltr' }, b.verify), b.draft ? badge('مسودة', 'warn') : null, b.archived ? badge('من الأرشيف', 'neutral') : null),
      h('div', { class: 'rv-bol-grid' },
        h('div', {}, h('h4', {}, 'الأطراف'),
          line('الشاحن', (p.shipper || {}).name), line('المستلم', (p.receiver || {}).name), line('تاريخ التسليم', day((p.receiver || {}).delivery_date)), line('الناقل', (p.broker || {}).name)),
        h('div', {}, h('h4', {}, 'المسار'),
          line('من', r.from_place), line('إلى', r.to_place), line('المسافة', r.distance_km ? r.distance_km + ' كم' : null), line('العربية', (t.plate || '') + (t.type ? ' · ' + t.type : '')), line('السواق', (t.driver || {}).name)),
        h('div', {}, h('h4', {}, 'البضاعة'),
          line('الوصف', c.desc), line('الكمية', c.qty), line('الوزن', c.tons ? c.tons + ' طن' : null), line('التأمين', c.insurance)),
        d.money ? h('div', {}, h('h4', {}, 'الحساب'),
          line('النولون', money(m.nawlon, m.currency)), line('بياتات', money(m.overnight, m.currency)), line('تصاريح', money(m.permits, m.currency)),
          line('قبل الضريبة', money(m.client_prevat, m.currency)), line('ضريبة ' + (m.vat_rate != null ? m.vat_rate + '%' : ''), money(m.vat, m.currency)), line('الإجمالي', money(m.client_total, m.currency))) : null,
        h('div', {}, h('h4', {}, 'التسليم'), line('الحالة', dl.status), line('المستلم', dl.received), line('عجز', dl.short), line('ملاحظات', dl.notes))),
      (b.missing && b.missing.length) ? h('p', { class: 'muted' }, 'حقول ناقصة على البوليصة: ' + b.missing.join(' · ')) : null);
    modal('بوليصة ' + b.no, body, [h('a', { class: 'btn ghost', href: '#/bol/' + encodeURIComponent(b.no), onclick: function () { closeModal(); } }, 'فتح صفحة البوليصة')], 760);
  }

  function tripsTable(rows) {
    return h('div', { class: 'tbl' }, h('table', {},
      h('thead', {}, h('tr', {}, ['النقلة', 'الحالة', 'التاريخ', 'من ← إلى', 'البضاعة', 'الوزن', 'البوليصة', 'الإجمالي'].map(function (x) { return h('th', {}, x); }))),
      h('tbody', {}, rows.map(function (r) {
        return h('tr', {},
          h('td', { class: 'dz-pin-code', dir: 'ltr' }, h('a', { href: '#/shipment/' + encodeURIComponent(r.code) }, r.code)),
          h('td', { class: 'dz-pin-status' }, badge(r.status || '—', stTone(r.status))),
          h('td', {}, day(r.date)),
          h('td', {}, (r.from || '—') + ' ← ' + (r.to || '—')),
          h('td', {}, r.cargo || '—'),
          h('td', { class: 'num' }, r.tons == null ? '—' : fmtNum(r.tons)),
          h('td', {}, r.bol ? h('button', { type: 'button', class: 'btn ghost sm', onclick: function () { openBol(r.bol.no); } }, h('span', { class: 'mono', dir: 'ltr' }, r.bol.no)) : '—'),
          h('td', { class: 'money' }, r.total == null ? '—' : money(r.total, r.currency)));
      }))));
  }

  function tripsCards(rows) {
    return h('div', { class: 'mcards' }, rows.map(function (r) {
      return h('div', { class: 'mcard' },
        h('div', { class: 'mc-h' }, h('b', {}, r.code), badge(r.status || '—', stTone(r.status))),
        h('div', { class: 'mc-rest' },
          h('div', { class: 'mc-r' }, h('span', {}, 'المسار'), h('b', {}, (r.from || '—') + ' ← ' + (r.to || '—'))),
          h('div', { class: 'mc-r' }, h('span', {}, 'التاريخ'), h('b', {}, day(r.date))),
          h('div', { class: 'mc-r' }, h('span', {}, 'البضاعة'), h('b', {}, (r.cargo || '—') + (r.tons != null ? ' · ' + fmtNum(r.tons) + ' طن' : ''))),
          r.total != null ? h('div', { class: 'mc-r' }, h('span', {}, 'الإجمالي'), h('b', {}, money(r.total, r.currency))) : null,
          h('div', { class: 'mc-acts' },
            r.bol ? h('button', { type: 'button', class: 'btn sm', onclick: function () { openBol(r.bol.no); } }, 'البوليصة ' + r.bol.no) : null,
            h('a', { class: 'btn ghost sm', href: '#/shipment/' + encodeURIComponent(r.code) }, 'تفاصيل النقلة'))));
      }));
  }

  function payTable(rows) {
    return h('div', { class: 'tbl' }, h('table', {},
      h('thead', {}, h('tr', {}, ['الإيصال', 'النوع', 'التاريخ', 'المبلغ', 'العملة', 'الطريقة', 'النقلة'].map(function (x) { return h('th', {}, x); }))),
      h('tbody', {}, rows.map(function (r) {
        return h('tr', {},
          h('td', { class: 'dz-pin-code', dir: 'ltr' }, r.code || '—'),
          h('td', { class: 'dz-pin-status' }, badge(r.type || '—', /تحصيل/.test(r.type) ? 'good' : 'neutral')),
          h('td', {}, day(r.date)),
          h('td', { class: 'money' }, money(r.net, r.currency)),
          h('td', {}, r.currency || '—'),
          h('td', {}, r.method || '—'),
          h('td', { dir: 'ltr' }, r.operation || '—'));
      }))));
  }


  /* ---- النسخة 2: مهمة واحدة + كروت ناعمة + خط زمني ---- */
  function tripCard(t) {
    return h('div', { class: 'rv-card' + (ACTIVE.indexOf(t.status) >= 0 ? ' on' : '') },
      h('div', { class: 'rv-card-top', role: 'status', 'aria-live': 'polite' }, h('b', { class: 'mono', dir: 'ltr' }, t.code), badge(t.status, stTone(t.status))),
      h('div', { class: 'rv-card-sub' }, (t.from || '—') + ' ← ' + (t.to || '—') + (t.cargo ? ' · ' + t.cargo : '')),
      h('div', { class: 'rv-card-nums' },
        h('div', {}, h('b', {}, day(t.date)), h('span', {}, 'التحميل')),
        t.delivery_date ? h('div', {}, h('b', {}, day(t.delivery_date)), h('span', {}, 'التسليم')) : null,
        t.plate ? h('div', {}, h('b', { class: 'mono', dir: 'ltr' }, t.plate), h('span', {}, 'العربية')) : null),
      h('div', { class: 'rv-card-foot' },
        t.bol ? h('button', { type: 'button', class: 'chip', onclick: function () { openBol(t.bol.no); } }, 'بوليصة ' + t.bol.no) : h('span', { class: 'muted' }, 'لا بوليصة'),
        t.total != null ? h('span', { class: 'money' }, money(t.total, t.currency)) : null));
  }
  function tripTimeline(trips) {
    if (!trips.length) return h('p', { class: 'muted rv-hint' }, 'لا نقلات على حسابك بعد.');
    return h('ol', { class: 'rv-tl' }, trips.slice(0, 30).map(function (t) {
      return h('li', { class: 'rv-tl-i' },
        h('span', { class: 'rv-tl-dot', style: toneStyle(stTone(t.status)) }),
        h('div', { class: 'rv-tl-b' },
          h('div', { class: 'rv-tl-h' },
            h('b', { class: 'mono', dir: 'ltr' }, t.code), badge(t.status, stTone(t.status)),
            h('span', { class: 'rv-tl-when' }, day(t.date)),
            t.bol ? h('button', { type: 'button', class: 'chip', onclick: function () { openBol(t.bol.no); } }, 'البوليصة') : null),
          h('div', { class: 'rv-tl-t' }, (t.from || '—') + ' ← ' + (t.to || '—') + (t.cargo ? ' · ' + t.cargo : '') + (t.plate ? ' · ' + t.plate : ''))));
    }));
  }
  function archBolCards(list) {
    if (!list || !list.length) return null;
    return h('div', {},
      h('h2', { class: 'rv-h2' }, 'بوالص من الأرشيف'),
      h('p', { class: 'muted rv-hint' }, 'نقلات قديمة اتنقلت للأرشيف — البوليصة بتفتح للاطلاع بس، ومش بتتحسب ضمن النقلات الحالية.'),
      h('div', { class: 'rv-grid' }, list.map(function (b) {
        return h('div', { class: 'rv-card' },
          h('div', { class: 'rv-card-top' }, h('b', { class: 'mono', dir: 'ltr' }, b.no), badge('أرشيف', 'neutral')),
          h('div', { class: 'rv-card-sub' }, 'نقلة ' + b.op + ' · ' + day(b.at)),
          h('div', { class: 'rv-card-foot' }, h('button', { type: 'button', class: 'chip', onclick: function () { openBol(b.no); } }, 'اعرض البوليصة')));
      })));
  }
  function payCards(pays) {
    if (!pays.length) return h('p', { class: 'muted rv-hint' }, 'لا مدفوعات مسجلة بعد.');
    return h('div', { class: 'rv-grid' }, pays.slice(0, 12).map(function (p) {
      return h('div', { class: 'rv-card' },
        h('div', { class: 'rv-card-top' }, h('b', {}, p.type || 'دفعة'), badge(p.review || '—', p.review === 'معتمد' ? 'good' : 'warn')),
        h('div', { class: 'rv-card-sub' }, day(p.date) + (p.method ? ' · ' + p.method : '') + (p.operation ? ' · ' + p.operation : '')),
        h('div', { class: 'rv-card-nums' }, h('div', {}, h('b', {}, money(p.net, p.currency)), h('span', {}, 'المبلغ'))),
        h('div', { class: 'rv-card-foot' }, h('span', { class: 'mono', dir: 'ltr' }, p.code), p.ref_no ? h('span', { class: 'muted' }, p.ref_no) : null));
    }));
  }

  async function pageClientRoom() {
    var d;
    var _as = (function () { var m = /[?&]as=([^&]+)/.exec(location.hash || ''); return m ? decodeURIComponent(m[1]) : ''; })();
    try { d = await api('portal/client-room' + (_as ? '?as=' + encodeURIComponent(_as) : '')); }
    catch (e) { return portalShell('room', h('h1', { class: 'dz-h1' }, 'غرفتي'), h('p', { class: 'err' }, tr(e.message))); }
    var s = d.summary || {};
    var kpis = h('div', { class: 'rv-kpis' },
      h('div', { class: 'rv-kpi' }, h('b', {}, String(s.trips || 0)), h('span', {}, 'نقلة (' + (s.active || 0) + ' جارية)')),
      h('div', { class: 'rv-kpi' }, h('b', {}, String(s.bols || 0)), h('span', {}, 'بوليصة صادرة')),
      d.money ? h('div', { class: 'rv-kpi' }, h('b', {}, money(s.invoiced)), h('span', {}, 'إجمالي المسلَّم')) : null,
      d.money ? h('div', { class: 'rv-kpi' }, h('b', {}, money(s.paid)), h('span', {}, 'مدفوع')) : null,
      d.money ? h('a', { class: 'rv-kpi', href: '#/account', title: 'كشف الحساب' }, h('b', {}, money(s.balance)), h('span', {}, 'المتبقي')) : null,   // UI-289: الرقم لينك لكشف الحساب مش كشف تاني
      h('div', { class: 'rv-kpi' }, h('b', {}, String(s.docs || 0)), h('span', {}, 'مستند')));

    // 2026-12-11 (EX-000041): كارت كود الإحالة — الكود محفوظ على الحساب نفسه في السيرفر
    var refBox = h('div', { class: 'rv-ref', style: 'margin:10px 0' });
    (function () {
      var chip = function (lbl, val) { return h('div', { class: 'rv-kpi', style: 'min-width:96px' }, h('b', {}, String(val)), h('span', {}, lbl)); };
      var copyBtn = function (label, txt) { var b = h('button', { type: 'button', class: 'btn ghost sm' }, label); b.onclick = function () { try { navigator.clipboard.writeText(txt); b.textContent = 'نُسخ ✓'; setTimeout(function () { b.textContent = label; }, 1500); } catch (e) { b.textContent = 'انسخ يدوي'; } }; return b; };
      api('portal/client-room/referral').then(function (r) {
        if (!r || !r.code) return;
        var wa = 'https://wa.me/?text=' + encodeURIComponent('سجّل في ديزل بكودي ' + r.code + ' من اللينك: ' + r.share_link);
        var rows = (r.accounts || []).map(function (a) {
          return h('tr', {}, h('td', {}, a.name + (a.test ? ' (تجربة)' : '')), h('td', { dir: 'ltr' }, a.phone || '—'), h('td', {}, a.active ? 'نشط' : 'لم يتم بعد'), h('td', {}, String(a.closed_trips)), h('td', {}, money(a.reward_total)));
        });
        refBox.replaceChildren(
          h('div', { class: 'panel', style: 'padding:12px' },
            h('h3', { style: 'margin:0 0 6px' }, 'كود الإحالة بتاعك'),
            h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
              h('b', { class: 'mono', dir: 'ltr', style: 'font-size:22px;letter-spacing:2px' }, r.code),
              copyBtn('نسخ الكود', r.code), copyBtn('نسخ اللينك', r.share_link),
              h('a', { class: 'btn ghost sm', href: wa, target: '_blank', rel: 'noopener' }, 'إرسال واتساب')),
            h('p', { class: 'muted', style: 'margin:6px 0;word-break:break-all' }, h('span', { dir: 'ltr' }, r.share_link)),
            h('div', { class: 'rv-kpis' }, chip('جبتهم', r.brought), chip('نشطين', r.active), chip('رحلات مقفولة', r.closed_trips), chip('مستحق (ج)', r.rewards.eligible), chip('اتصرف (ج)', r.rewards.paid)),
            h('p', { class: 'muted' }, r.rule),
            rows.length ? h('div', { class: 'tbl' }, h('table', { class: 'mini' }, h('thead', {}, h('tr', {}, ['الذي أحضرته', 'الموبايل', 'الحالة', 'رحلات مقفولة', 'مكافآت (ج)'].map(function (x) { return h('th', {}, x); }))), h('tbody', {}, rows))) : null));
      }).catch(function () { });
    })();

    var docsList = (d.docs || []).length
      ? h('div', { class: 'rv-docs' }, d.docs.map(function (x) {
          return h('a', { class: 'rv-doc', href: x.url, target: '_blank', rel: 'noopener' },
            h('b', {}, x.name), h('span', { class: 'muted' }, (x.group || '') + ' · ' + (x.kind || '') + ' · ' + day(x.at)));
        }))
      : h('p', { class: 'muted' }, 'لا مستندات على حسابك بعد.');

    var act = (d.trips || []).filter(function (t) { return ACTIVE.indexOf(t.status) >= 0; });
    var tab = 'task';
    var tabsEl = h('div', { class: 'rv-tabs' });
    var view = h('div', { class: 'rv-view' });
    var body = h('div', {},
      h('div', { class: 'rv-head' },
        h('h1', { class: 'dz-h1' }, 'غرفتي'),
        h('p', { class: 'muted rv-sub' }, (d.party ? d.party.name + ' · ' + d.party.code : '') + ' — نقلاتي وبوليصة كل نقلة ومدفوعاتي ومستنداتي، آخر تحديث ' + new Date(d.at).toLocaleString(dzLoc()))),
      kpis, refBox, tabsEl, view);

    function draw() {
      tabsEl.replaceChildren.apply(tabsEl, [['task', 'المهمة'], ['all', 'كل النقلات']].map(function (x) {
        return h('button', { type: 'button', class: 'rv-tab' + (tab === x[0] ? ' on' : ''), onclick: function () { tab = x[0]; draw(); } }, x[1]);
      }));
      view.replaceChildren();
      if (tab === 'all') { view.append((d.trips || []).length ? tripsTable(d.trips) : h('p', { class: 'muted' }, 'لا نقلات على حسابك بعد.')); return; }
      view.append(
        h('h2', { class: 'rv-h2' }, act.length ? 'نقلتك الجارية (' + act.length + ')' : 'لا نقلة جارية الآن'),
        act.length ? h('div', { class: 'rv-grid rv-railmob' }, act.slice(0, 6).map(tripCard)) : null,
        h('h2', { class: 'rv-h2' }, 'خط زمني لنقلاتك'),
        tripTimeline(d.trips || []),
        h('h2', { class: 'rv-h2' }, 'مدفوعاتي'),
        d.money ? payCards(d.payments || []) : h('p', { class: 'muted rv-hint' }, 'المدفوعات غير مفعّلة على حسابك — تواصل مع الشخص المفوَّض في مؤسستك.'),
        h('h2', { class: 'rv-h2' }, 'مستنداتي'),
        docsList,
        archBolCards(d.archived_bols));
    }
    draw();
    return portalShell('room', body);
  }

  window.pageClientRoom = pageClientRoom;
})();
