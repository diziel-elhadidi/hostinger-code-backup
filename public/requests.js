/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

/* ==========================================================================
   requests.js — سجل الطلبات والأوامر (v1)
   صفحة جوه تطبيق الستاف على المسار #/requests

   سجل كل طلب/أمر بين محمد والنظام: النص، التاريخ، المصدر (تيليجرام/سيستم/وكيل)،
   الحالة (جديد/شغال/مستني رد محمد/خلص)، المسؤول، والتفاصيل — مع سجل أحداث
   ملحق بكل طلب حتى لا يضيع أي كلام.

   البيانات: /api/requests (staff بس). التركيب: سطر <script> في صفحة /staff/
   + سطر في الراوتر بـ app.js (أنكر: سطر aihq).
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageRequestsReg) return;

  var API = '/api/requests';
  var NAV_LABEL = 'الطلبات';
  var TITLE = 'الطلبات والأوامر';

  var STATUSES = {
    new:     { label: 'جديد',           color: '#38BDF8' },
    working: { label: 'شغال',           color: '#F2C467' },
    waiting: { label: 'مستني رد محمد',  color: '#FF9F6E' },
    done:    { label: 'خلص',            color: '#5BD69A' }
  };
  var STATUS_ORDER = ['new', 'working', 'waiting', 'done'];
  var SOURCES = {
    telegram: { label: 'تيليجرام' },
    system:   { label: 'سيستم' },
    agent:    { label: 'وكيل' }
  };

  /* ------------------------------ الستايل ------------------------------ */
  var CSS = [
    '.rq-wrap{display:flex;flex-direction:column;gap:14px;max-width:1200px}',
    '.rq-head{display:flex;align-items:flex-start;gap:14px;flex-wrap:wrap}',
    '.rq-title{margin:0;font-size:20px;color:var(--ink);display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.rq-sub{margin:3px 0 0;color:var(--mut);font-size:12.5px;line-height:1.7}',
    '.rq-kpis{display:flex;gap:8px;flex-wrap:wrap;margin-inline-start:auto}',
    '.rq-kpi{display:inline-flex;align-items:center;gap:7px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:12.5px;color:var(--mut);box-shadow:var(--sh1);white-space:nowrap;cursor:pointer}',
    '.rq-kpi b{font-size:15px;font-weight:800;color:var(--ink)}',
    '.rq-kpi.on{outline:2px solid var(--accent,#00C2CB);outline-offset:1px}',
    '.rq-dot{width:8px;height:8px;border-radius:50%;background:currentColor;flex-shrink:0}',
    '.rq-filters{display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 12px;box-shadow:var(--sh1)}',
    '.rq-filters input,.rq-filters select{background:var(--bg,#0e2836);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font-size:13px;font-family:inherit}',
    '.rq-filters input[type=search]{flex:1;min-width:160px}',
    '.rq-filters label{color:var(--mut);font-size:12px;display:inline-flex;align-items:center;gap:5px}',
    '.rq-date{width:112px;text-align:center}',
    '.rq-date.bad{border-color:#e5484d}',
    '.rq-datemsg{flex:1 1 100%;color:#e5484d;font-size:12.5px;font-weight:700}',
    '.rq-datemsg[hidden]{display:none}',
    '.rq-list{display:flex;flex-direction:column;gap:8px}',
    '.rq-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:10px 14px;box-shadow:var(--sh1);cursor:pointer;text-align:start;width:100%;font-family:inherit}',
    '.rq-row:hover{border-color:var(--accent,#00C2CB)}',
    '.rq-ref{font-size:11.5px;color:var(--mut);font-weight:700;white-space:nowrap;direction:ltr}',
    '.rq-name{color:var(--ink);font-size:13.5px;font-weight:600;flex:1;min-width:180px;line-height:1.6}',
    '.rq-badge{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:3px 10px;font-size:11.5px;font-weight:700;white-space:nowrap;border:1px solid var(--line)}',
    '.rq-src{font-size:11px;color:var(--mut);border:1px solid var(--line);border-radius:999px;padding:3px 9px;white-space:nowrap}',
    '.rq-own{font-size:11.5px;color:var(--mut);white-space:nowrap}',
    '.rq-time{font-size:11px;color:var(--mut);white-space:nowrap}',
    '.rq-empty{background:var(--card);border:1px dashed var(--line);border-radius:12px;padding:26px;text-align:center;color:var(--mut);font-size:13px}',
    '.rq-ovl{position:fixed;inset:0;background:rgba(4,12,17,.55);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:4vh 12px;overflow:auto}',
    '.rq-panel{background:var(--card);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.4);width:min(680px,96vw);padding:18px;display:flex;flex-direction:column;gap:12px}',
    '.rq-p-title{margin:0;color:var(--ink);font-size:16px;line-height:1.7}',
    '.rq-meta{display:flex;gap:8px;flex-wrap:wrap;align-items:center}',
    '.rq-details{color:var(--ink);font-size:13px;line-height:1.9;white-space:pre-wrap;background:var(--bg,#0e2836);border:1px solid var(--line);border-radius:10px;padding:10px 12px}',
    '.rq-acts{display:flex;gap:6px;flex-wrap:wrap}',
    '.rq-stbtn{border:1px solid var(--line);background:transparent;color:var(--ink);border-radius:999px;padding:6px 14px;font-size:12.5px;font-weight:700;cursor:pointer;font-family:inherit}',
    '.rq-stbtn.on{background:var(--accent,#00C2CB);border-color:transparent;color:#04202b}',
    '.rq-ev{display:flex;flex-direction:column;gap:6px;border-inline-start:2px solid var(--line);padding-inline-start:12px}',
    '.rq-ev-it{font-size:12px;color:var(--mut);line-height:1.7}',
    '.rq-ev-it b{color:var(--ink)}',
    '.rq-form{display:flex;flex-direction:column;gap:10px}',
    '.rq-form textarea,.rq-form input,.rq-form select{background:var(--bg,#0e2836);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-size:13px;font-family:inherit;width:100%;box-sizing:border-box}',
    '.rq-form textarea{min-height:80px;resize:vertical}',
    '.rq-form label{color:var(--mut);font-size:12px;display:flex;flex-direction:column;gap:4px}',
    '.rq-err{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:20px;color:var(--ink);display:flex;flex-direction:column;gap:10px;align-items:flex-start}',
    'a.rq-nav{display:flex;align-items:center;gap:10px}',
    '@media (max-width:640px){.rq-dl{flex:1 1 42%}.rq-dl .rq-date{width:100%;min-width:0}.rq-row{gap:6px;padding:10px}.rq-name{min-width:100%;order:5}.rq-kpis{margin-inline-start:0}}'
  ].join('\n');

  /* ------------------------------ أدوات ------------------------------ */
  function el(tag, cls, kids) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    appendAll(e, kids);
    return e;
  }
  function appendAll(e, kids) {
    if (kids == null) return;
    var arr = Array.isArray(kids) ? kids.flat(Infinity) : [kids];
    for (var i = 0; i < arr.length; i++) {
      var k = arr[i];
      if (k == null || k === false) continue;
      e.append(k && k.nodeType ? k : document.createTextNode(trq(String(k))));
    }
  }
  function esc(s) { return String(s == null ? '' : s); }
  // REQUESTS-I18N (١ يناير ٢٠٢٧): الملف ده كان **عربي بالكامل** — ولا نداء ترجمة واحد، فشاشة الطلبات
  //   بتفضل عربي حتى في وضع الإنجليزي. المترجم هنا بيقرا نفس الكتالوج (window.I18N_EN) اللي app.js
  //   بيحمّله، وبيمشي على **نص العرض** بس — القيم المتخزنة والمقارنات ما بتعدّيش من هنا.
  function trq(s) {
    try {
      if (!window.I18N_EN) return s;
      if (String((document.documentElement && document.documentElement.lang) || '') !== 'en') return s;
      var t = String(s).replace(/\s+/g, ' ').trim();
      if (!t) return s;
      var v = window.I18N_EN[t];
      return (typeof v === 'string' && v) ? v : s;
    } catch (e) { return s; }
  }
  // APPOINTMENT-TIME-SHIFTED (١ يناير ٢٠٢٧): الطابع بلا منطقة (زي «2027-01-05T09:00:00» اللي الويزارد
  //   بيكتبه من اختيار العميل) هو أصلاً توقيت القاهرة. كان بيتقرا كأنه UTC ⇒ +٢/+٣ ساعات على الموعد.
  //   بنفكّكه من أجزائه، فالساعة تفضل زي ما العميل كتبها مهما كان توقيت المتصفح.
  function dzNaiveParts(iso) {
    var s = String(iso || '').replace(' ', 'T');
    var m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(s);
    if (!m) return null;
    if (/(Z|[+-]\d{2}:?\d{2})$/.test(s)) return null;   // فيه منطقة ⇒ تاريخ مطلق، مش محلي
    return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] };
  }
  function relTime(iso) {
    if (!iso) return '';
    var _np = dzNaiveParts(iso);
    var t = _np ? new Date(_np.y, _np.mo - 1, _np.d, _np.h, _np.mi) : new Date(String(iso).replace(' ', 'T') + (String(iso).indexOf('Z') < 0 && String(iso).indexOf('+') < 0 ? 'Z' : ''));
    if (isNaN(t.getTime())) return String(iso);
    var d = Date.now() - t.getTime();
    if (d < 0) d = 0;
    var m = Math.floor(d / 60000);
    if (m < 1) return 'الآن';
    if (m < 60) return 'من ' + m + ' دقيقة';
    var h = Math.floor(m / 60);
    if (h < 24) return 'من ' + h + ' ساعة';
    var dd = Math.floor(h / 24);
    if (dd === 1) return 'من يوم';
    if (dd < 30) return 'من ' + dd + ' يوم';
    try { return t.toLocaleDateString(dzLoc(), { day: 'numeric', month: 'long' }); } catch (e) { return String(iso).slice(0, 10); }
  }
  function absTime(iso) {
    if (!iso) return '';
    var _np2 = dzNaiveParts(iso);
    if (_np2) {   // توقيت القاهرة زي ما اتكتب — من غير أي تحويل
      try { return new Date(_np2.y, _np2.mo - 1, _np2.d, _np2.h, _np2.mi).toLocaleString(dzLoc(), { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); }
      catch (e) { return String(iso).replace('T', ' ').slice(0, 16); }
    }
    var t = new Date(String(iso).replace(' ', 'T') + (String(iso).indexOf('Z') < 0 && String(iso).indexOf('+') < 0 ? 'Z' : ''));
    if (isNaN(t.getTime())) return String(iso);
    try { return t.toLocaleString(dzLoc(), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso); }
  }
  function me() {
    try { return (typeof S !== 'undefined' && S && S.meta && S.meta.user) || null; } catch (e) { return null; }
  }
  function canSee() { return !!me(); }
  function injectCSS() {
    if (document.getElementById('rq-css')) return;
    var s = document.createElement('style');
    s.id = 'rq-css';
    s.textContent = CSS;
    document.head.appendChild(s);
  }
  function callApi(path, o) {
    o = o || {};
    return fetch(API + path, {
      method: o.method || 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': (typeof APP !== 'undefined' ? APP : '') || '' },
      body: o.body ? JSON.stringify(o.body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store'
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) throw new Error(dzErrOf(j) || ('السيرفر رجّع ' + r.status));
        return j;
      });
    });
  }
  function toastMsg(txt, bad) {
    try { if (typeof toast === 'function') { toast(txt, bad ? 'err' : undefined); return; } } catch (e) { }
    var t = el('div', '', txt);
    t.style.cssText = 'position:fixed;bottom:18px;inset-inline-start:18px;z-index:99999;background:' + (bad ? '#8c2f2f' : '#14532d') + ';color:#fff;padding:10px 16px;border-radius:10px;font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.35)';
    document.body.append(t);
    setTimeout(function () { t.remove(); }, 3200);
  }

  /* ------------------------------ مكونات ------------------------------ */
  function stBadge(st) {
    var s = STATUSES[st] || STATUSES.new;
    var b = el('span', 'rq-badge', [el('span', 'rq-dot'), s.label]);
    b.style.color = s.color;
    return b;
  }
  function srcBadge(src) {
    var s = SOURCES[src] || { label: src || 'سيستم' };
    return el('span', 'rq-src', s.label);
  }
  function kpi(st, n, active, onPick) {
    var s = STATUSES[st];
    var k = el('button', 'rq-kpi' + (active ? ' on' : ''), [el('span', 'rq-dot'), el('b', '', String(n || 0)), s.label]);
    k.type = 'button';
    k.style.color = s.color;
    k.addEventListener('click', function () { onPick(st); });
    return k;
  }

  /* ------------------------------ الصفحة ------------------------------ */
  var F = { status: '', q: '', from: '', to: '' };

  function pageRequestsReg(main) {
    injectCSS();
    try { ensureNav(); } catch (e) { }
    if (!canSee()) {
      main.replaceChildren(el('div', 'rq-err', [
        el('div', '', 'صفحة الطلبات متاحة للموظفين المسجلين بس.'),
        el('a', { class: 'btn sm', href: '#/dashboard' }, 'الرجوع للوحة التحكم')
      ]));
      return;
    }

    var kpis = el('div', 'rq-kpis');
    var listBox = el('div', 'rq-list');
    var qInput = el('input');
    qInput.type = 'search';
    qInput.placeholder = 'دوّر في نص الطلب أو التفاصيل أو المسؤول…';
    qInput.value = F.q;
    function dmy(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
    function iso(v) {
      var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec((v || '').trim());
      if (!m) return null;
      var d = +m[1], mo = +m[2], y = +m[3], t = new Date(Date.UTC(y, mo - 1, d));
      if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
      return m[3] + '-' + ('0' + mo).slice(-2) + '-' + ('0' + d).slice(-2);
    }
    function dateBox(val, ph) {
      var i = el('input', 'rq-date'); i.type = 'text'; i.inputMode = 'numeric'; i.maxLength = 10; i.placeholder = ph; i.dir = 'ltr'; i.value = dmy(val);
      i.addEventListener('input', function () {
        var d = i.value.replace(/\D/g, '').slice(0, 8), o = d.slice(0, 2);
        if (d.length > 2) o += '/' + d.slice(2, 4);
        if (d.length > 4) o += '/' + d.slice(4);
        i.value = o;
      });
      return i;
    }
    var fromInput = dateBox(F.from, 'يوم/شهر/سنة');
    var toInput = dateBox(F.to, 'يوم/شهر/سنة');
    var dateMsg = el('div', 'rq-datemsg', 'تاريخ غير صحيح — اكتب يوم/شهر/سنة');
    dateMsg.hidden = true;
    function applyDate(inp, key) {
      var v = inp.value.trim();
      if (!v) { F[key] = ''; inp.classList.remove('bad'); syncMsg(); load(); return; }
      var d = iso(v);
      if (!d) { inp.classList.add('bad'); F[key] = ''; syncMsg(); load(); return; }
      inp.classList.remove('bad'); F[key] = d; syncMsg(); load();
    }
    function syncMsg() { dateMsg.hidden = !(fromInput.classList.contains('bad') || toInput.classList.contains('bad')); }
    var addBtn = el('button', { class: 'btn gold sm', type: 'button' }, '+ طلب جديد');
    var refBtn = el('button', { class: 'btn sm', type: 'button' }, 'تحديث');

    var qTimer = 0;
    qInput.addEventListener('input', function () {
      clearTimeout(qTimer);
      qTimer = setTimeout(function () { F.q = qInput.value.trim(); load(); }, 300);
    });
    fromInput.addEventListener('change', function () { applyDate(fromInput, 'from'); });
    toInput.addEventListener('change', function () { applyDate(toInput, 'to'); });
    refBtn.addEventListener('click', function () { load(true); });
    addBtn.addEventListener('click', function () { openForm(); });

    var filters = el('div', 'rq-filters', [
      qInput,
      el('label', 'rq-dl', ['من', fromInput]),
      el('label', 'rq-dl', ['لـ', toInput]),
      refBtn, addBtn, dateMsg
    ]);

    var wrap = el('div', 'rq-wrap', [
      el('div', 'rq-head', [
        el('div', '', [
          el('h2', 'rq-title', TITLE),
          el('p', 'rq-sub', 'سجل واحد لكل طلب أو أمر بين محمد والنظام — نصه وتاريخه ومصدره وحالته ومين مسؤوله. كل تغيير بينحفظ في سجل أحداث ملحق بالطلب، فمفيش كلام يضيع.')
        ]),
        kpis
      ]),
      filters,
      listBox
    ]);
    main.replaceChildren(wrap);

    var dead = false;
    pageRequestsReg._reload = function () { load(true); };
    var poll = setInterval(function () {
      if (!document.body.contains(main)) { clearInterval(poll); return; }
      load(true, true);
    }, 45000);

    function pickStatus(st) {
      F.status = (F.status === st) ? '' : st;
      load();
    }

    function load(quiet, isPoll) {
      var qs = [];
      if (F.status) qs.push('status=' + encodeURIComponent(F.status));
      if (F.q) qs.push('q=' + encodeURIComponent(F.q));
      if (F.from) qs.push('from=' + encodeURIComponent(F.from));
      if (F.to) qs.push('to=' + encodeURIComponent(F.to));
      if (!quiet) listBox.replaceChildren(el('div', 'rq-empty', 'بيتم التحميل…'));
      callApi('?' + qs.join('&')).then(function (d) {
        if (dead || !document.body.contains(listBox)) return;
        var counts = (d && d.counts) || {};
        kpis.replaceChildren.apply(kpis, STATUS_ORDER.map(function (st) {
          return kpi(st, counts[st] || 0, F.status === st, pickStatus);
        }));
        var items = (d && d.items) || [];
        if (!items.length) {
          listBox.replaceChildren(el('div', 'rq-empty', isFiltered() ? 'لا طلبات مطابقة للفلتر.' : 'لا طلبات مسجلة بعد. يُسجَّل أول طلب من زر «+ طلب جديد».'));
          return;
        }
        listBox.replaceChildren.apply(listBox, items.map(rowEl));
      }).catch(function (e) {
        if (dead || !document.body.contains(listBox)) return;
        if (isPoll) return;
        var box = el('div', 'rq-err', [
          el('div', '', 'تعذّر تحميل الطلبات: ' + (e && e.message ? e.message : 'خطأ غير معروف')),
          el('button', { class: 'btn sm', type: 'button' }, 'حاول مرة أخرى')
        ]);
        box.querySelector('button').addEventListener('click', function () { load(); });
        listBox.replaceChildren(box);
      });
    }
    function isFiltered() { return !!(F.status || F.q || F.from || F.to); }

    function rowEl(it) {
      var r = el('button', 'rq-row', [
        el('span', 'rq-ref', it.ref || ('#' + it.id)),
        stBadge(it.status),
        el('span', 'rq-name', it.title || ''),
        srcBadge(it.source),
        it.owner_label ? el('span', 'rq-own', 'المسؤول: ' + it.owner_label) : null,
        el('span', 'rq-time', relTime(it.updated_at || it.created_at))
      ]);
      r.type = 'button';
      r.addEventListener('click', function () { openDetail(it.id); });
      return r;
    }

    load();
  }

  /* ------------------------------ بانل التفاصيل ------------------------------ */
  function overlay(kids, onClose) {
    var ov = el('div', 'rq-ovl');
    var panel = el('div', 'rq-panel', kids);
    ov.append(panel);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    function close() { ov.remove(); document.removeEventListener('keydown', onKey); if (onClose) onClose(); }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    document.body.append(ov);
    return { ov: ov, panel: panel, close: close };
  }

  function openDetail(id) {
    var h = overlay(el('div', 'rq-empty', 'بيتم التحميل…'));
    callApi('/' + id).then(function (d) {
      var it = d && d.item;
      if (!it) { h.panel.replaceChildren(el('div', 'rq-empty', 'الطلب غير موجود.')); return; }
      renderDetail(h, it, (d && d.events) || []);
    }).catch(function (e) {
      h.panel.replaceChildren(el('div', 'rq-err', el('div', '', 'تعذّر التحميل: ' + (e && e.message ? e.message : ''))));
    });
  }

  function renderDetail(h, it, events) {
    var stBtns = STATUS_ORDER.map(function (st) {
      var b = el('button', 'rq-stbtn' + (it.status === st ? ' on' : ''), STATUSES[st].label);
      b.type = 'button';
      b.addEventListener('click', function () {
        if (it.status === st) return;
        setBusy(true);
        callApi('/' + it.id, { method: 'PUT', body: { status: st } }).then(function (d) {
          toastMsg('الحالة بقت «' + STATUSES[st].label + '»');
          it = (d && d.item) || it;
          renderDetail(h, it, (d && d.events) || events);
          refreshList();
        }).catch(function (e) { setBusy(false); toastMsg(e && e.message ? e.message : 'ماتحفظش', true); });
      });
      return b;
    });

    var noteInput = el('textarea');
    noteInput.placeholder = 'ضيف ملاحظة أو مستجد على الطلب…';
    var noteBtn = el('button', { class: 'btn sm', type: 'button' }, 'حفظ الملاحظة');
    noteBtn.addEventListener('click', function () {
      var t = noteInput.value.trim();
      if (!t) return;
      setBusy(true);
      callApi('/' + it.id, { method: 'PUT', body: { note: t } }).then(function (d) {
        toastMsg('الملاحظة اتحفظت');
        it = (d && d.item) || it;
        renderDetail(h, it, (d && d.events) || events);
        refreshList();
      }).catch(function (e) { setBusy(false); toastMsg(e && e.message ? e.message : 'ماتحفظش', true); });
    });

    function setBusy(b) {
      stBtns.concat([noteBtn]).forEach(function (x) { x.disabled = b; x.style.opacity = b ? .55 : 1; });
    }

    var evBox = el('div', 'rq-ev');
    if (!events.length) evBox.append(el('div', 'rq-ev-it', 'لا أحداث مسجلة بعد.'));
    events.forEach(function (ev) {
      var txt;
      if (ev.kind === 'created') txt = ['اتسجل الطلب', ev.actor ? ' بواسطة ' + ev.actor : ''];
      else if (ev.kind === 'status') txt = ['الحالة: ', el('b', '', (STATUSES[ev.from_status] || {}).label || ev.from_status || '—'), ' ← ', el('b', '', (STATUSES[ev.to_status] || {}).label || ev.to_status || '—'), ev.actor ? ' (' + ev.actor + ')' : ''];
      else if (ev.kind === 'owner') txt = ['المسؤول بقى ', el('b', '', ev.note || '—'), ev.actor ? ' (' + ev.actor + ')' : ''];
      else txt = [el('b', '', ev.actor ? ev.actor + ': ' : ''), ev.note || ''];
      evBox.append(el('div', 'rq-ev-it', [el('span', '', absTime(ev.at) + ' — ')].concat(txt)));
    });

    function planBlock(it2) {
      var lines = (it2 && it2.plan) || [];
      if (!lines.length) return null;
      var items = lines.map(function (s, i) {
        var cb = el('input'); cb.type = 'checkbox'; cb.checked = !!s.done;
        cb.addEventListener('change', function () {
          var next = lines.map(function (x, j) { return { text: x.text, done: j === i ? cb.checked : !!x.done }; });
          setBusy(true);
          callApi('/' + it2.id, { method: 'PUT', body: { plan_lines: next } }).then(function (d) {
            it = (d && d.item) || it;
            renderDetail(h, it, (d && d.events) || events);
            refreshList();
          }).catch(function (e) { cb.checked = !cb.checked; setBusy(false); toastMsg(e && e.message ? e.message : 'ماتحفظش', true); });
        });
        var row = el('label', 'rq-plan-it', [cb, el('span', '', (i + 1) + '. ' + s.text)]);
        row.style.display = 'flex'; row.style.gap = '8px'; row.style.alignItems = 'flex-start'; row.style.padding = '3px 0';
        if (s.done) row.style.opacity = .6;
        if (it2.current_no === i + 1) row.style.fontWeight = '700';
        return row;
      });
      var head = 'الخطة (' + (it2.plan_done || 0) + '/' + (it2.plan_total || 0) + ')' + (it2.current_step ? ' — الخطوة الحالية: ' + it2.current_step : ' — خلصت');
      return el('div', '', [el('div', 'rq-sub', head), el('div', 'rq-plan', items)]);
    }

    h.panel.replaceChildren(
      el('div', 'rq-meta', [
        el('span', 'rq-ref', it.ref || ('#' + it.id)),
        stBadge(it.status),
        srcBadge(it.source),
        it.owner_label ? el('span', 'rq-own', 'المسؤول: ' + it.owner_label) : null,
        el('span', 'rq-time', 'اتسجل ' + absTime(it.created_at)),
        it.done_at ? el('span', 'rq-time', 'خلص ' + absTime(it.done_at)) : null
      ]),
      el('h3', 'rq-p-title', it.title || ''),
      it.details ? el('div', 'rq-details', it.details) : null,
      planBlock(it),
      el('div', '', [el('div', 'rq-sub', 'تغيير الحالة:'), el('div', 'rq-acts', stBtns)]),
      el('div', '', [el('div', 'rq-sub', 'سجل الأحداث:'), evBox]),
      el('div', 'rq-form', [noteInput, el('div', 'rq-acts', [noteBtn, el('button', { class: 'btn sm', type: 'button', onclick: function () { h.close(); } }, 'قفل')])])
    );
  }

  function refreshList() {
    try { if (typeof pageRequestsReg._reload === 'function') pageRequestsReg._reload(); } catch (e) { }
  }

  /* ------------------------------ فورم طلب جديد ------------------------------ */
  function openForm() {
    var titleInput = el('textarea');
    titleInput.placeholder = 'نص الطلب زي ما اتقال…';
    var detInput = el('textarea');
    detInput.placeholder = 'تفاصيل إضافية (اختياري)…';
    var srcSel = el('select', '', Object.keys(SOURCES).map(function (k) {
      var o = el('option', '', SOURCES[k].label); o.value = k; return o;
    }));
    var ownInput = el('input');
    ownInput.placeholder = 'المسؤول (اختياري) — مثال: النظام، محمد، وكيل النشر';
    var stSel = el('select', '', STATUS_ORDER.map(function (k) {
      var o = el('option', '', STATUSES[k].label); o.value = k; return o;
    }));
    var planInput = el('textarea');
    planInput.placeholder = 'خطة الطلب — خطوة في كل سطر';
    var saveBtn = el('button', { class: 'btn gold sm', type: 'button' }, 'سجّل الطلب');
    var h = overlay([
      el('h3', 'rq-p-title', 'طلب جديد'),
      el('div', 'rq-form', [
        el('label', '', ['نص الطلب *', titleInput]),
        el('label', '', ['التفاصيل', detInput]),
        el('label', '', ['المصدر', srcSel]),
        el('label', '', ['المسؤول', ownInput]),
        el('label', '', ['الحالة', stSel]),
        el('label', '', ['الخطة (خطوة في كل سطر)', planInput]),
        el('div', 'rq-acts', [saveBtn, el('button', { class: 'btn sm', type: 'button', onclick: function () { h.close(); } }, 'إلغاء')])
      ])
    ]);
    saveBtn.addEventListener('click', function () {
      var t = titleInput.value.trim();
      if (!t) { toastMsg('اكتب نص الطلب الأول', true); titleInput.focus(); return; }
      saveBtn.disabled = true;
      callApi('', { method: 'POST', body: { title: t, details: detInput.value.trim(), source: srcSel.value, owner_label: ownInput.value.trim(), status: stSel.value, plan_lines: planInput.value.split('\n').map(function (x) { return { text: x.trim(), done: false }; }) } }).then(function (d) {
        toastMsg('اتسجل برقم ' + ((d && d.item && d.item.ref) || ''));
        h.close();
        refreshList();
      }).catch(function (e) { saveBtn.disabled = false; toastMsg(e && e.message ? e.message : 'ماتحفظش', true); });
    });
    titleInput.focus();
  }

  /* ------------------------------ لينك القايمة ------------------------------ */
  function navLink() {
    var a = document.createElement('a');
    a.href = '#/requests';
    a.className = 'rq-nav';
    a.title = NAV_LABEL;
    a.setAttribute('aria-label', NAV_LABEL);
    a.textContent = NAV_LABEL;
    if ((location.hash || '').indexOf('#/requests') === 0) a.classList.add('on');
    return a;
  }
  function ensureNav() {
    if (typeof S !== 'undefined' && S && S.meta && S.meta.user && S.meta.user.role === 'reviewer') return;   // reviewer: قراءة فقط
    if (!canSee()) return;
    var side = document.querySelector('.side');
    if (!side) return;
    var cur = side.querySelector('a[href="#/requests"]');
    if (cur) { cur.classList.toggle('on', (location.hash || '').indexOf('#/requests') === 0); return; }
    var host = document.createElement('div');
    host.className = 'grp';
    host.append(navLink());
    var aihq = side.querySelector('a[href="#/aihq"]');
    if (aihq && aihq.parentNode && aihq.parentNode.parentNode) aihq.parentNode.parentNode.insertBefore(host, aihq.parentNode);
    else {
      var anchor = side.querySelector('.grp.acc') || side.querySelector('.user');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(host, anchor);
      else side.append(host);
    }
  }
  var raf = 0;
  function ensureNavSoon() {
    if (raf) return;
    raf = requestAnimationFrame(function () { raf = 0; try { ensureNav(); } catch (e) { } });
  }
  try {
    new MutationObserver(ensureNavSoon).observe(document.body || document.documentElement, { childList: true, subtree: true });
  } catch (e) { }
  window.addEventListener('hashchange', ensureNavSoon);

  window.pageRequestsReg = pageRequestsReg;
})();
