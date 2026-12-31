'use strict';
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

// EX-000060 (2026-12-12) — شريط الأقسام الجديد + شاشة «المحادثة والقرارات» على تيست.
// الشريط يأخذ أقسامه من السيرفر (جدول dept + can())، فلا قسم مثبت في الكود،
// وغير المسموح له لا يصله القسم في الرد أصلًا — لا مخفي بـCSS.
(function () {
  const DEC = 'EX-000060';
  const st = { nav: null, navReq: null, thread: null, busy: false };
  const I = {
    chat: ['M4 5h16v11H9l-5 4z', 'M8 10h8'],
    browser: ['M3 5h18v14H3z', 'M3 9h18', 'M7 7h.01', 'M10 7h.01'],
    admin: ['M12 3l9 5v8l-9 5-9-5V8z', 'M3 8l9 5 9-5'],
    features: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
    audit: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M8.5 12.5l2.5 2.5 4.5-5'],
    it: ['M4 4h16v12H4z', 'M8 20h8', 'M12 16v4'],
    marketing: ['M4 9v6h3l7 4V5L7 9z', 'M17 8a5 5 0 0 1 0 8'],
    content: ['M6 3h9l4 4v14H6z', 'M9 12h7', 'M9 16h7'],
    sales: ['M3 20h18', 'M6 20V9', 'M12 20V4', 'M18 20v-7'],
    operations: ['M3 7h11v8H3z', 'M14 10h4l3 3v2h-7z', 'M7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M17 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
    accounting: ['M5 3h13a1 1 0 0 1 1 1v17H6a2 2 0 0 1-2-2V4a1 1 0 0 1 1-1z', 'M12 3v18', 'M7 8h3', 'M14 8h3'],
    users: ['M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'],
    bot: ['M12 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M5 21a7 7 0 0 1 14 0', 'M4 11h16'],
    image: ['M3 5h18v14H3z', 'M8 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M21 16l-5-5-6 6'],
    file: ['M14 3H7v18h10V8z', 'M14 3v5h5'],
    mic: ['M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3z', 'M5 11a7 7 0 0 0 14 0', 'M12 18v3'],
    send: ['M19 12H5', 'M11 6l-6 6 6 6'],
    more: ['M6 12h.01', 'M12 12h.01', 'M18 12h.01'],
    search: ['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M21 21l-4.3-4.3']
  };
  const ic = (k, s) => icon(I[k] || I.chat, s || 18);
  const esc = (s) => String(s == null ? '' : s);

  function nav() {
    if (st.nav) return Promise.resolve(st.nav);
    if (st.navReq) return st.navReq;
    st.navReq = api('convo/nav').then((d) => { st.nav = (d && d.items) || []; return st.nav; }).catch((e) => { st.navReq = null; throw e; });
    return st.navReq;
  }

  function activeKey() {
    const h2 = String(location.hash || '');
    if (h2.indexOf('#/conversation') === 0) return 'conversation';
    const m = h2.match(/^#\/sec\/([^/]+)/);
    return m ? m[1] : '';
  }

  function paintBar(el) {
    if (!st.nav) return;
    const cur = activeKey();
    el.replaceChildren();
    for (const it of st.nav) {
      if (!it.can) continue;                       // لا صلاحية = لا قسم في الشريط أصلًا
      el.append(h('a', { href: it.href, class: cur === it.key ? 'on' : '', title: it.label, 'aria-current': cur === it.key ? 'page' : null },
        ic(it.key, 17), h('span', { class: 'lb' }, it.label)));
    }
    if (!el.children.length) el.append(h('span', { class: 'dzsec-wait' }, 'لا قسم مسموح لحسابك بعد.'));
  }

  // EX-000063: تنبيه النسخ الأحمر ثابت فوق — ندي الترويسة مساحة تحته بدل ما يغطيها
  function fixAlert() {
    try {
      const a = document.getElementById('bk-alert-top'); if (!a) return;
      const hh = Math.round(a.getBoundingClientRect().height) || 38;
      document.body.style.paddingTop = hh + 'px';
      for (const sel of ['.sys-top', '.mtop']) { const el = document.querySelector(sel); if (el) el.style.top = hh + 'px'; }
    } catch (e) {}
  }
  setTimeout(fixAlert, 0); setTimeout(fixAlert, 400); setTimeout(fixAlert, 1500);
  function bar() {
    const el = h('div', { class: 'dzsec', id: 'dzsec', role: 'navigation', 'aria-label': 'أقسام النظام' }, h('span', { class: 'dzsec-wait' }, 'بتحميل الأقسام…'));
    nav().then(() => paintBar(el)).catch(() => { el.replaceChildren(h('span', { class: 'dzsec-wait' }, 'تعذر تحميل الأقسام — حدّث الصفحة')); });
    return el;
  }
  window.addEventListener('hashchange', () => { const el = document.getElementById('dzsec'); if (el) paintBar(el); });

  function hhmm(iso) { try { return new Intl.DateTimeFormat(dzLoc(), { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }).format(new Date(iso)); } catch (e) { return ''; } }
  function dayLabel(iso) { try { return new Intl.DateTimeFormat(dzLoc(), { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }).format(new Date(iso)); } catch (e) { return ''; } }

  function bubble(m) {
    const mine = m.side === 'user';
    const wrap = h('div', { class: 'cv-m ' + (mine ? 'user' : 'bot') });
    if (m.kind === 'attach') {
      const meta = m.meta || {};
      wrap.append(h('div', { class: 'cv-b' }, h('div', { class: 'cv-att' }, h('i', {}, ic('image', 20)),
        h('div', {}, h('b', { style: 'display:block;font-size:12.5px' }, esc(meta.name || 'مرفق')), h('small', { style: 'opacity:.75' }, esc(meta.note || '')))), h('div', { style: 'margin-top:7px' }, esc(m.body))));
      return wrap;
    }
    if (m.kind === 'reply') {
      const meta = m.meta || {};
      wrap.append(h('div', { class: 'cv-b' }, meta.quote ? h('div', { class: 'cv-q' }, 'ردًا على: ' + esc(meta.quote)) : null, h('div', {}, esc(m.body))));
      if (meta.reaction) wrap.append(h('div', { class: 'cv-rx' }, meta.reaction + ' ١'));
      return wrap;
    }
    if (m.kind === 'decision') {
      const meta = m.meta || {};
      wrap.classList.add('cv-cardwrap');
      wrap.append(h('div', { class: 'cv-card' },
        h('div', { class: 'h' }, h('b', {}, 'قرار رقم ', h('span', { class: 'cv-code', dir: 'ltr' }, esc(meta.code || DEC))), h('span', { class: 'cv-st wait' }, esc(meta.state || 'مفتوح'))),
        h('div', { style: 'font-size:13px;color:var(--ink);line-height:1.7' }, esc(meta.title)),
        h('div', { class: 'cv-meta' }, 'المرجع: سجل القرارات (sys_decisions) · الشاشة بتقراه ومبتعدّلش فيه')));
      return wrap;
    }
    if (m.kind === 'proof') {
      wrap.classList.add('cv-cardwrap');
      wrap.append(h('div', { class: 'cv-card' },
        h('div', { class: 'h' }, h('b', {}, 'الإثبات'), h('span', { class: 'cv-st' }, 'لا إثبات بعد')),
        h('div', { style: 'font-size:13px;color:var(--ink)' }, esc(m.body)),
        null));
      return wrap;
    }
    wrap.append(h('div', { class: 'cv-b' }, esc(m.body)));
    return wrap;
  }

  function typing() {
    const b = h('div', { class: 'cv-b' }, h('div', { class: 'cv-typing' }, h('span', {}, 'بيكتب…'), h('i', {}), h('i', {}), h('i', {})));
    return h('div', { class: 'cv-m bot', id: 'cv-typing' }, b);
  }

  function page(main) {
    const list = h('div', { class: 'cv-list', id: 'cv-list' }, h('div', { class: 'cv-day' }, 'بتحميل المحادثة…'));
    const ta = h('textarea', { rows: 1, placeholder: 'اكتب رسالة... أو ابعت صورة أو ملف', 'aria-label': 'اكتب رسالة', style: 'height:56px' });
    const sendB = h('button', { class: 'cv-send', type: 'button', title: 'إرسال', 'aria-label': 'إرسال' }, ic('send', 20));
    const jump = () => { list.scrollTop = list.scrollHeight; };

    function add(m) { const el = bubble(m); list.append(el); jump(); return el; }
    async function submit() {
      const text = String(ta.value || '').trim();
      if (!text || st.busy) return;
      st.busy = true; ta.value = ''; ta.style.height = '56px'; sendB.hidden = true;
      add({ side: 'user', kind: 'text', body: text });
      const t = typing(); list.append(t); jump();
      try {
      try {
        const resp = await fetch('/api/convo/stream', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: JSON.stringify({ body: text }) });
        if (!resp.ok) throw new Error(resp.status === 403 ? 'شاشة المحادثة ليست من صلاحيتك.' : 'تعذر إرسال الرسالة');
        const rd = resp.body.getReader(), dec = new TextDecoder();
        let buf = '', live = null;
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
            if (chunk.indexOf('data:') !== 0) continue;
            let j = null; try { j = JSON.parse(chunk.slice(5).trim()); } catch (e) { continue; }
            if (j.delta) {
              if (!live) { t.remove(); live = add({ side: 'assistant', kind: 'text', body: '' }); }
              const b = live.querySelector('.cv-b'); b.textContent += j.delta; list.scrollTop = list.scrollHeight;
            }
            if (dzErrOf(j)) { t.remove(); toast(tr(dzErrOf(j))); }
            if (j.done) { if (!live) { t.remove(); } }
          }
        }
        if (!live) t.remove();
      } catch (e) { t.remove(); (e && e.cancelled) || toast(tr(e.message)); }
      } catch (e) { t.remove(); (e && e.cancelled) || toast(tr(e.message)); }
      finally { st.busy = false; ta.focus(); }
    }
    sendB.addEventListener('click', submit);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } });
    ta.addEventListener('input', () => { ta.style.height = '56px'; ta.style.height = Math.min(132, ta.scrollHeight) + 'px'; sendB.hidden = !String(ta.value || '').trim(); });
    sendB.hidden = true;
    const notYet = (what) => () => toast(tr(what + ' لم يُوصل بعد في هذه الشاشة.'));
    const ico = (k, label, msg) => h('button', { class: 'cv-ico', type: 'button', title: label, 'aria-label': label, onclick: notYet(msg) }, ic(k, 18));

    const chat = h('div', { class: 'cv-chat' },
      h('div', { class: 'cv-hd' },
        h('div', { class: 'cv-av' }, ic('bot', 20)),
        h('div', { style: 'flex:1;min-width:0' }, h('b', {}, 'مساعد ديزيل'), h('small', { id: 'cv-state' }, h('span', { class: 'cv-dot' }), 'بيسأل السيرفر…')),
        h('button', { class: 'cv-sidebtn', type: 'button', title: 'كيف تعمل المحادثة', onclick: () => { const sd = document.querySelector('.cv-side'); if (sd) sd.classList.toggle('cv-open'); } }, 'كيف تعمل'),
        h('button', { class: 'cv-ico', type: 'button', title: 'خيارات', 'aria-label': 'خيارات', onclick: () => toast('لا خيارات في هذه الشاشة بعد.') }, ic('more', 18)),
        h('button', { class: 'cv-ico', type: 'button', title: 'بحث في المحادثة', 'aria-label': 'بحث في المحادثة', onclick: () => toast('البحث في المحادثة لم يُوصل بعد.') }, ic('search', 18))),
      h('div', { class: 'cv-note', id: 'cv-note' }, 'بيسأل السيرفر عن حالة المساعد…'),
      list,
      h('div', { class: 'cv-cmp' }, ico('image', 'إرفاق صورة', 'رفع الصور'), ico('file', 'إرفاق ملف', 'رفع الملفات'), ico('mic', 'رسالة صوتية', 'الصوت'), h('div', { class: 'cv-box' }, ta, sendB)));

    const decBox = h('div', { class: 'cv-dec' }, h('div', { class: 'muted', style: 'font-size:12px' }, 'يُحمَّل…'));
    // EX-000063 (قرار محمد): لوحة «إزاي المحادثة بتشتغل» قابلة للطي — مفتوحة افتراضيًا على الكمبيوتر، مقفولة على الموبايل، والحالة محفوظة لكل مستخدم
    const SIDE_KEY = 'dz.convo.side.open';
    const stogTxt = h('span', { class: 'cv-stogtxt' }, 'كيف تعمل المحادثة');
    const stogIc = h('i', { class: 'cv-stogic' }, '⌃');
    const sideToggle = h('button', { class: 'cv-stoggle', type: 'button', 'aria-expanded': 'true', title: 'اقفل اللوحة', 'aria-label': 'اقفل اللوحة', onclick: () => {
      if (window.innerWidth < 900) { side.classList.toggle('cv-open'); return; }
      setSide(!sideOpen);
    } }, stogTxt, stogIc);
    const sideBody = h('div', { class: 'cv-sbody' },
      h('div', { class: 'cv-s' },
        h('p', {}, 'ليس شات فقط — كل شيء يتحول إلى قرار برقم، والقرار يُنفّذ ويُسجل.'),
        h('div', { class: 'cv-chain' }, ['محادثة', 'قرار برقم', 'تنفيذ', 'إثبات', 'يتسجل'].map((x, i) => h('span', {}, (i ? '← ' : '') + x))),
        h('ul', { class: 'cv-steps' },
          h('li', {}, h('i', {}, '1'), h('div', {}, h('b', {}, 'محادثة'), ' — تتحدث عاديًا، وترسل صورة أو ملفًا أو فويس.')),
          h('li', {}, h('i', {}, '2'), h('div', {}, h('b', {}, 'قرار برقم'), ' — كل قرار يصدر برقم، ولا يُنفَّذ شيء من غيره.')),
          h('li', {}, h('i', {}, '3'), h('div', {}, h('b', {}, 'تنفيذ'), ' — العمل يسير من أداة النشر، وليس يدويًا على الملفات.')),
          h('li', {}, h('i', {}, '4'), h('div', {}, h('b', {}, 'إثبات'), ' — بعد كل تنفيذ صورة ولوج، وليس كلامًا.')),
          h('li', {}, h('i', {}, '5'), h('div', {}, h('b', {}, 'يتسجل'), ' — القرار والتنفيذ والإثبات في سجل واحد بالرقم.')))),
      h('div', { class: 'cv-s' },
        h('h4', {}, 'مستعرض'),
        h('p', {}, 'تفتح منه أي موقع دون أن تترك ديزيل، ويستخدمه المساعد ويعرض لك الصفحة في المحادثة.'),
        h('p', { style: 'margin-top:6px;color:#8a5a10' }, 'لم يُبنَ بعد — القسم موجود في الشريط فقط.')),
      h('div', { class: 'cv-s' }, h('h4', {}, 'آخر القرارات'), decBox));
    const side = h('div', { class: 'cv-side' }, h('div', { class: 'cv-shead' }, sideToggle), sideBody);
    let sideOpen = !(window.innerWidth < 900);
    try { const sv = localStorage.getItem(SIDE_KEY); if (sv === 'open' || sv === 'closed') sideOpen = sv === 'open'; } catch (e) {}
    const applySide = () => {
      side.classList.toggle('cv-closed', !sideOpen);
      cvRoot.classList.toggle('cv-sideclosed', !sideOpen);
      sideToggle.setAttribute('aria-expanded', sideOpen ? 'true' : 'false');
      const lbl = sideOpen ? 'اقفل اللوحة' : 'افتح اللوحة';
      sideToggle.title = lbl; sideToggle.setAttribute('aria-label', lbl);
      stogIc.textContent = sideOpen ? '⌃' : '⌄';
      setTimeout(fit, 40);
    };
    const setSide = (v) => { sideOpen = !!v; try { localStorage.setItem(SIDE_KEY, sideOpen ? 'open' : 'closed'); } catch (e) {} applySide(); };


    document.body.classList.add('dz-convo');
    // شريط «نسخة جديدة» يتنقل في التدفق تحت الترويسة وفوق شريط الأقسام — لا فوق رأس المستخدم
    const placeUpd = () => { try { const ub = document.querySelector('.dz-upd-bar'); const host = document.getElementById('dzsec-host'); if (ub && host && host.parentNode && ub.parentNode !== host.parentNode) host.parentNode.insertBefore(ub, host); } catch (e) {} };
    setTimeout(placeUpd, 200); setTimeout(placeUpd, 1200); setTimeout(placeUpd, 3000);
    const cvRoot = h('div', { class: 'cv' }, chat, side);
    main.replaceChildren(cvRoot);
    const fit = () => { try { const t = chat.getBoundingClientRect().top; const mob = window.innerWidth < 900; const max = window.innerHeight - t - (mob ? 132 : 16); if (max > 340) { if (chat.offsetHeight > max) chat.style.height = max + 'px'; if (!mob) side.style.maxHeight = side.classList.contains('cv-closed') ? '' : Math.max(260, max) + 'px'; } } catch (e) {} };
    setTimeout(fit, 0); window.addEventListener('resize', fit); setTimeout(fit, 600);
    applySide(); window.addEventListener('resize', () => { applySide(); });

    // EX-000062: على الموبايل المحادثة بتاخد المساحة بين الترويسة وشريط الأقسام وبين آخر الشاشة (أو الكيبورد)
    const isMob = () => window.innerWidth < 900;
    const placeChat = () => {
      try {
        if (!isMob()) { document.documentElement.style.removeProperty('--cv-top'); document.documentElement.style.removeProperty('--cv-bottom'); return; }
        const host = document.getElementById('dzsec-host');
        const r = host ? host.getBoundingClientRect() : null;
        const top = r && r.bottom > 0 ? Math.round(r.bottom) : 136;
        document.documentElement.style.setProperty('--cv-top', Math.max(56, top) + 'px');
      } catch (e) {}
    };
    const kbFit = () => {
      try {
        const vv = window.visualViewport; if (!vv) return;
        const gap = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
        document.documentElement.style.setProperty('--cv-bottom', (isMob() ? gap : 0) + 'px');
        list.scrollTop = list.scrollHeight;
      } catch (e) {}
    };
    placeChat(); setTimeout(placeChat, 300); setTimeout(placeChat, 1200);
    window.addEventListener('resize', placeChat);
    window.addEventListener('scroll', placeChat, { passive: true });
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', kbFit); window.visualViewport.addEventListener('scroll', kbFit); }

    // EX-000061: حالة المساعد تأتي من السيرفر — والشاشة لا تدّعي أنها موصولة
    api('convo/status').then((stt) => {
      const stEl = document.getElementById('cv-state'), nt = document.getElementById('cv-note');
      if (stt && stt.ready) {
        if (stEl) stEl.textContent = 'موصول بـ' + (stt.provider || 'المزوّد') + (stt.model ? ' · ' + stt.model : '');
        if (nt) nt.textContent = 'المساعد موصول بمزود النموذج، والردود تأتي منه حرفًا وراء حرف. والرسائل القديمة أدناه عيّنة.';
      } else {
        if (stEl) stEl.textContent = 'مستني مفتاح المزوّد — الردود تحت عيّنة';
        if (nt) nt.textContent = 'المساعد ينتظر مفتاح المزود. والرسائل أدناه عيّنة لترى الشكل — لا رد حقيقي، ولا شيء يُنفّذ من هذه الشاشة.';
      }
    }).catch(() => {});

    api('convo/thread').then((d) => {
      st.thread = d;
      list.replaceChildren();
      const msgs = (d && d.messages) || [];
      if (msgs.length) list.append(h('div', { class: 'cv-day' }, 'النهاردة — ' + dayLabel(msgs[0].at)));
      for (const m of msgs) list.append(bubble(m));
      jump();
      const rows = (d && d.decisions) || [];
      decBox.replaceChildren();
      if (!rows.length) decBox.append(h('div', { class: 'muted', style: 'font-size:12px' }, 'سجل القرارات فاضي'));
      for (const r of rows) {
        const okk = /منفّذ|اتنفذ|تم/.test(String(r.status || ''));
        decBox.append(h('a', { href: '#/decisions' },
          h('span', { class: 'cv-st ' + (okk ? 'ok' : '') }, esc(r.status || '—')),
          h('span', { style: 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, esc(r.title || '')),
          h('span', { class: 'cv-code', dir: 'ltr', style: 'font-size:11px' }, esc(r.code))));
      }
    }).catch((e) => { list.replaceChildren(h('p', { class: 'err', style: 'padding:12px' }, tr(e.message))); });
    setTimeout(() => ta.focus(), 50);
  }

  function section(main, key) {
    document.body.classList.remove('dz-convo');
    const it = (st.nav || []).find((x) => x.key === key);
    const label = it ? it.label : key;
    const pages = (it && it.pages) || [];
    const body = pages.length
      ? h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px' }, pages.map((p) => h('a', { class: 'btn ghost sm', href: '#/' + p.key }, p.label)))
      : h('p', { class: 'muted' }, key === 'browser' ? 'المستعرض لم يُبنَ بعد. والشريط والصلاحية أُنجزا في EX-000060، والشاشة نفسها تأتي بعد ذلك.' : key === 'hq' ? 'المقر ثلاثي الأبعاد قادم. وأُضيف القسم في الشريط بصلاحية خاصة (dept-hq للمالك)، والشاشة نفسها لم تُبنَ بعد.' : 'لا شاشات جاهزة في هذا القسم بعد، أو ليست من صلاحيتك.');
    main.replaceChildren(h('div', { class: 'card', style: 'max-width:760px' },
      h('h2', { style: 'margin:0 0 6px;font-size:19px;color:var(--ink)' }, label),
      h('p', { class: 'muted', style: 'margin:0' }, 'هذا القسم لم يُبنَ كشاشة بعد. وما أُنجز في EX-000060: القسم في الشريط، وصلاحيته في جدول الصلاحيات (للمالك فقط حتى تُفوّض).'),
      h('p', { class: 'muted', style: 'margin:10px 0 0;font-size:12.5px' }, 'الشاشات الموجودة الآن تحت هذا القسم:'),
      body,
      h('p', { style: 'margin:14px 0 0' }, h('a', { class: 'btn ghost sm', href: '#/conversation' }, '→ المحادثة والقرارات'))));
  }

  window.DZSEC = { bar, page, section, DEC };
})();
