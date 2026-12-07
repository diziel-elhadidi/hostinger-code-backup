/* ==========================================================================
   hqview.js — شاشة المقر (v2 — الشكل المعتمد hq-final-412)
   صفحة جوه تطبيق الستاف على المسار #/hq

   البيانات: /api/aihq/hq (جلسة أدمن — نفس تسجيل دخول وصلاحيات الستاف).
   الأرقام كلها محسوبة من الداتا الحقيقية: ٢٦١ مهمة + سجل الوكلاء.
   التركيب: سطر <script> في /staff/ + سطر في الراوتر بـ app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageHQ) return;

  var API = '/api/aihq/hq';
  var TEAL = 'var(--accent,#0E7C86)', TEAL_SOFT = 'var(--tint2,#E6F3F4)', INK = 'var(--ink,#15242B)', MUT = 'var(--hint,#6B7C85)', LINE = 'var(--line,#E4E8EB)', BG = 'transparent';

  var MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
  function arDate(v) {
    if (!v) return '—';
    var d = null, s = String(v);
    var m = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)/i.exec(s);
    if (m) {
      var mo = MONTHS[m[1].toLowerCase()];
      if (mo != null) {
        var hh = parseInt(m[4], 10) % 12; if (/pm/i.test(m[7])) hh += 12;
        d = new Date(parseInt(m[3], 10), mo, parseInt(m[2], 10), hh, parseInt(m[5], 10), parseInt(m[6], 10));
      }
    }
    if (!d) d = new Date(s);
    if (!d || isNaN(d)) return s;
    try {
      var day = new Intl.DateTimeFormat('ar-EG', { day: 'numeric' }).format(d);
      var mon = new Intl.DateTimeFormat('ar-EG', { month: 'long' }).format(d);
      var yr = new Intl.DateTimeFormat('ar-EG', { year: 'numeric' }).format(d);
      var tm = new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit', hour12: true }).format(d);
      return day + ' ' + mon + ' ' + yr + ' · ' + tm;
    } catch (e) { return d.toISOString().slice(0, 16).replace('T', ' '); }
  }
  function tsOf(v) {
    if (!v) return 0;
    var s = String(v);
    var m = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4}),?\s*(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)/i.exec(s);
    if (m) {
      var mo = MONTHS[m[1].toLowerCase()];
      if (mo != null) {
        var hh = parseInt(m[4], 10) % 12; if (/pm/i.test(m[7])) hh += 12;
        return new Date(parseInt(m[3], 10), mo, parseInt(m[2], 10), hh, parseInt(m[5], 10), parseInt(m[6], 10)).getTime();
      }
    }
    var d = new Date(s); return isNaN(d) ? 0 : d.getTime();
  }
  function pct(n, d) { return d ? Math.round((n / d) * 100) : 0; }
  /* تقدّم المهمة: ٤ مراحل × ٢٥٪ (طلب · خطة · خطوات · تحديث تاني) — المكتملة ١٠٠٪ والملغية ٠٪ */
  function progress(t) {
    if (String(t.status) === 'completed') return 100;
    if (String(t.status) === 'canceled') return 0;
    var p = 25;
    if (t.plan) p += 25;
    if (t.path && t.path.length) p += 25;
    if ((t.updates_total || 0) > 1) p += 25;
    return p;
  }

  function el(tag, css, txt) { var d = document.createElement(tag); if (css) d.style.cssText = css; if (txt != null) d.textContent = txt; return d; }
  function card(css) { var n = el('div', 'background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:16px;padding:14px 15px;' + (css || '')); n.className = 'hq-card'; return n; }
  function bar(p, color) {
    var w = el('div', 'height:6px;border-radius:99px;background:#E3E7EA;overflow:hidden;flex:1');
    var i = el('i', 'display:block;height:100%;width:' + p + '%;background:' + (color || TEAL) + ';border-radius:99px');
    w.appendChild(i); return w;
  }
  function chip(txt, kind) {
    var bg = kind === 'wait' ? '#F0F2F4' : TEAL_SOFT, fg = kind === 'wait' ? MUT : TEAL;
    return el('span', 'display:inline-block;background:' + bg + ';color:' + fg + ';border-radius:99px;padding:2px 10px;font-size:11.5px;font-weight:700;white-space:nowrap', txt);
  }
  function secHead(title, count) {
    var h = el('div', 'display:flex;align-items:center;gap:10px;margin:16px 2px 8px');
    h.appendChild(el('div', 'font-size:13.5px;font-weight:800;color:' + INK, title));
    var ln = el('div', 'flex:1;height:1px;background:#D8DDE1'); h.appendChild(ln);
    h.appendChild(el('div', 'font-size:12.5px;color:' + MUT, String(count)));
    return h;
  }
  function iconSvg(paths, color) {
    var s = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="' + (color || TEAL) + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">';
    paths.forEach(function (p) { s += '<path d="' + p + '"/>'; });
    return s + '</svg>';
  }
  var IC = {
    bag: ['M6 8h12v11H6z', 'M9 8V6a3 3 0 0 1 6 0v2'],
    screen: ['M3 5h18v11H3z', 'M9 20h6', 'M12 16v4'],
    chart: ['M4 19V9', 'M10 19V5', 'M16 19v-7', 'M2 21h20'],
    up: ['M12 20V6', 'M6 12l6-6 6 6'],
    search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.3-4.3'],
    home: ['M4 11l8-7 8 7', 'M6 10v10h12V10'],
    list: ['M9 6h11', 'M9 12h11', 'M9 18h11', 'M4 6h.01', 'M4 12h.01', 'M4 18h.01'],
    users: ['M16 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2', 'M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7', 'M21 20v-2a4 4 0 0 0-3-3.9'],
    user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8', 'M5 21v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1']
  };

  async function pageHQ(main) {
    document.title = 'المقر';
    main.innerHTML = '';
    var wrap = el('div', 'max-width:none;width:100%;margin:0;padding:2px 0 8px;background:' + BG + ';color:' + INK); wrap.className = 'hq-wrap';
    main.appendChild(wrap);

    var r, d;
    try { r = await fetch(API, { credentials: 'same-origin', headers: { accept: 'application/json' } }); }
    catch (e) { wrap.appendChild(el('p', 'padding:16px;color:' + MUT, 'تعذّر الاتصال بالسيرفر.')); return; }
    if (r.status === 401 || r.status === 403) { wrap.appendChild(el('p', 'padding:16px;color:' + MUT, 'شاشة المقر للأدمن بس.')); return; }
    if (!r.ok) { wrap.appendChild(el('p', 'padding:16px;color:' + MUT, 'خطأ في التحميل (' + r.status + ').')); return; }
    d = await r.json();

    var agents = d.agents || [];
    var tf = d.tasks || {};
    var tasks = tf.tasks || [];
    var cnt = tf.counts || {};
    var total = tf.count || tasks.length;
    var done = cnt.completed || 0;
    var openN = cnt.open || 0;
    var editedN = tasks.filter(function (t) { return t.edited; }).length;
    var overall = pct(done, total);
    var newest = tasks.reduce(function (m, t) { var v = tsOf(t.last_update); return v > m ? v : m; }, 0);

    /* ---------- الهيدر ---------- */
    var head = el('div', 'display:flex;align-items:center;gap:10px;padding:6px 4px 14px');
    var left = el('div', 'display:flex;align-items:center;gap:10px;flex:1');
    left.innerHTML = '<span class="hq-mark" aria-hidden="true"></span>';
    var ttl = el('div');
    ttl.appendChild(el('div', 'font-size:19px;font-weight:900;line-height:1.3', 'المقر'));
    ttl.appendChild(el('div', 'font-size:11.5px;color:' + MUT, 'تطبيق الستاف · ديزل'));
    left.appendChild(ttl);
    head.appendChild(left);
    var live = el('span', 'display:inline-flex;align-items:center;gap:6px;background:' + TEAL_SOFT + ';color:' + TEAL + ';border-radius:99px;padding:5px 12px;font-size:12.5px;font-weight:700');
    live.innerHTML = 'مباشر <span style="width:7px;height:7px;border-radius:50%;background:' + TEAL + ';display:block"></span>';
    head.appendChild(live);
    /* هيدر الصفحة (المقر + مباشر) اتشال من /hq — سايبين شريط التطبيق العلوي بس */
    (function () {
      function hideBanner() {
        try {
          var all = [].slice.call(document.querySelectorAll('div,a,section,header,aside'));
          var best = null;
          all.forEach(function (e) {
            if (/أسعار شرائح النقل البري/.test(e.textContent || '')) { if (!best || e.contains(best) === false) best = e; }
          });
          if (!best) return false;
          var p = best;
          while (p.parentElement && p.parentElement !== document.body && (p.parentElement.textContent || '').trim().length <= (best.textContent || '').trim().length + 80) p = p.parentElement;
          p.style.display = 'none';
          return true;
        } catch (err) { console.error('banner hide', err && err.message); return false; }
      }
      hideBanner();
      setTimeout(hideBanner, 600); setTimeout(hideBanner, 1600); setTimeout(hideBanner, 3200);
    })();
    wrap.appendChild(deptSection(d.org || [], d.tasks || {}));   /* كروت الأقسام أول حاجة تحت الهيدر */
    var __keep = wrap.children.length;   /* كل حاجة بعد النقطة دي بتتشال من /hq */

    /* اتشال بلوك إنجاز الفريق القديم (57% · 261 · 148 · 254) — مصدره proj_tasks ومش نفس حساب نسبة المشروع (dev_plan + tasks) */

    /* ---------- الوكلاء ---------- */
    var asg = null;
    try {
      var ra = await fetch('/api/aihq/assignment', { credentials: 'same-origin', headers: { accept: 'application/json' } });
      if (ra.ok) asg = await ra.json();
    } catch (e) { asg = null; }
    var roster = null;
    try {
      var rr = await fetch('/agents-roster.json', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } });
      if (rr.ok) roster = await rr.json();
    } catch (e) { roster = null; }

    var byId = {};
    tasks.forEach(function (t) { byId[t.id] = t; });
    var rowsBy = {}, assignedIds = {};
    if (asg && Array.isArray(asg.tasks)) {
      asg.tasks.forEach(function (a) {
        var t = byId[a.task_id]; if (!t) return;
        assignedIds[a.task_id] = 1;
        var k = a.agent || 'غير مسند';
        if (!rowsBy[k]) rowsBy[k] = { name: k, total: 0, done: 0, last: 0 };
        rowsBy[k].total++;
        if (String(t.status) === 'completed') rowsBy[k].done++;
        var tv = tsOf(t.last_update); if (tv > rowsBy[k].last) rowsBy[k].last = tv;
      });
    }
    var rows = Object.keys(rowsBy).filter(function (k) { return k !== 'غير مسند'; }).map(function (k) { return rowsBy[k]; }).sort(function (a, b) { return b.total - a.total; });
    var unassignedN = (asg && asg.meta && typeof asg.meta.unassigned === 'number') ? asg.meta.unassigned : tasks.filter(function (t) { return !assignedIds[t.id]; }).length;

    /* كارت وكيل: الاسم · القسم · الوظيفة · كام مهمة · نسبة الإنجاز */
    function agentCard(o) {
      var c = card('margin-bottom:10px');
      var top = el('div', 'display:flex;align-items:center;gap:10px');
      var ico = el('div', 'width:34px;height:34px;border-radius:10px;background:' + TEAL_SOFT + ';display:flex;align-items:center;justify-content:center;flex-shrink:0');
      ico.innerHTML = iconSvg(o.icon || IC.user);
      top.appendChild(ico);
      var mid = el('div', 'flex:1;min-width:0');
      mid.appendChild(el('div', 'font-size:14.5px;font-weight:900;line-height:1.4', o.name));
      var l2 = [o.dept, o.role].filter(Boolean).join(' · ');
      if (l2) mid.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-top:2px', l2));
      mid.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-top:2px', o.tasksN == null ? 'مفيش مهام مسندة' : o.tasksN + ' مهمة'));
      top.appendChild(mid);
      if (o.pct != null) top.appendChild(el('div', 'font-size:15px;font-weight:900;color:' + TEAL, o.pct + '٪'));
      c.appendChild(top);
      if (o.pct != null) { var br = el('div', 'display:flex;align-items:center;gap:8px;margin-top:10px'); br.appendChild(bar(o.pct)); c.appendChild(br); }
      return c;
    }

    var seenScope = {};
    var ordered = [];
    ((roster && roster.agents) || []).forEach(function (a) {
      seenScope[a.scope] = 1;
      var r = rowsBy[a.scope] || { total: 0, done: 0 };
      ordered.push({ info: a, total: r.total, done: r.done });
    });
    rows.forEach(function (r) { if (!seenScope[r.name]) ordered.push({ info: { scope: r.name }, total: r.total, done: r.done }); });
    ordered.sort(function (a, b) { return b.total - a.total; });

    wrap.appendChild(secHead('الوكلاء', ordered.length));
    wrap.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin:-2px 2px 8px', 'غير مسند: ' + unassignedN + ' مهمة'));

    /* ---------- كارت سند (أول القايمة) ---------- */
    (function () {
      var awaitingN = tasks.filter(function (t) { return String(t.status) === 'open' && t.edited; }).length;
      var c = card('margin-bottom:10px;border-color:' + TEAL + ';box-shadow:0 2px 10px rgba(14,124,134,.10)');
      var top = el('div', 'display:flex;align-items:center;gap:10px');
      var ico = el('div', 'width:40px;height:40px;border-radius:12px;background:' + TEAL + ';display:flex;align-items:center;justify-content:center;flex-shrink:0');
      ico.innerHTML = iconSvg(IC.user, '#fff');
      top.appendChild(ico);
      var mid = el('div', 'flex:1;min-width:0');
      mid.appendChild(el('div', 'font-size:16px;font-weight:900;line-height:1.35', 'سند'));
      mid.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-top:2px', 'الشبكة العنكبوتية للنقل البري (ديزل) · اتفعّل ٢٢ نوفمبر ٢٠٢٦'));
      mid.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-top:2px', 'الإدارة العليا · مسؤول عن الفريق كله والـ٢٤ وكيل'));
      top.appendChild(mid);
      c.appendChild(top);
      var ft = el('div', 'display:flex;align-items:center;gap:8px;margin-top:10px;font-size:11.5px;color:' + MUT);
      /* أرقام proj_tasks اتشالت — المصدر الرسمي dev_plan + tasks (نسبة المشروع فوق) */
      ft.appendChild(el('div', 'flex:1;text-align:left', 'آخر نشاط ' + (newest ? arDate(new Date(newest).toISOString()) : '—')));
      c.appendChild(ft);
      wrap.appendChild(c);
    })();

    /* ---------- حاتم (المدير التنفيذي) ---------- */
    (function () {
      var ex = agents.filter(function (a) { return a.id === 'ceo'; })[0] || null;
      wrap.appendChild(agentCard({ name: (ex && ex.name) || 'حاتم', dept: 'الإدارة', role: 'المدير التنفيذي', tasksN: null, pct: null, icon: IC.bag }));
    })();

    /* ---------- الوكيل بكارته: الاسم · القسم · الوظيفة · عدد المهام · النسبة ---------- */
    ordered.forEach(function (o, i) {
      var a = o.info || {};
      wrap.appendChild(agentCard({
        name: a.name || a.scope || '—',
        dept: a.dept || '',
        role: a.role || '',
        tasksN: null,
        pct: null,
        icon: IC[['screen', 'chart', 'up', 'search', 'bag'][i % 5]]
      }));
    });

    /* ---------- المهام المفتوحة ---------- */
    var openTasks = tasks.filter(function (t) { return String(t.status) === 'open'; })
      .sort(function (a, b) { return tsOf(b.last_update) - tsOf(a.last_update); });
    wrap.appendChild(secHead('المهام المفتوحة', openTasks.length));
    var listBox = el('div'); wrap.appendChild(listBox);
    var state = { tab: 'open' };

    function drawList() {
      listBox.innerHTML = '';
      var rows = state.tab === 'open' ? openTasks
        : state.tab === 'done' ? tasks.filter(function (t) { return String(t.status) === 'completed'; })
        : state.tab === 'edited' ? tasks.filter(function (t) { return t.edited; })
        : tasks;
      rows.slice(0, 60).forEach(function (t) {
        var p = progress(t);
        var c = card('margin-bottom:10px');
        var top = el('div', 'display:flex;align-items:flex-start;gap:8px');
        var ch = el('div', 'flex-shrink:0;padding-top:2px');
        ch.appendChild(chip(String(t.status) === 'completed' ? 'خلصت' : String(t.status) === 'canceled' ? 'ملغية' : (t.edited ? 'مستنية موافقة' : 'شغالة'), String(t.status) === 'open' && !t.edited ? '' : 'wait'));
        top.appendChild(ch);
        top.appendChild(el('div', 'flex:1;font-size:14px;font-weight:800;line-height:1.5;text-align:right', t.title_withheld ? 'محجوب' : (t.title || '—')));
        c.appendChild(top);
        var prow = el('div', 'display:flex;align-items:center;gap:8px;margin-top:10px');
        prow.appendChild(el('div', 'font-size:12.5px;font-weight:800;color:' + TEAL, p + '٪'));
        prow.appendChild(bar(p));
        var steps = (t.path && t.path.length) || 0;
        prow.appendChild(el('div', 'font-size:11.5px;color:' + MUT, steps + ' من ٤'));
        c.appendChild(prow);
        var frow = el('div', 'display:flex;align-items:center;gap:8px;margin-top:8px;font-size:11.5px;color:' + MUT);
        frow.appendChild(el('div', 'flex:1', 'آخر تحديث ' + arDate(t.last_update)));
        frow.appendChild(el('div', null, (t.assigned_agents || []).join('، ') || '—'));
        c.appendChild(frow);
        listBox.appendChild(c);
      });
      if (!rows.length) listBox.appendChild(el('div', 'text-align:center;color:' + MUT + ';padding:14px', 'مفيش مهام.'));
    }
    drawList();

    while (wrap.children.length > __keep) wrap.removeChild(wrap.lastChild);   /* /hq = نسبة المشروع + القرارات + الأقسام بس */
    /* ---------- التاب بار ---------- */
  function deptSection(org, dtasks) {
  var DEPTS = [
    { id: 'ops', name: 'التشغيل', owner: 'وكيل الأسطول + خدمة العملاء' },
    { id: 'sales', name: 'المبيعات', owner: 'مازن (وكيل المبيعات)' },
    { id: 'acc', name: 'الحسابات', owner: 'رامي (وكيل الحسابات)' },
    { id: 'maint', name: 'الصيانة', owner: 'وكيل الأسطول' },
    { id: 'sec', name: 'الأمن والتدقيق', owner: 'المراجع المستقل' },
    { id: 'it', name: 'التقنية', owner: 'مستكشف التحسينات + الديبلوي + مراقب النظام' },
    { id: 'mkt', name: 'التسويق', owner: 'مراقب التسويق + التصميم + جوجل بلاي' },
    { id: 'exec', name: 'الإدارة', owner: 'حاتم (قيادة الفريق)' }
  ];
  var ROLE2DEPT = { 'سيلز': 'sales', 'محاسب': 'acc', 'أوبريشن': 'ops', 'إدارة': 'exec' };
  var NAMES = {}; DEPTS.forEach(function (x) { NAMES[x.id] = x.name; });
  var PERIODS = [['day', 'يوم', 1], ['week', 'أسبوع', 7], ['month', 'شهر', 30], ['year', 'سنة', 365]];
  var st = { period: 'week' };
  var ALL = [];
  function ms(s) { var t = Date.parse(String(s || '').replace(' ', 'T')); return isNaN(t) ? 0 : t; }
  function isDone(s) { return /^(منفذ|منفذة|مكتملة)$/.test(String(s || '')); }
  var outer = el('div', 'display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap;justify-content:center;width:100%');
  outer.id = 'hq-root';
  if (!document.getElementById('hq-css')) {
    var hqCss = document.createElement('style'); hqCss.id = 'hq-css';
    hqCss.textContent = 'body:has(#hq-root) #asst-fab{display:none!important}'
      + 'body:has(#hq-root){overflow:hidden!important}'
      + 'html:has(#hq-root){overflow:hidden!important}'
      + '#hq-root .hq-card div[style*="display:flex"]{flex-wrap:wrap!important}'
      + '#hq-root .hq-card div{overflow-wrap:break-word}'
      + '#hq-root .hq-card div[style*="font-size:10.5px"]{font-size:12px!important}'
      + '#hq-root .hq-card div[style*="font-size:11px"]{font-size:12.5px!important}'
      + '#hq-root .hq-card div[style*="font-size:11.5px"]{font-size:13.5px!important}'
      + '#hq-root .hq-card div[style*="font-size:12.5px"]{font-size:14.5px!important}'
      + '#hq-root .hq-card div[style*="font-size:13px"]{font-size:15px!important}'
      + '#hq-root .hq-card div[style*="font-size:15px"]{font-size:18px!important}'
      + '#hq-root .hq-card div[style*="font-size:19px"]{font-size:22px!important}'
      + '#hq-root .hq-card div[style*="font-size:22px"]{font-size:32px!important}';
    document.head.appendChild(hqCss);
  }
  var mainCol = el('div', 'flex:1 1 420px;min-width:0;max-width:1500px;margin:0 auto;display:grid;gap:14px;order:1;width:100%');
  var rail = el('div', 'flex:0 0 210px;max-width:210px;display:grid;gap:6px;order:2');
  outer.appendChild(mainCol);   /* شريط المستشارين اتشال من /hq — آراؤهم جوه بلوك القرارات */
  if (window.innerWidth < 1100) { mainCol.style.flex = '1 1 auto'; mainCol.style.minWidth = '0'; rail.style.flex = '0 0 84px'; rail.style.maxWidth = '84px'; rail.style.width = '84px'; }
  var box = mainCol;
  var decBox = el('div', 'display:grid;gap:8px');
  box.appendChild(decBox);
  var advBox = rail;
  var PROJ = null;   /* نسبة المشروع بتظهر جوه هيدر بلوك الأقسام مش كبلوك لوحده */
  var ADVS = [], WARNINGS = [], OPINIONS = [];
  fetch('/api/aihq/hq', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    var p = d && d.project; if (!p) { console.error('project pct مش موجود في الرد'); return; }
    PROJ = p; render();
  }).catch(function (e) { console.error('project ui', e && e.message); });
  var SHORT = { 'ADV-01': 'تطوير الأعمال', 'FIN-01': 'المالي والتدقيق', 'LAW-01': 'قانوني دولي', 'LAW-02': 'قانوني مدني', 'SEC-01': 'أمن سيبراني', 'AUD-01': 'المدقق' };
  fetch('/api/aihq/hq', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    var ad = (d && d.advisors) || []; if (!ad.length) return;
    if (!rail.parentNode) return;   /* الشريط مش معروض على /hq */
    rail.appendChild(el('div', 'font-weight:900;font-size:12.5px;color:' + MUT + ';margin-bottom:2px', 'المستشارين'));
    ad.forEach(function (x) {
      var has = !!x.last_warning;
      var narrow = window.innerWidth < 1100;
      var row = el('div', 'display:flex;align-items:center;justify-content:center;gap:5px;padding:6px 4px;border:1px solid ' + LINE + ';border-radius:10px;cursor:pointer;background:var(--card,#fff)');
      row.appendChild(el('div', 'width:20px;height:20px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:900;background:var(--raised,#33373B);color:' + TEAL + ';flex:0 0 20px', String(x.code || '?').slice(0, 1)));
      if (!narrow) row.appendChild(el('div', 'flex:1;min-width:0;font-size:11.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', SHORT[x.code] || String(x.name || '')));
      row.appendChild(el('div', 'width:8px;height:8px;border-radius:50%;flex:0 0 8px;background:' + (has ? '#E2574C' : MUT)));
      row.onclick = function () {
        var ov = el('div', 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2000;display:flex;align-items:center;justify-content:center;padding:16px');
        var k = el('div', 'background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:16px;padding:16px;max-width:520px;width:100%;max-height:80vh;overflow:auto;text-align:start');
        k.appendChild(el('div', 'font-weight:900;font-size:15px;margin-bottom:2px', String(x.name || '')));
        k.appendChild(el('div', 'font-size:11px;color:' + MUT + ';margin-bottom:8px', String(x.code || '') + ' • مستشار — القرار النهائي لمحمد'));
        k.appendChild(el('div', 'font-size:12px;line-height:1.7;margin-bottom:10px', String(x.brief || '')));
        k.appendChild(el('div', 'font-weight:800;font-size:12.5px;color:' + (has ? '#E2574C' : MUT) + ';margin-bottom:4px', has ? ('تحذيرات مفتوحة: ' + (x.warnings || 0)) : 'مفيش تحذيرات لسه'));
        if (has) k.appendChild(el('div', 'font-size:12px;line-height:1.6', String(x.last_warning.text || '')));
        var close = el('div', 'margin-top:12px;text-align:center;padding:8px;border:1px solid ' + LINE + ';border-radius:10px;font-size:12px;font-weight:800;cursor:pointer', 'إغلاق');
        close.onclick = function () { ov.remove(); };
        ov.onclick = function (ev) { if (ev.target === ov) ov.remove(); };
        k.appendChild(close);
        ov.appendChild(k);
        document.body.appendChild(ov);
      };
      rail.appendChild(row);
    });
  }).catch(function (e) { console.error('advisors ui', e && e.message); });
  function loadNotifs() {
    Promise.all([
      fetch('/api/aihq/notifs', { cache: 'no-store' }).then(function (r) { return r.json(); }),
      fetch('/api/aihq/hq', { cache: 'no-store' }).then(function (r) { return r.json(); })
    ]).then(function (arr) {
      var d = arr[0] || {}, hq = arr[1] || {};
      var OWNER = 'EM-097';
      var mine = [];
      (hq.decisions || []).forEach(function (x) { if (String(x.status || '') === 'جديد') mine.push({ t: 'قرار مستني موافقتك: ' + String(x.text || ''), k: 'قرار' }); });
      var at = hq.all_tasks || [];
      at.forEach(function (t) { if (String(t.status || '') === 'بانتظار الاعتماد') mine.push({ t: 'موافقة معلقة: ' + String(t.title || t.code), k: 'موافقة' }); });
      at.forEach(function (t) { var st = String(t.status || ''); if (/^(منفذ|منفذة|مكتملة)$/.test(st)) return; var a = Date.parse(String(t.created_at || '').replace(' ', 'T')); if (a && (Date.now() - a) > 3 * 86400000) mine.push({ t: 'مهمة متأخرة: ' + String(t.title || t.code), k: 'متأخرة' }); });
      (hq.warnings || []).forEach(function (w) { if (String(w.status || '') !== 'مغلق') mine.push({ t: 'تحذير مستشار (' + String(w.advisor_code || '') + '): ' + String(w.text || ''), k: 'تحذير' }); });
      var agentNotifs = (d.notifications || []).filter(function (n) { return String(n.agent_code || '') !== OWNER; });
      var digests = {};
      var todayS = new Date().toISOString().slice(0, 10);
      agentNotifs.forEach(function (n) { if (String(n.type || '') === 'digest' && String(n.created_at || '').slice(0, 10) === todayS) digests[String(n.agent_code || '')] = 1; });
      var nAgents = Object.keys(digests).length;
      var mk = document.querySelector('.hq-mark'); if (!mk) { console.error('مش لاقي الهيدر'); return; }
      var headEl = mk.parentNode && mk.parentNode.parentNode; if (!headEl) return;
      var old = document.getElementById('dz-bell'); if (old) old.remove();
      var bell = el('div', 'position:relative;display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;border:1px solid ' + LINE + ';cursor:pointer;flex:0 0 34px');
      bell.id = 'dz-bell';
      bell.appendChild(el('div', 'font-size:15px;line-height:1', '🔔'));
      if (mine.length) bell.appendChild(el('div', 'position:absolute;top:-4px;left:-4px;min-width:16px;height:16px;border-radius:8px;background:#E2574C;color:#fff;font-size:9.5px;font-weight:900;display:flex;align-items:center;justify-content:center;padding:0 3px', String(mine.length)));
      bell.onclick = function () {
        var ov = el('div', 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:2000;display:flex;align-items:flex-start;justify-content:center;padding:40px 16px');
        var k = el('div', 'background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:16px;padding:14px;max-width:560px;width:100%;max-height:75vh;overflow:auto;text-align:start');
        k.appendChild(el('div', 'font-weight:900;font-size:14px;margin-bottom:8px', 'اللي يخصك — ' + mine.length + ' بند'));
        if (!mine.length) k.appendChild(el('div', 'font-size:12px;color:' + MUT, 'مفيش حاجة مستنياك.'));
        mine.slice(0, 40).forEach(function (x) {
          var row = el('div', 'padding:6px 8px;border:1px solid ' + LINE + ';border-radius:9px;margin:3px 0');
          row.appendChild(el('div', 'font-size:11.5px;font-weight:700;white-space:normal', x.t));
          row.appendChild(el('div', 'font-size:10px;color:' + MUT, x.k));
          k.appendChild(row);
        });
        k.appendChild(el('div', 'font-weight:900;font-size:12px;margin:12px 0 4px', 'الوكلاء'));
        k.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-bottom:6px', nAgents + ' وكيل استلموا ملخصهم الصبح'));
        var pa = (d.per_agent || []).filter(function (g) { return String(g.agent_code || '') !== OWNER; }).sort(function (x, y) { return (+y.unread || 0) - (+x.unread || 0); });
        if (pa.length) {
          k.appendChild(el('div', 'font-weight:900;font-size:12px;margin:6px 0 4px', 'مين قرأ ومين لأ'));
          pa.forEach(function (g) {
            var gr = el('div', 'display:flex;align-items:center;gap:8px;padding:4px 6px;border-bottom:1px solid ' + LINE);
            gr.appendChild(el('div', 'flex:1;font-size:11.5px;font-weight:700', String(g.agent_code || '')));
            gr.appendChild(el('div', 'font-size:10.5px;color:' + MUT, 'إجمالي ' + (+g.total || 0)));
            gr.appendChild(el('div', 'font-size:10.5px;font-weight:800;color:' + ((+g.unread || 0) ? '#E2574C' : '#2FA36B'), (+g.unread || 0) ? ('فاضل ' + g.unread) : 'قرأ الكل'));
            k.appendChild(gr);
          });
        }
        var cl = el('div', 'margin-top:10px;text-align:center;padding:8px;border:1px solid ' + LINE + ';border-radius:10px;font-size:12px;font-weight:800;cursor:pointer', 'إغلاق');
        cl.onclick = function () { ov.remove(); };
        k.appendChild(cl);
        ov.appendChild(k); document.body.appendChild(ov);
      };
      headEl.appendChild(bell);
    }).catch(function (e) { console.error('notifs ui', e && e.message); });
  }
  loadNotifs();
  var dailyBox = el('div', 'display:grid;gap:8px');   /* بلوك الفترات مش بيتعرض على /hq */
  var deptBox = el('div', 'display:grid;gap:14px');
  box.appendChild(deptBox);
  fetch('/api/aihq/hq', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
    var ds = (d && d.decisions) || []; if (!ds.length) return;
    ADVS = (d && d.advisors) || []; WARNINGS = (d && d.warnings) || []; OPINIONS = (d && d.opinions) || [];
    var st = (d && d.decision_stats) || { total: ds.length, open_n: 0, done_n: 0 };
    var c = card('cursor:pointer;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;min-height:280px;gap:10px');
    c.appendChild(el('div', 'font-weight:900;font-size:40px;color:' + INK + ';line-height:1.2', 'القرارات'));
    c.appendChild(el('div', 'font-size:15px;font-weight:800;color:' + TEAL, (+st.total || ds.length) + ' قرارات'));
    c.onclick = function () { showDecisions(ds, st); };
    decBox.appendChild(c);
  }).catch(function (e) { console.error('decisions ui', e && e.message); });

  var byDept = {};
  org.filter(function (e) { return String(e.role || '') !== 'advisor'; }).forEach(function (e) { var k = e.dept || ROLE2DEPT[e.role] || 'exec'; (byDept[k] = byDept[k] || []).push(e); });

  function overlay(title, build) {
    var ov = el('div', 'position:fixed;top:0;left:0;right:0;bottom:0;width:100vw;height:100vh;background:' + BG + ';z-index:2200;display:flex;align-items:center;justify-content:center;padding:14px');
    var k = el('div', 'background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:16px;padding:14px;max-width:620px;width:100%;max-height:88vh;overflow:auto;text-align:start');
    k.appendChild(el('div', 'font-weight:900;font-size:15px;margin-bottom:8px', title));
    build(k);
    var cl = el('div', 'margin-top:10px;text-align:center;padding:8px;border:1px solid ' + LINE + ';border-radius:10px;font-size:12px;font-weight:800;cursor:pointer', 'إغلاق');
    cl.onclick = function () { ov.remove(); };
    ov.onclick = function (ev) { if (ev.target === ov) ov.remove(); };
    k.appendChild(cl);
    ov.appendChild(k); document.body.appendChild(ov);
  }
  function showDecisions(ds, st) {
    overlay('حالة القرارات — إجمالي ' + (+st.total || ds.length) + ' • مفتوح ' + (+st.open_n || 0) + ' • مقفول ' + (+st.done_n || 0), function (k) {
      var _bar = el('div', 'display:flex;gap:8px;margin:0 0 10px;flex-wrap:wrap');
      var _b1 = el('a', 'flex:1;text-align:center;text-decoration:none;background:' + TEAL + ';color:#fff;border-radius:999px;padding:9px 12px;font-size:12.5px;font-weight:900', '+ قرار جديد'); _b1.href = '/decisions.html?new=1';
      var _b2 = el('a', 'flex:1;text-align:center;text-decoration:none;border:1px solid ' + TEAL + ';color:' + TEAL + ';border-radius:999px;padding:9px 12px;font-size:12.5px;font-weight:900', 'فتح صفحة القرارات'); _b2.href = '/decisions.html';
      _bar.appendChild(_b1); _bar.appendChild(_b2); k.appendChild(_bar);
      var groups = {};
      ds.forEach(function (x) { var dd = String(x.dept || '') || 'غير محال على قسم'; (groups[dd] = groups[dd] || []).push(x); });
      Object.keys(groups).sort().forEach(function (dd) {
        var arr = groups[dd], op = arr.filter(function (x) { return String(x.status || '') === 'جديد'; }).length, cl2 = arr.length - op;
        var head = el('div', 'display:flex;align-items:center;gap:8px;margin:10px 0 4px;padding:6px 8px;background:var(--brand-tint,#F2F7FA);border-radius:9px');
        head.appendChild(el('div', 'flex:1;font-size:12.5px;font-weight:900', dd));
        head.appendChild(el('div', 'font-size:11px;font-weight:800;color:' + TEAL, 'إجمالي ' + arr.length + ' • مفتوح ' + op + ' • مقفول ' + cl2));
        k.appendChild(head);
        arr.forEach(function (x) {
          var r = el('div', 'padding:5px 8px;border-bottom:1px solid ' + LINE);
          r.appendChild(el('div', 'font-size:11.5px;font-weight:700;white-space:normal', String(x.text || '')));
          r.appendChild(el('div', 'font-size:10px;color:' + MUT, String(x.status || '') + ' • ' + String(x.decided_by || '') + ' • ' + String(x.decided_at || '').slice(0, 10)));
          if (x.needs_analysis) r.appendChild(el('div', 'font-size:10.5px;font-weight:900;color:#ffb74d', 'مستني تحليل المستشارين'));
          if (x.to_ref || x.routing_reason) r.appendChild(el('div', 'font-size:10.5px;color:' + MUT, 'رايح لـ' + String(x.to_ref || '—') + (x.routing_reason ? (' — ' + String(x.routing_reason)) : '')));
          var ops = OPINIONS.filter(function (o) { return String(o.decision_id) === String(x.id); });
          var wrs = WARNINGS.filter(function (w) { return String(w.decision_id) === String(x.id); });
          if (ops.length || wrs.length) {
            var oline = el('div', 'font-size:10.5px;color:' + MUT + ';margin-top:2px;line-height:1.6;white-space:normal', 'آراء المستشارين: ' + ops.map(function (o) { return String(o.advisor_code || '') + ': ' + String(o.opinion || ''); }).join(' | ') + (wrs.length ? (' • تحذيرات: ' + wrs.map(function (w) { return String(w.advisor_code || '') + ': ' + String(w.text || ''); }).join(' | ')) : ''));
            r.appendChild(oline);
          } else {
            r.appendChild(el('div', 'font-size:10.5px;color:' + MUT + ';margin-top:2px', 'مفيش آراء مستشارين مسجلة — دوس على القرار تشوف المستشارين الستة'));
          }
          r.style.cursor = 'pointer'; r.onclick = function (ev) { ev.stopPropagation(); showDecision(x); };
          k.appendChild(r);
        });
      });
      if (!ds.length) k.appendChild(el('div', 'font-size:12px;color:' + MUT, 'مفيش قرارات.'));
    });
  }
  function hqPost(url, body) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) { var m = document.getElementById('grants-msg'); if (m) m.textContent = (j && (j.error || j.message)) || 'تعذّر'; return null; } return j; }); })
      .catch(function (e) { console.error('grants post', e && e.message); return null; });
  }
  function grantsModal(d) {
    overlay('صلاحيات المقر — بحد أقصى ' + (d.max || 2) + ' مستخدمين', function (k) {
      k.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-bottom:8px;line-height:1.7', 'المستخدم الإضافي بيشوف المهام المفتوحة بس — مفيش قرارات ولا نسب ولا آراء مستشارين. ولازم يكون مفعّل التحقق بخطوتين.'));
      var list = d.grants || [];
      if (!list.length) k.appendChild(el('div', 'font-size:12px;color:' + MUT + ';margin-bottom:8px', 'مفيش مستخدمين بصلاحية دلوقتي.'));
      list.forEach(function (g) {
        var row = el('div', 'display:flex;align-items:center;gap:8px;padding:7px 9px;border:1px solid ' + LINE + ';border-radius:10px;margin:4px 0');
        row.appendChild(el('div', 'flex:1;min-width:0;font-size:12.5px;font-weight:800;white-space:normal', String(g.username) + (g.expires_at ? (' • لحد ' + String(g.expires_at).slice(0, 10)) : ' • بدون تاريخ انتهاء')));
        var b = el('div', 'font-size:11.5px;font-weight:800;color:#E2574C;cursor:pointer;border:1px solid #E2574C;border-radius:9px;padding:4px 10px', 'إلغاء');
        b.onclick = function () { hqPost('/api/aihq/grants', { revoke: g.id }).then(function (r) { if (r) grantsModal(r); }); };
        row.appendChild(b); k.appendChild(row);
      });
      var inp = document.createElement('input');
      inp.setAttribute('placeholder', 'كود الموظف أو اسم المستخدم أو الإيميل');
      inp.style.cssText = 'width:100%;margin-top:8px;padding:8px 10px;border:1px solid ' + LINE + ';border-radius:10px;background:var(--card,#fff);color:' + INK + ';font-family:inherit;font-size:12.5px';
      k.appendChild(inp);
      var add = el('div', 'margin-top:8px;text-align:center;padding:8px;border:1px solid ' + TEAL + ';color:' + TEAL + ';border-radius:10px;font-size:12.5px;font-weight:800;cursor:pointer', 'إضافة مستخدم');
      add.onclick = function () { hqPost('/api/aihq/grants', { user: inp.value }).then(function (r) { if (r) grantsModal(r); }); };
      k.appendChild(add);
      k.appendChild(el('div', 'font-size:11.5px;color:#E2574C;margin-top:6px;white-space:normal;line-height:1.6', '')).id = 'grants-msg';
    });
  }
  function showDecision(x) {
    overlay('قرار — ' + String(x.text || '').slice(0, 50), function (k) {
      k.appendChild(el('div', 'font-size:12.5px;font-weight:800;line-height:1.7;white-space:normal', String(x.text || '')));
      var meta = [String(x.status || ''), String(x.dept || ''), String(x.decided_by || ''), String(x.decided_at || '').slice(0, 10)].filter(function (v) { return v && v.trim(); }).join(' • ');
      k.appendChild(el('div', 'font-size:11px;color:' + MUT + ';margin-top:4px', meta));
      if (x.holder) k.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-top:6px', 'في إيد: ' + String(x.holder)));
      if (x.waiting_on) k.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-top:2px', 'مستني: ' + String(x.waiting_on)));
      k.appendChild(el('div', 'font-weight:900;font-size:12.5px;margin:12px 0 4px', 'آراء المستشارين'));
      if (!ADVS.length) k.appendChild(el('div', 'font-size:11.5px;color:' + MUT, 'مفيش مستشارين مسجلين.'));
      ADVS.forEach(function (a) {
        var op = null, wr = null;
        OPINIONS.forEach(function (o) { if (!op && String(o.decision_id) === String(x.id) && String(o.advisor_code) === String(a.code)) op = o; });
        WARNINGS.forEach(function (w) { if (!wr && String(w.decision_id) === String(x.id) && String(w.advisor_code) === String(a.code)) wr = w; });
        var box = el('div', 'padding:6px 8px;border:1px solid ' + LINE + ';border-radius:9px;margin:4px 0');
        box.appendChild(el('div', 'font-size:11.5px;font-weight:800', (SHORT[a.code] || String(a.name || '')) + ' (' + String(a.code || '') + ')'));
        box.appendChild(el('div', 'font-size:11px;line-height:1.6;white-space:normal;color:' + (op ? INK : MUT), op ? String(op.opinion || '') : 'مفيش رأي مسجل على القرار ده'));
        if (wr) box.appendChild(el('div', 'font-size:11px;line-height:1.6;white-space:normal;color:#E2574C;margin-top:3px', 'تحذير: ' + String(wr.text || '')));
        k.appendChild(box);
      });
    });
  }
  /* ===== الأقسام: كل قسم بيفتح لوحة تفاصيله — مهامه وموظفيه وأرقامه + إنشاء مهمة من جوه القسم ===== */
  var ORG = [];   /* موظفين الشركة من نفس رد /api/aihq/hq — كل واحد ومعاه قسمه المحسوب من مهامه */
  function loadTasks(cb) {
    fetch('/api/aihq/hq', { cache: 'no-store', credentials: 'same-origin', headers: { accept: 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (d) {
        ALL = (d && d.all_tasks) || []; ORG = (d && d.org) || [];
        if (!ALL.length) console.error('all_tasks فاضي — الشاشة هتعرض أرقام صفر');
        if (cb) cb();
      }).catch(function (e) { console.error('tasks reload', e && e.message); if (cb) cb(); });
  }
  function empOf(code) { for (var i = 0; i < ORG.length; i++) { if (String(ORG[i].code) === String(code)) return ORG[i]; } return null; }
  function empName(code) { var e = empOf(code); return e ? String(e.name || code) : String(code || ''); }
  function deptEmps(id) { return ORG.filter(function (e) { return String(e.dept || '') === id; }); }
  function deptStats(id) {
    var dt = ALL.filter(function (t) { return String(t.dept || '') === id; });
    var done = dt.filter(function (t) { return isDone(t.status); });
    var open = dt.filter(function (t) { return !isDone(t.status); });
    var late = open.filter(function (t) { var a = ms(t.created_at); return a && (Date.now() - a) > 3 * 86400000; });
    var last = dt.reduce(function (m, t) { var v = Math.max(ms(t.updated_at), ms(t.done_at), ms(t.created_at)); return v > m ? v : m; }, 0);
    var sts = {}; dt.forEach(function (t) { var st = String(t.status || 'بدون حالة'); sts[st] = (sts[st] || 0) + 1; });
    return { dt: dt, done: done, open: open, late: late, last: last, sts: sts };
  }
  function deptOwner(id) { var o = ''; DEPTS.forEach(function (x) { if (x.id === id) o = x.owner || ''; }); return o; }
  function deptName(id) { return NAMES[id] || id; }

  function showDepts() {
    var ov = el('div', 'position:fixed;top:0;left:0;right:0;bottom:0;width:100vw;height:100vh;background:' + BG + ';z-index:2200;display:flex;align-items:center;justify-content:center;padding:14px');
    var k = el('div', 'background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:16px;padding:14px;max-width:800px;width:100%;max-height:88vh;overflow:auto;text-align:start');
    var ttl = el('div', 'font-weight:900;font-size:15px;margin-bottom:8px', 'الأقسام');
    var pane = el('div', '');
    k.appendChild(ttl); k.appendChild(pane);
    var cl = el('div', 'margin-top:10px;text-align:center;padding:8px;border:1px solid ' + LINE + ';border-radius:10px;font-size:12px;font-weight:800;cursor:pointer', 'إغلاق');
    cl.onclick = function () { ov.remove(); };
    ov.onclick = function (ev) { if (ev.target === ov) ov.remove(); };
    k.appendChild(cl); ov.appendChild(k); document.body.appendChild(ov);

    function allIds() {
      var out = DEPTS.map(function (d) { return d.id; });
      ALL.forEach(function (t) { var d = String(t.dept || ''); if (d && out.indexOf(d) < 0) out.push(d); });
      return out;
    }
    function backRow() {
      var b = el('div', 'display:inline-flex;align-items:center;gap:6px;padding:6px 12px;border:1px solid ' + LINE + ';border-radius:999px;font-size:12px;font-weight:800;cursor:pointer;color:' + TEAL + ';margin-bottom:8px', '→ رجوع للأقسام');
      b.setAttribute('role', 'button'); b.tabIndex = 0;
      b.onclick = list;
      b.onkeydown = function (ev) { if (ev.key === 'Enter') list(); };
      return b;
    }
    function cardBox() { return el('div', 'padding:10px 12px;border:1px solid ' + LINE + ';border-radius:12px;margin-bottom:8px'); }
    function secTitle(txt, sub) { var b = el('div', 'font-size:12.5px;font-weight:900;margin-bottom:6px', txt); if (sub) b.appendChild(el('span', 'font-weight:600;color:' + MUT + ';font-size:11px;margin-inline-start:6px', sub)); return b; }

    /* ---------- القايمة ---------- */
    function list() {
      var ids = allIds();
      var withTasks = ids.filter(function (id) { return ALL.some(function (t) { return String(t.dept || '') === id; }); }).length;
      ttl.textContent = 'الأقسام — ' + withTasks + ' قسم فيها مهام • إجمالي ' + ALL.length + ' مهمة';
      pane.innerHTML = '';
      if (PROJ) pane.appendChild(el('div', 'font-size:12px;font-weight:800;color:' + TEAL + ';margin-bottom:8px;line-height:1.7', 'نسبة إنجاز المشروع ' + PROJ.pct + '% — مقفول ' + PROJ.done + ' من ' + PROJ.total + ' • مفتوح ' + PROJ.open + ' • خطة التطوير ' + PROJ.plan_done + ' من ' + PROJ.plan_total + ' • المهام ' + PROJ.tasks_done + ' من ' + PROJ.tasks_total));
      ids.map(function (id) { var S2 = deptStats(id); return { id: id, n: S2.dt.length, done: S2.done.length }; })
        .sort(function (a, b) { return b.n - a.n; })
        .forEach(function (x) {
          var pct2 = x.n ? Math.round(x.done * 100 / x.n) : 0;
          var r = el('div', 'display:flex;align-items:center;gap:8px;padding:8px;border:1px solid ' + LINE + ';border-radius:10px;margin:4px 0;cursor:pointer');
          r.setAttribute('role', 'button'); r.tabIndex = 0;
          r.appendChild(el('div', 'flex:1;font-size:12.5px;font-weight:800', deptName(x.id)));
          r.appendChild(el('div', 'font-size:11px;color:' + MUT, x.n ? ('إجمالي ' + x.n + ' • خلصان ' + x.done + ' • لسه ' + (x.n - x.done)) : 'مفيش مهام لسه'));
          r.appendChild(el('div', 'font-size:11.5px;font-weight:900;color:' + TEAL, pct2 + '%'));
          r.appendChild(el('div', 'font-size:13px;color:' + MUT + ';padding-inline-start:2px', '‹'));
          r.title = 'افتح تفاصيل القسم';
          r.onclick = function () { detail(x.id); };
          r.onkeydown = function (ev) { if (ev.key === 'Enter') detail(x.id); };
          pane.appendChild(r);
        });
      if (!ids.length) pane.appendChild(el('div', 'font-size:12px;color:' + MUT, 'مفيش أقسام معرّفة.'));
    }

    /* ---------- تفاصيل القسم ---------- */
    function detail(id) {
      var S2 = deptStats(id);
      var pct2 = S2.dt.length ? Math.round(S2.done.length * 100 / S2.dt.length) : 0;
      var owner = deptOwner(id);
      ttl.textContent = 'قسم ' + deptName(id) + ' — ' + S2.dt.length + ' مهمة';
      pane.innerHTML = '';
      pane.appendChild(backRow());

      var head = cardBox();
      head.appendChild(el('div', 'font-size:17px;font-weight:900;color:' + INK, deptName(id)));
      if (owner) head.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-top:2px', 'مسؤول القسم: ' + owner));
      head.appendChild(el('div', 'font-size:12.5px;font-weight:800;color:' + TEAL + ';margin-top:6px', 'نسبة التنفيذ ' + pct2 + '% (' + S2.done.length + ' من ' + S2.dt.length + ')'));
      var bar = el('div', 'height:8px;border-radius:4px;background:var(--line,#E4E8EB);overflow:hidden;margin:6px 0 8px');
      bar.appendChild(el('div', 'height:100%;width:' + pct2 + '%;background:' + TEAL));
      head.appendChild(bar);
      var nums = el('div', 'display:flex;gap:6px;flex-wrap:wrap');
      [['إجمالي', S2.dt.length, INK], ['مكتمل', S2.done.length, '#2FA36B'], ['مفتوح', S2.open.length, INK], ['متأخر', S2.late.length, (S2.late.length ? '#E2574C' : MUT)]].forEach(function (x) {
        var b = el('div', 'flex:1 1 70px;min-width:70px;text-align:center;padding:6px 4px;border:1px solid ' + LINE + ';border-radius:9px');
        b.appendChild(el('div', 'font-size:18px;font-weight:900;line-height:1.2;color:' + x[2], String(x[1])));
        b.appendChild(el('div', 'font-size:10.5px;color:' + MUT, x[0]));
        nums.appendChild(b);
      });
      head.appendChild(nums);
      head.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-top:8px', 'آخر حركة على مهام القسم: ' + (S2.last ? arDate(new Date(S2.last).toISOString()) : 'مفيش حركة مسجلة')));
      var nw = el('div', 'margin-top:8px;text-align:center;padding:8px;border:1px solid ' + TEAL + ';border-radius:10px;font-size:12.5px;font-weight:900;cursor:pointer;color:' + TEAL, '+ مهمة جديدة في القسم ده');
      nw.setAttribute('role', 'button'); nw.tabIndex = 0;
      nw.onclick = function () { newTask(id); };
      nw.onkeydown = function (ev) { if (ev.key === 'Enter') newTask(id); };
      head.appendChild(nw);
      pane.appendChild(head);

      var stsKeys = Object.keys(S2.sts).sort(function (a, b) { return S2.sts[b] - S2.sts[a]; });
      if (stsKeys.length) {
        var sb = cardBox();
        sb.appendChild(secTitle('توزيع الحالات'));
        var mx = stsKeys.reduce(function (m, k2) { return Math.max(m, S2.sts[k2]); }, 1);
        stsKeys.forEach(function (st) {
          var n2 = S2.sts[st], w2 = Math.max(6, Math.round(n2 * 100 / mx));
          var rr = el('div', 'display:flex;align-items:center;gap:8px;font-size:11.5px;padding:3px 0');
          rr.appendChild(el('div', 'flex:0 0 46%;color:' + (isDone(st) ? '#2FA36B' : INK), st));
          var tb2 = el('div', 'flex:1;height:7px;border-radius:4px;background:var(--line,#E4E8EB);overflow:hidden');
          tb2.appendChild(el('div', 'height:100%;width:' + w2 + '%;background:' + (isDone(st) ? '#2FA36B' : TEAL)));
          rr.appendChild(tb2);
          rr.appendChild(el('div', 'font-weight:900;flex:0 0 34px;text-align:end', String(n2)));
          sb.appendChild(rr);
        });
        pane.appendChild(sb);
      }

      var tbox = cardBox();
      var onlyOpen = { v: true };
      var headRow = el('div', 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px');
      headRow.appendChild(el('div', 'flex:1;font-size:12.5px;font-weight:900', 'مهام القسم'));
      var tg = el('div', 'display:flex;gap:6px');
      function drawTasks() {
        tg.innerHTML = '';
        [['open', 'المفتوحة (' + S2.open.length + ')', true], ['all', 'الكل (' + S2.dt.length + ')', false]].forEach(function (x) {
          var on = onlyOpen.v === x[2];
          var b = el('div', 'padding:4px 10px;border:1px solid ' + (on ? TEAL : LINE) + ';border-radius:999px;font-size:11px;font-weight:800;cursor:pointer;color:' + (on ? '#fff' : MUT) + ';background:' + (on ? TEAL : 'transparent'), x[1]);
          b.onclick = function () { onlyOpen.v = x[2]; drawTasks(); };
          tg.appendChild(b);
        });
        var rest = tbox.querySelectorAll('.hq-task-row'); for (var i = 0; i < rest.length; i++) rest[i].remove();
        var rows = (onlyOpen.v ? S2.open : S2.dt).slice().sort(function (a, b) {
          var x = ms(a.updated_at) || ms(a.created_at), y = ms(b.updated_at) || ms(b.created_at); return y - x;
        });
        if (!rows.length) { var emp = el('div', 'font-size:11.5px;color:' + MUT + ';padding:6px 0', 'مفيش مهام في القسم ده لسه — اضغط «مهمة جديدة في القسم ده» فوق.'); emp.className = 'hq-task-row'; tbox.appendChild(emp); return; }
        rows.slice(0, 25).forEach(function (t) {
          var a = ms(t.created_at), days = a ? Math.floor((Date.now() - a) / 86400000) : null;
          var r = el('div', 'padding:6px 0;border-bottom:1px solid ' + LINE); r.className = 'hq-task-row';
          var top = el('div', 'display:flex;align-items:baseline;gap:6px;flex-wrap:wrap');
          var link = el('div', 'font-size:12px;font-weight:700;white-space:normal;color:' + INK + ';cursor:pointer;text-decoration:underline', String(t.title || t.code || ''));
          link.onclick = function () { location.href = '#/tasks/' + encodeURIComponent(String(t.code || '')); };
          top.appendChild(link);
          top.appendChild(el('span', 'font-size:10px;color:' + MUT + ';direction:ltr', String(t.code || '')));
          r.appendChild(top);
          r.appendChild(el('div', 'font-size:10.5px;color:' + MUT + ';margin-top:1px', [String(t.status || ''), empName(t.assignee), (t.due ? 'الموعد ' + String(t.due).slice(0, 10) : ''), (days == null ? '' : 'عمرها ' + days + ' يوم'), (t.updated_at ? 'آخر تحديث ' + arDate(t.updated_at) : '')].filter(Boolean).join(' • ')));
          tbox.appendChild(r);
        });
        if (rows.length > 25) { var more = el('div', 'font-size:10.5px;color:' + MUT + ';margin-top:4px', 'وباقي ' + (rows.length - 25) + ' مهمة — افتح صفحة الأقسام الكاملة.'); more.className = 'hq-task-row'; tbox.appendChild(more); }
      }
      headRow.appendChild(tg);
      tbox.appendChild(headRow);
      pane.appendChild(tbox);
      drawTasks();

      var emps = deptEmps(id);
      var ebox = cardBox();
      ebox.appendChild(secTitle('موظفي القسم', emps.length ? (emps.length + ' موظف') : ''));
      if (!emps.length) ebox.appendChild(el('div', 'font-size:11.5px;color:' + MUT, 'مفيش موظف مرتبط بالقسم ده لسه. أول مهمة تتسند لموظف هتحطه هنا تلقائي.'));
      emps.forEach(function (e) {
        var r = el('div', 'display:flex;align-items:center;gap:8px;font-size:11.5px;padding:4px 0;border-bottom:1px solid ' + LINE);
        r.appendChild(el('div', 'flex:1;font-weight:700', String(e.name || e.code)));
        r.appendChild(el('div', 'color:' + MUT, String(e.role || '')));
        r.appendChild(el('div', 'font-weight:800', 'مفتوح ' + (+e.open || 0) + ' • خلص ' + (+e.done || 0)));
        r.appendChild(el('div', 'font-weight:900;color:' + TEAL, (+e.pct || 0) + '%'));
        ebox.appendChild(r);
      });
      pane.appendChild(ebox);

      var crit = el('div', 'padding:8px 10px;border:1px solid ' + LINE + ';border-radius:12px;margin-bottom:8px;background:' + TEAL_SOFT);
      crit.appendChild(el('div', 'font-size:12px;font-weight:900;margin-bottom:4px', 'معايير القسم'));
      ['المكتمل = مهمة حالتها «منفذ» أو «منفذة» أو «مكتملة».',
       'المتأخر = مهمة مفتوحة مضى على إنشائها أكتر من ٣ أيام.',
       'نسبة التنفيذ = المكتمل ÷ إجمالي مهام القسم.',
       'تقدّم المهمة نفسها ٤ مراحل × ٢٥٪: طلب · خطة · خطوات · تحديث تاني.',
       'القسم بيتحدد على المهمة نفسها (كود القسم) — والموظف بيظهر في القسم اللي أغلب مهامه فيه.',
       'كل الأرقام من جدول المهام (كل الأوقات) — نفس مصدر أوفرلاي الأقسام.'
      ].forEach(function (x) { crit.appendChild(el('div', 'font-size:11px;line-height:1.7;color:' + MUT, '• ' + x)); });
      pane.appendChild(crit);

      var pg = el('div', 'font-size:11px;color:' + TEAL + ';font-weight:800;cursor:pointer;text-align:center;padding:6px;border:1px solid ' + LINE + ';border-radius:10px', 'فتح صفحة الأقسام الكاملة');
      pg.onclick = function () { location.href = '/depts.html?dept=' + encodeURIComponent(id); };
      pane.appendChild(pg);
      k.scrollTop = 0;
    }

    /* ---------- مهمة جديدة من جوه القسم ---------- */
    function newTask(id) {
      ttl.textContent = 'مهمة جديدة — قسم ' + deptName(id);
      pane.innerHTML = '';
      pane.appendChild(backRow());
      var form = cardBox();
      form.appendChild(el('div', 'font-size:13px;font-weight:900;margin-bottom:6px', 'مهمة جديدة في قسم ' + deptName(id)));
      form.appendChild(el('div', 'font-size:11px;color:' + MUT + ';margin-bottom:8px', 'المهمة بتتحفظ بنفس جدول المهام وبكود القسم، فبتظهر هنا وفي شاشة المهام.'));

      var fTitle = el('input', 'width:100%;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:9px;padding:8px 10px;color:' + INK + ';font:inherit;margin-bottom:8px');
      fTitle.placeholder = 'عنوان المهمة (إلزامي)'; fTitle.maxLength = 240;
      form.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-bottom:3px', 'المهمة'));
      form.appendChild(fTitle);

      var cands = ORG.filter(function (e) { return String(e.status || '') !== 'موقوف' && String(e.role || '') !== 'advisor'; });
      var inDept = cands.filter(function (e) { return String(e.dept || '') === id; });
      var others = cands.filter(function (e) { return String(e.dept || '') !== id; });
      others.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || ''), 'ar'); });
      var fAsg = el('select', 'width:100%;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:9px;padding:8px 10px;color:' + INK + ';font:inherit;margin-bottom:8px');
      if (inDept.length) {
        var g1 = el('optgroup', ''); g1.label = 'موظفي القسم';
        inDept.forEach(function (e) { var o = el('option', '', String(e.name || e.code) + ' — ' + String(e.role || '')); o.value = String(e.code); g1.appendChild(o); });
        fAsg.appendChild(g1);
      }
      var g2 = el('optgroup', ''); g2.label = inDept.length ? 'موظفين من أقسام تانية' : 'كل الموظفين';
      others.forEach(function (e) { var o = el('option', '', String(e.name || e.code) + ' — ' + String(e.role || '') + (e.dept ? ' (' + deptName(e.dept) + ')' : '')); o.value = String(e.code); g2.appendChild(o); });
      fAsg.appendChild(g2);
      if (!cands.length) { var o0 = el('option', '', 'مفيش موظفين مسجلين في النظام'); o0.value = ''; fAsg.appendChild(o0); }
      form.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-bottom:3px', 'المكلّف'));
      form.appendChild(fAsg);

      var row = el('div', 'display:flex;gap:8px;margin-bottom:8px');
      var w1 = el('div', 'flex:1'); w1.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-bottom:3px', 'الموعد'));
      var fDue = el('input', 'width:100%;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:9px;padding:8px 10px;color:' + INK + ';font:inherit');
      fDue.type = 'date'; w1.appendChild(fDue);
      var w2 = el('div', 'flex:1'); w2.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-bottom:3px', 'الأولوية'));
      var fPr = el('select', 'width:100%;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:9px;padding:8px 10px;color:' + INK + ';font:inherit');
      ['منخفضة', 'متوسطة', 'عالية', 'عاجلة'].forEach(function (v, i) { var o = el('option', '', v); o.value = v; if (i === 1) o.selected = true; fPr.appendChild(o); });
      w2.appendChild(fPr);
      row.appendChild(w1); row.appendChild(w2);
      form.appendChild(row);

      /* نوع المهمة: «مخرج» في النظام لازم يكون له بند في الخطة، و«وظيفة دور» للمهام المتكررة */
      var kWrap = el('div', 'margin-bottom:8px');
      kWrap.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-bottom:3px', 'نوع المهمة'));
      var fKind = el('select', 'width:100%;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:9px;padding:8px 10px;color:' + INK + ';font:inherit');
      [['وظيفة دور', 'وظيفة دور (شغل متكرر)'], ['مخرج', 'مخرج (له بند في الخطة)']].forEach(function (x) { var o = el('option', '', x[1]); o.value = x[0]; fKind.appendChild(o); });
      kWrap.appendChild(fKind);
      form.appendChild(kWrap);

      var pWrap = el('div', 'margin-bottom:8px;display:none');
      pWrap.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-bottom:3px', 'رقم بند الخطة'));
      var fPlan = el('input', 'width:100%;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:9px;padding:8px 10px;color:' + INK + ';font:inherit');
      fPlan.placeholder = 'مثال: 46'; fPlan.maxLength = 11;
      pWrap.appendChild(fPlan);
      form.appendChild(pWrap);
      fKind.onchange = function () { pWrap.style.display = fKind.value === 'مخرج' ? '' : 'none'; };

      form.appendChild(el('div', 'font-size:11.5px;font-weight:800;margin-bottom:3px', 'التفاصيل (اختياري)'));
      var fDet = el('textarea', 'width:100%;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:9px;padding:8px 10px;color:' + INK + ';font:inherit;min-height:70px');
      fDet.rows = 3; form.appendChild(fDet);

      var msg = el('div', 'font-size:11.5px;margin-top:6px;min-height:16px');
      form.appendChild(msg);
      var acts = el('div', 'display:flex;gap:8px;margin-top:8px');
      var save = el('div', 'flex:1;text-align:center;padding:9px;border-radius:10px;background:' + TEAL + ';color:#fff;font-size:12.5px;font-weight:900;cursor:pointer', 'حفظ المهمة');
      var cancel = el('div', 'flex:0 0 100px;text-align:center;padding:9px;border-radius:10px;border:1px solid ' + LINE + ';font-size:12.5px;font-weight:800;cursor:pointer;color:' + MUT, 'إلغاء');
      cancel.onclick = function () { detail(id); };
      save.onclick = function () {
        var title = String(fTitle.value || '').trim();
        if (!title) { msg.style.color = '#E2574C'; msg.textContent = 'اكتب عنوان المهمة الأول.'; fTitle.focus(); return; }
        if (!fAsg.value) { msg.style.color = '#E2574C'; msg.textContent = 'لازم تختار الموظف المكلّف.'; return; }
        if (fKind.value === 'مخرج' && !String(fPlan.value || '').trim()) { msg.style.color = '#E2574C'; msg.textContent = 'المخرج لازم يكون له بند في الخطة — اكتب رقم البند أو حوّلها «وظيفة دور».'; fPlan.focus(); return; }
        save.style.opacity = '.6'; msg.style.color = MUT; msg.textContent = 'بيتحفظ…';
        fetch('/api/tasks', {
          method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': 'staff' },
          body: JSON.stringify({ title: title, assignee: fAsg.value, dept: id, due: fDue.value || '', priority: fPr.value, kind: fKind.value, plan_item: (fKind.value === 'مخرج' ? String(fPlan.value || '').trim() : ''), needs_approval: 'لا', details: String(fDet.value || '') })
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
          .then(function (x) {
            if (!x.ok) throw new Error((x.j && x.j.error) || 'مش قادر أحفظ المهمة.');
            var code = (x.j && x.j.code) || '';
            loadTasks(function () {
              detail(id);
              var n = pane.querySelector('div[style*="font-size:17px"]');
              if (n && code) n.insertAdjacentHTML('afterend', '<div style="font-size:11.5px;color:#2FA36B;font-weight:800;margin-top:2px">اتسجلت المهمة ' + code + ' في القسم ده</div>');
            });
          })
          .catch(function (e) { save.style.opacity = '1'; msg.style.color = '#E2574C'; msg.textContent = (e && e.message) || 'فشل الحفظ.'; });
      };
      acts.appendChild(save); acts.appendChild(cancel);
      form.appendChild(acts);
      pane.appendChild(form);
      k.scrollTop = 0;
      setTimeout(function () { fTitle.focus(); }, 60);
    }

    list();
  }

  function render() {
    var per = PERIODS.filter(function (p) { return p[0] === st.period; })[0] || PERIODS[1];
    var from = Date.now() - per[2] * 86400000;
    var inP = ALL.filter(function (t) { return ms(t.created_at) >= from || ms(t.done_at) >= from; });
    var open = inP.filter(function (t) { return !isDone(t.status); });
    var done = inP.filter(function (t) { return isDone(t.status); });
    var late = open.filter(function (t) { var a = ms(t.created_at); return a && (Date.now() - a) > 3 * 86400000; });
    var pctAll = inP.length ? Math.round(done.length / inP.length * 100) : 0;
    dailyBox.innerHTML = '';
    var c = card();
    c.appendChild(el('div', 'font-weight:900;font-size:15px;margin-bottom:8px', 'قايمة المهام والتقارير'));
    var tg = el('div', 'display:flex;gap:6px;margin-bottom:10px');
    PERIODS.forEach(function (p) {
      var on = p[0] === st.period;
      var b = el('div', 'flex:1;text-align:center;padding:7px 4px;border:1px solid ' + (on ? TEAL : LINE) + ';border-radius:10px;font-size:12px;font-weight:800;cursor:pointer;color:' + (on ? '#fff' : MUT) + ';background:' + (on ? TEAL : 'transparent'), p[1]);
      b.onclick = function () { st.period = p[0]; render(); };
      tg.appendChild(b);
    });
    c.appendChild(tg);
    var prevFrom = Date.now() - per[2] * 2 * 86400000;
    var prevIn = ALL.filter(function (t) { var cc = ms(t.created_at), dd2 = ms(t.done_at); return (cc >= prevFrom && cc < from) || (dd2 >= prevFrom && dd2 < from); });
    var prevDone = prevIn.filter(function (t) { return isDone(t.status); }).length;
    var prevPct = prevIn.length ? Math.round(prevDone * 100 / prevIn.length) : null;
    var delta = prevPct === null ? null : (pctAll - prevPct);
    c.appendChild(el('div', 'font-size:13px;font-weight:800;color:' + TEAL, 'مفتوح ' + open.length + ' • مقفول ' + done.length + ' • متأخر ' + late.length + ' • نسبة الإقفال ' + pctAll + '%'));
    var dl = el('div', 'font-size:11.5px;font-weight:800;margin-top:2px;color:' + (delta === null ? MUT : (delta > 0 ? '#2FA36B' : delta < 0 ? '#E2574C' : MUT)));
    dl.textContent = 'الفترة السابقة: ' + (prevPct === null ? 'مفيش بيانات' : prevPct + '%') + (delta === null ? '' : (' • ' + (delta > 0 ? '+' : '') + delta + '% ' + (delta > 0 ? 'أحسن' : delta < 0 ? 'أقل' : 'زي ما هو')));
    c.appendChild(dl);
    c.appendChild(el('div', 'font-size:11px;color:' + MUT + ';margin-top:2px', 'الفترة: آخر ' + per[2] + ' يوم — من جدول المهام'));
    dailyBox.appendChild(c);


    deptBox.innerHTML = '';
    var allTotal = ALL.length, allDoneN = ALL.filter(function (t) { return isDone(t.status); }).length;
    var dCount = DEPTS.filter(function (D) { return ALL.some(function (t) { return String(t.dept || '') === D.id; }); }).length;
    var dHead = card();
    dHead.appendChild(el('div', 'font-weight:900;font-size:15px;margin-bottom:4px', 'الأقسام'));
    dHead.appendChild(el('div', 'font-size:11.5px;font-weight:800;color:' + TEAL, 'عدد الأقسام ' + dCount + ' • إجمالي المهام ' + allTotal + ' • خلصان ' + allDoneN + ' • لسه ' + (allTotal - allDoneN)));
    dHead.appendChild(el('div', 'font-size:10.5px;color:' + MUT + ';margin-top:2px', 'أرقام كل الأوقات من tasks — كل قسم ورقمه تحت'));
    var pdet = PROJ ? ('مقفول ' + PROJ.done + ' من ' + PROJ.total + ' • مفتوح ' + PROJ.open + ' • خطة التطوير ' + PROJ.plan_done + ' من ' + PROJ.plan_total + ' • المهام ' + PROJ.tasks_done + ' من ' + PROJ.tasks_total + (PROJ.overlap ? (' • مستبعد للتكرار ' + PROJ.overlap) : '')) : 'بيتحمّل…';
    var pl = el('div', 'margin-top:8px;padding-top:8px;border-top:1px solid ' + LINE + ';display:flex;align-items:baseline;gap:8px;flex-wrap:wrap');
    pl.id = 'hq-projline';
    pl.title = pdet;
    pl.appendChild(el('div', 'font-size:11.5px;color:' + MUT, 'نسبة إنجاز المشروع'));
    pl.appendChild(el('div', 'font-size:22px;font-weight:900;color:' + TEAL + ';line-height:1', PROJ ? (PROJ.pct + '%') : '—'));
    pl.appendChild(el('div', 'font-size:10.5px;color:' + MUT + ';flex:1 1 100%;line-height:1.6', pdet));
    dHead.appendChild(pl);
    dHead.style.cursor = 'pointer'; dHead.onclick = function () { showDepts(); };
    deptBox.appendChild(dHead);
    DEPTS.forEach(function (D) {
      var team = byDept[D.id] || [];
      var dt = inP.filter(function (t) { return String(t.dept || '') === D.id; });
      if (!dt.length && !team.length) return;
      var dDone = dt.filter(function (t) { return isDone(t.status); }).length;
      var dPct = dt.length ? Math.round(dDone / dt.length * 100) : 0;
      var c2 = card('cursor:pointer'); c2.setAttribute('role', 'button'); c2.tabIndex = 0;
      var head = el('div', 'display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-bottom:4px');
      head.appendChild(el('div', 'font-weight:900;font-size:15px;flex:1 1 100%', D.name));
      head.appendChild(el('div', 'font-weight:800;font-size:12.5px;color:' + TEAL + ';flex:1 1 100%', 'إجمالي ' + dt.length + ' • مقفول ' + dDone + ' • نسبة الإقفال ' + dPct + '% (' + dDone + ' من ' + dt.length + ')'));
      c2.appendChild(head);
      c2.appendChild(el('div', 'font-size:11.5px;color:' + MUT + ';margin-bottom:8px', D.owner));
      var bar = el('div', 'height:6px;border-radius:3px;background:var(--line,#E4E8EB);overflow:hidden;margin-bottom:10px');
      bar.appendChild(el('div', 'height:100%;width:' + dPct + '%;background:' + TEAL)); c2.appendChild(bar);
      c2.appendChild(el('div', 'font-size:11.5px;color:' + MUT, dt.length ? ('مفتوح ' + (dt.length - dDone) + ' • متأخر ' + dt.filter(function (t) { var a2 = ms(t.created_at); return !isDone(t.status) && a2 && (Date.now() - a2) > 3 * 86400000; }).length) : 'مفيش مهام في الفترة دي'));
      function go() { location.href = '/depts.html?dept=' + encodeURIComponent(D.id); }
      c2.onclick = go;
      c2.onkeydown = function (ev) { if (ev.key === 'Enter') { go(); } };
      c2.onmouseenter = function () { c2.style.borderColor = TEAL; };
      c2.onmouseleave = function () { c2.style.borderColor = ''; };
      deptBox.appendChild(c2);
    });
    /* الشاشة الرئيسية: كلمة «الأقسام» + العدد بس — التفاصيل كلها في الأوفِرلاي */
    while (deptBox.children.length > 1) deptBox.removeChild(deptBox.lastChild);
    dHead.innerHTML = '';
    dHead.className = 'hq-card';
    dHead.style.cssText = 'cursor:pointer;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;min-height:280px;gap:10px;background:var(--card,#fff);border:1px solid ' + LINE + ';border-radius:16px;padding:20px';
    dHead.appendChild(el('div', 'font-weight:900;font-size:40px;color:' + INK + ';line-height:1.2', 'الأقسام'));
    dHead.appendChild(el('div', 'font-size:15px;font-weight:800;color:' + TEAL, dCount + ' أقسام'));
    dHead.onclick = function () { showDepts(); };
  }
  render();
  loadTasks(render);
  var cols = el('div', 'display:grid;grid-template-columns:1fr 1fr;gap:10px;width:100%;align-items:start');
  var decCol = el('div', 'flex:1 1 0;min-width:0;display:grid;gap:8px;align-content:start;max-height:calc(100vh - 150px);overflow:auto');
  var deptCol = el('div', 'flex:1 1 0;min-width:0;display:grid;gap:14px;align-content:start;max-height:calc(100vh - 140px);overflow:auto');
  decCol.appendChild(decBox); deptCol.appendChild(deptBox);
  cols.appendChild(decCol); cols.appendChild(deptCol);
  /* عمودين جنب بعض على كل عرض — كل عمود بيسكرول لوحده */
  mainCol.appendChild(cols);
  fetch('/api/aihq/grants', { cache: 'no-store', credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (!d) return;
    var bar = el('div', 'display:flex;justify-content:center;padding:8px 0 2px');
    var a = el('div', 'font-size:12px;font-weight:800;color:' + TEAL + ';cursor:pointer;border:1px solid ' + LINE + ';border-radius:999px;padding:6px 16px;background:var(--card,#fff)', 'الصلاحيات');
    a.onclick = function () { grantsModal(d); };
    bar.appendChild(a); mainCol.appendChild(bar);
  }).catch(function (e) { console.error('grants ui', e && e.message); });
  return outer;
  }
    // الشريط السفلي اتشال من /hq — المساعد ليه زرار عايم في الشل

  }

  window.pageHQ = pageHQ;
})();
