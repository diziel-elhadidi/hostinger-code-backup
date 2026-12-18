'use strict';
/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

/* ============================================================================
   agentroom.js (واجهة) — غرفة الوكلاء — النسخة 2 (توجيه محمد 2026-12-09)
   ----------------------------------------------------------------------------
   الشاشة قايمة على مهمة واحدة: «النهاردة إيه اللي محتاج تصرف؟»
     • كروت ناعمة للمهام الواقفة (مش جدول)
     • خط زمني حي لشغل الوكلاء — بيتحدّث كل ٣٠ ثانية من نفس الـAPI
     • شبكة كروت للوكلاء على الداشبورد، وشريط أفقي بيتسحب تحت 760px بس
     • الجدول (بالأعمدة المثبتة) اتنقل لتاب «كل الوكلاء» — متنقلش، ماتمسحش
   كل الأرقام من /api/agent-room (جداول حقيقية) — مفيش أي رقم ثابت هنا.
   ============================================================================ */
(function () {
  if (window.pageAgentRoom) return;
  var LBL = { on: 'شغال', wait: 'واقف', off: 'موقوف', idle: 'خامل' };
  var TONE = { on: 'good', wait: 'warn', off: 'bad', idle: 'neutral' };
  var REFRESH_MS = 30000;

  function toneStyle(t) {
    if (t === 'good') return 'background:var(--id-good-bg);color:var(--id-good);border-color:var(--id-good-bg)';
    if (t === 'warn') return 'background:var(--id-warn-bg);color:var(--id-warn-text);border-color:var(--id-warn-line)';
    if (t === 'bad') return 'background:var(--id-bad-bg);color:var(--id-bad-text);border-color:var(--id-bad-bg)';
    if (t === 'info') return 'background:var(--id-info-bg);color:var(--id-info-text);border-color:var(--id-info-bg)';
    return 'background:var(--id-line-2);color:var(--id-text-2);border-color:var(--id-line)';
  }
  function badge(label, tone) { return h('span', { class: 'badge', style: toneStyle(tone) }, label); }
  function money(v) { return v == null ? '—' : fmtNum(v, Number.isInteger(+v) ? 0 : 2); }
  function day(v) { return v ? fmtDate(v) : '—'; }
  function age(d) { return d == null ? '' : d === 0 ? 'النهاردة' : d + ' يوم'; }

  /* ---- كروت الوكلاء: شبكة على الداشبورد، شريط أفقي على الموبايل (CSS) ---- */
  function agentCards(rows, pick, onPick) {
    return h('div', { class: 'rv-grid rv-railmob', role: 'list', 'aria-label': 'كروت الوكلاء' }, rows.map(function (r) {
      return h('div', {
        class: 'rv-card' + (r.code === pick ? ' on' : ''), role: 'listitem', tabindex: '0',
        onclick: function () { onPick(r.code); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(r.code); } }
      },
        h('div', { class: 'rv-card-top' }, h('b', {}, r.name), badge(LBL[r.state] || r.state, TONE[r.state] || 'neutral')),
        h('div', { class: 'rv-card-sub mono', dir: 'ltr' }, r.code + (r.area ? ' · ' + r.area : '')),
        h('div', { class: 'rv-card-nums' },
          h('div', {}, h('b', {}, String(r.open.count)), h('span', {}, 'شغل مفتوح')),
          h('div', {}, h('b', {}, String(r.stopped.count)), h('span', {}, 'واقف')),
          r.earn ? h('div', {}, h('b', {}, money(r.earn.total_due)), h('span', {}, 'مستحق')) : null));
    }));
  }

  /* ---- كروت المهام: كل بند واقف مستني تصرف، من أي وكيل ---- */
  function taskCards(items, onPick) {
    if (!items.length) return h('p', { class: 'muted rv-hint' }, 'مفيش حاجة واقفة على أي وكيل دلوقتي.');
    return h('div', { class: 'rv-grid' }, items.map(function (t) {
      return h('div', {
        class: 'rv-card task' + (t.days >= 3 ? ' late' : ''), tabindex: '0',
        onclick: function () { onPick(t.agent_code); },
        onkeydown: function (e) { if (e.key === 'Enter') onPick(t.agent_code); }
      },
        h('div', { class: 'rv-card-top' }, h('b', {}, t.kind), badge(t.days >= 3 ? 'متأخر' : 'مستني', t.days >= 3 ? 'bad' : 'warn')),
        h('div', { class: 'rv-card-sub' }, (t.label || '—') + ' · ' + t.agent_name),
        h('div', { class: 'rv-card-foot' }, h('span', { class: 'mono', dir: 'ltr' }, t.code), h('span', {}, age(t.days))));
    }));
  }

  /* ---- الخط الزمني الحي ---- */
  function timeline(events, seen) {
    if (!events.length) return h('p', { class: 'muted rv-hint' }, 'مفيش حركة على الوكلاء لسه.');
    return h('ol', { class: 'rv-tl' }, events.map(function (e) {
      var fresh = seen && !seen[e.id];
      return h('li', { class: 'rv-tl-i' + (fresh ? ' is-new' : ''), 'data-ev': e.id },
        h('span', { class: 'rv-tl-dot', style: toneStyle(e.tone || 'neutral') }),
        h('div', { class: 'rv-tl-b' },
          h('div', { class: 'rv-tl-h' }, h('b', {}, e.agent_name), h('span', { class: 'mono', dir: 'ltr' }, e.agent_code), h('span', { class: 'rv-tl-when' }, e.when)),
          h('div', { class: 'rv-tl-t' }, e.text)));
    }));
  }

  /* ---- جدول كل الوكلاء (تاب) — كود الوكيل والحالة مثبتين ---- */
  function table(rows, onPick) {
    var cols = ['الكود', 'الحالة', 'الوكيل', 'المنطقة', 'شغل مفتوح', 'واقف', 'نسبة النقلات', 'مستحق', 'مدفوع', 'الرصيد', 'آخر حركة'];
    return h('div', { class: 'tbl' }, h('table', {},
      h('thead', {}, h('tr', {}, cols.map(function (x) { return h('th', {}, x); }))),
      h('tbody', {}, rows.map(function (r) {
        var cells = [
          h('td', { class: 'dz-pin-code', dir: 'ltr' }, r.code),
          h('td', { class: 'dz-pin-status' }, badge(LBL[r.state] || r.state, TONE[r.state] || 'neutral')),
          h('td', {}, r.name),
          h('td', {}, r.area || '—'),
          h('td', { class: 'num' }, String(r.open.count)),
          h('td', { class: 'num' }, String(r.stopped.count)),
          h('td', { class: 'money' }, r.earn ? money(r.earn.margin_due) : '—'),
          h('td', { class: 'money' }, r.earn ? money(r.earn.earned) : '—'),
          h('td', { class: 'money' }, r.earn ? money(r.earn.paid) : '—'),
          h('td', { class: 'money' }, r.earn ? money(r.earn.balance) : '—'),
          h('td', {}, day(r.last)),
        ];
        return h('tr', { style: 'cursor:pointer', onclick: function () { onPick(r.code); } }, cells);
      }))));
  }

  /* ---- تفاصيل وكيل: قوايم مش جداول ---- */
  function detail(r, onClose) {
    var openList = r.open.trips.length
      ? h('ul', { class: 'rv-list' }, r.open.trips.map(function (t) {
        return h('li', {},
          h('span', { class: 'mono', dir: 'ltr' }, t.code),
          h('span', {}, (t.from || '—') + ' ← ' + (t.to || '—')),
          badge(t.status, 'info'),
          h('span', { class: 'muted' }, t.via || ''),
          h('span', { class: 'muted mono', dir: 'ltr' }, t.plate || ''));
      }))
      : h('p', { class: 'muted rv-hint' }, 'مفيش نقلات جارية على مسجّلي الوكيل أو على عربياته دلوقتي.');

    var stopList = r.stopped.items.length
      ? h('ul', { class: 'rv-list' }, r.stopped.items.map(function (s) {
        return h('li', {},
          h('span', { class: 'mono', dir: 'ltr' }, s.code),
          h('span', {}, s.kind + (s.label ? ' — ' + s.label : '')),
          badge((s.days || 0) >= 3 ? 'متأخر' : 'مستني', (s.days || 0) >= 3 ? 'bad' : 'warn'),
          h('span', { class: 'muted' }, age(s.days)));
      }))
      : h('p', { class: 'muted rv-hint' }, 'مفيش حاجة واقفة على الوكيل ده.');

    var earn = r.earn ? h('div', { class: 'rv-kpis' },
      h('div', { class: 'rv-kpi' }, h('b', {}, money(r.earn.earned)), h('span', {}, 'عمولات المسجّلين')),
      h('div', { class: 'rv-kpi' }, h('b', {}, money(r.earn.margin_due)), h('span', {}, 'نسبة إدارة النقلات (' + r.earn.margin_ops + ')')),
      h('div', { class: 'rv-kpi' }, h('b', {}, money(r.earn.paid)), h('span', {}, 'مدفوع له')),
      h('div', { class: 'rv-kpi' }, h('b', {}, money(r.earn.total_due)), h('span', {}, 'إجمالي المستحق')),
      h('div', { class: 'rv-kpi' }, h('b', {}, r.earn.activated + ' / ' + r.earn.recruits), h('span', {}, 'مسجّلين شغالين'))) : null;

    return h('section', { class: 'rv-panel' },
      h('div', { class: 'rv-panel-h' },
        h('h3', { class: 'rv-h3' }, r.name + ' · ' + r.code),
        badge(LBL[r.state] || r.state, TONE[r.state] || 'neutral'),
        h('button', { type: 'button', class: 'chip', onclick: function () { onClose && onClose(); } }, 'إغلاق')),
      earn,
      h('h4', { class: 'rv-h3' }, 'شغل مفتوح (' + r.open.count + ')'), openList,
      h('h4', { class: 'rv-h3' }, 'واقف مستني تصرف (' + r.stopped.count + ')'), stopList);
  }

  async function pageAgentRoom(main) {
    var d;
    try { d = await api('agent-room'); }
    catch (e) { main.append(h('p', { class: 'err' }, tr(e.message))); return; }

    var pick = '', tab = 'task', filter = '';
    var seen = {};
    var timer = null, countdown = REFRESH_MS / 1000;

    var head = h('div', { class: 'rv-head' },
      h('h1', { class: 'dz-h1' }, 'غرفة الوكلاء'),
      h('p', { class: 'muted rv-sub' }, 'النهاردة إيه اللي محتاج تصرف؟ — بيتحدّث لوحده كل ٣٠ ثانية من نفس البيانات.'));

    var live = h('div', { class: 'rv-live' }, h('span', { class: 'rv-dot' }), h('span', {}, 'آخر تحديث ' + new Date(d.at).toLocaleTimeString(dzLoc())));
    var kpis = h('div', { class: 'rv-kpis' },
      h('div', { class: 'rv-kpi' }, h('b', {}, String(d.totals.stopped)), h('span', {}, 'بند واقف مستني تصرف')),
      h('div', { class: 'rv-kpi' }, h('b', {}, String(d.totals.open_trips)), h('span', {}, 'نقلة شغالة')),
      h('div', { class: 'rv-kpi' }, h('b', {}, String(d.totals.agents)), h('span', {}, 'وكيل (' + d.totals.on + ' نشط)')),
      d.money ? h('div', { class: 'rv-kpi' }, h('b', {}, money(d.totals.total_due)), h('span', {}, 'إجمالي المستحق ليهم')) : null);

    var tabsEl = h('div', { class: 'rv-tabs' });
    var view = h('div', { class: 'rv-view' });
    main.append(head, live, kpis, tabsEl, view);

    function tasks(d) {
      var out = [];
      d.rows.forEach(function (r) {
        r.stopped.items.forEach(function (s) {
          out.push({ id: r.code + '|' + s.code + '|' + s.kind, agent_code: r.code, agent_name: r.name, kind: s.kind, label: s.label, code: s.code, days: s.days, at: s.at });
        });
      });
      return out.sort(function (a, b) { return (b.days || 0) - (a.days || 0); }).slice(0, 12);
    }

    function events(d) {
      var out = [];
      d.rows.forEach(function (r) {
        r.stopped.items.forEach(function (s) {
          out.push({ id: r.code + '|stop|' + s.code + '|' + s.kind, at: s.at, agent_code: r.code, agent_name: r.name,
            tone: (s.days || 0) >= 3 ? 'bad' : 'warn', when: age(s.days), text: s.kind + (s.label ? ' — ' + s.label : '') + ' (لسه واقف)' });
        });
        r.open.trips.forEach(function (t) {
          out.push({ id: r.code + '|open|' + t.code, at: t.date, agent_code: r.code, agent_name: r.name,
            tone: 'info', when: day(t.date), text: 'نقلة ' + t.code + ' ' + (t.status || '') + ' — ' + (t.from || '') + ' ← ' + (t.to || '') + (t.via ? ' · ' + t.via : '') });
        });
        if (r.last) out.push({ id: r.code + '|last|' + r.last, at: r.last, agent_code: r.code, agent_name: r.name,
          tone: 'good', when: day(r.last), text: 'آخر حركة مسجّلة على الوكيل' });
      });
      return out.sort(function (a, b) { return String(b.at || '').localeCompare(String(a.at || '')); }).slice(0, 40);
    }

    function drawTabs() {
      var items = [['task', 'المهمة'], ['all', 'كل الوكلاء']];
      tabsEl.replaceChildren.apply(tabsEl, items.map(function (x) {
        return h('button', { type: 'button', class: 'rv-tab' + (tab === x[0] ? ' on' : ''), onclick: function () { tab = x[0]; drawTabs(); draw(); } }, x[1]);
      }));
    }

    function draw() {
      view.replaceChildren();
      var rows = d.rows.filter(function (r) { return !filter || r.state === filter; });
      if (tab === 'all') {
        view.append(h('div', { class: 'rv-chips' }, [['', 'الكل'], ['on', 'شغال'], ['wait', 'واقف'], ['off', 'موقوف'], ['idle', 'خامل']].map(function (c) {
          return h('button', { type: 'button', class: 'chip' + (filter === c[0] ? ' on' : ''), onclick: function () { filter = c[0]; draw(); } }, c[1]);
        })), table(rows, function (c) { pick = c; tab = 'task'; drawTabs(); draw(); }));
        return;
      }
      var tl = events(d);
      var fresh = {};
      tl.forEach(function (e) { if (!seen[e.id]) fresh[e.id] = 1; });
      view.append(
        h('h2', { class: 'rv-h2' }, 'محتاج تصرف (' + d.totals.stopped + ')'),
        taskCards(tasks(d), function (c) { pick = c; draw(); }),
        h('h2', { class: 'rv-h2' }, 'خط زمني حي'),
        timeline(tl, seen),
        h('h2', { class: 'rv-h2' }, 'الوكلاء'),
        agentCards(rows, pick, function (c) { pick = (pick === c ? '' : c); draw(); }));
      if (pick) {
        var one = d.rows.filter(function (r) { return r.code === pick; })[0];
        if (one) view.append(detail(one, function () { pick = ''; draw(); }));
      } else {
        view.append(h('p', { class: 'muted rv-hint' }, 'اضغط على كارت وكيل تشوف شغله المفتوح واللي واقف عنده.'));
      }
      tl.forEach(function (e) { seen[e.id] = 1; });
    }

    async function reload() {
      try {
        var nd = await api('agent-room');
        d = nd;
        live.replaceChildren(h('span', { class: 'rv-dot' }), h('span', {}, 'آخر تحديث ' + new Date(d.at).toLocaleTimeString(dzLoc())));
        draw();
      } catch (e) { /* الشبكة وقعت: نسيب آخر نسخة معروضة */ }
    }

    function tick() {
      if (document.hidden) return;
      countdown -= 1;
      if (countdown <= 0) { countdown = REFRESH_MS / 1000; reload(); }
    }

    drawTabs(); draw();
    timer = setInterval(tick, 1000);
    var mo = new MutationObserver(function () {
      if (!document.body.contains(main)) { clearInterval(timer); mo.disconnect(); }
    });
    mo.observe(document.body, { childList: true, subtree: false });
  }

  window.pageAgentRoom = pageAgentRoom;
})();
