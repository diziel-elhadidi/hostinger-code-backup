'use strict';
/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
/* ٢٠ ديسمبر ٢٠٢٦: كانت بتنادي نفسها (dzErrOf جوه dzErrOf) فبتلف لحد ما الـstack يقع على أي خطأ سيرفر — اتصلحت */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  if (j && j.error) return String(j.error);
  return '';
};

// صفحة دردشة الرحلة — الواجهة. بتكلّم /api/chat/* (سيرفر chat.js).
// ٢٠ ديسمبر ٢٠٢٦: شكل وسلوك زي واتساب (فقاعات · علامات · رد · مرفقات · بحث · ثيم) — نفس المسارات ونفس الصلاحيات.
(function () {
  var OP = (new URLSearchParams(location.search).get('op') || '').trim();
  var GID = (new URLSearchParams(location.search).get('g') || '').trim();
  var BASE = 'chat/' + encodeURIComponent(OP) + (GID ? '/g/' + encodeURIComponent(GID) : '');
  var $ = function (id) { return document.getElementById(id); };
  var state = {
    me: null, lastId: 0, op: null, timer: null, sending: false, denied: false, quick: [],
    atBottom: true, fresh: 0, lastDay: '', reply: null, msgs: {}, sub: '', typingT: null,
    search: { on: false, hits: [], idx: -1 }, pv: null, rec: null
  };

  function toast(msg, err) {
    var t = $('toast'); if (!t) return; t.textContent = msg; t.className = 'on' + (err ? ' err' : '');
    clearTimeout(t._h); t._h = setTimeout(function () { t.className = ''; }, err ? 5000 : 2600);
  }
  function el(tag, cls, txt) { var d = document.createElement(tag); if (cls) d.className = cls; if (txt != null) d.textContent = txt; return d; }

  // ===== الوقت والتواريخ: ١٢ ساعة عربي =====
  function hhmm(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    try { return d.toLocaleTimeString(dzLoc(), { hour: '2-digit', minute: '2-digit', hour12: true }); } catch (e) {
      var h = d.getHours() % 12; if (!h) h = 12; return h + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + (d.getHours() < 12 ? 'ص' : 'م');
    }
  }
  function fullStamp(iso) { try { return new Date(iso).toLocaleString(dzLoc(), { dateStyle: 'medium', timeStyle: 'short' }); } catch (e) { return hhmm(iso); } }
  function keyOfDate(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function dayKey(iso) { var d = new Date(iso); if (isNaN(d)) return ''; return keyOfDate(d); }
  function dayLabel(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var t = new Date(); var y = new Date(Date.now() - 864e5);
    var k = dayKey(iso);
    if (k === keyOfDate(t)) return 'اليوم';
    if (k === keyOfDate(y)) return 'أمس';
    try { return d.toLocaleDateString(dzLoc(), { day: 'numeric', month: 'long', year: (d.getFullYear() === t.getFullYear() ? undefined : 'numeric') }); } catch (e) { return k; }
  }
  function fmtDur(sec) { sec = Math.max(0, Math.round(+sec || 0)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + String(s).padStart(2, '0'); }
  function fmtSize(n) { n = +n || 0; if (n > 1048576) return (n / 1048576).toFixed(1) + ' ميجا'; if (n > 1024) return Math.round(n / 1024) + ' كيلو'; return n + ' بايت'; }

  // FETCH-CAP (١ يناير ٢٠٢٧): fetch من غير سقف ممكن يعلّق للأبد، وأي زرار مستنيه بيفضل مقفول.
  var CHAT_FETCH_CAP_MS = 20000;
  function chatFetch(url, opt) {
    var ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var tid = ac ? setTimeout(function () { try { ac.abort(); } catch (e) { } }, CHAT_FETCH_CAP_MS) : 0;
    var o = opt || {};
    var pr = fetch(url, Object.assign({}, o, ac ? { signal: ac.signal } : {}));
    return pr.then(function (v) { clearTimeout(tid); return v; }, function (e) { clearTimeout(tid); if (e && e.name === 'AbortError') throw new Error('السيرفر بطيء — جرّب تاني.'); throw e; });
  }
  function api(path, opt) {
    opt = opt || {};
    var ac = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var tid = ac ? setTimeout(function () { try { ac.abort(); } catch (e) { } }, CHAT_FETCH_CAP_MS) : 0;
    var pr = fetch('/api/' + path, {
      method: opt.method || 'GET',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'x-app-area': 'chat' },
      body: opt.body ? JSON.stringify(opt.body) : undefined,
      signal: ac ? ac.signal : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(dzErrOf(j) || ('خطأ ' + r.status)); e.status = r.status; e.data = j;
          // DRIVER-CHAT-403-SPINNER: السواق غير المؤكَّد بياخد ٤٠٣ ومعاها pv_locked (codes.js:176).
          //   الكود كان بيتجاهلها ويعرض رسالة «لست من أطراف الرحلة» أو يفضل على سبينر «جاري التحميل».
          e.pvLocked = !!(j && (j.pv_locked || (j.data && j.data.pv_locked) || (j.details && j.details.pv_locked)));
          throw e; }
        return j;
      });
    });
    // السقف بيتشال في كل الأحوال، والسقف بيظهر للمستخدم كرسالة مفهومة
    return pr.then(function (v) { clearTimeout(tid); return v; }, function (e) {
      clearTimeout(tid);
      if (e && e.name === 'AbortError') throw new Error('السيرفر بطيء — جرّب تاني.');
      throw e;
    });
  }

  // ===== الثيم: فاتح/غامق/حسب الجهاز — نفس مفتاح التطبيق dz-prefs.theme =====
  var PREF = (function () { try { return JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; } catch (e) { return {}; } })();
  var themePref = ['light', 'dark', 'system'].indexOf(PREF.theme) >= 0 ? PREF.theme : 'dark';
  function applyTheme() {
    var eff = themePref === 'system' ? ((window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light') : themePref;
    document.documentElement.dataset.theme = eff;
    var b = $('themebtn'); if (b) b.textContent = 'الثيم: ' + (eff === 'dark' ? 'فاتح' : 'غامق');
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.content = eff === 'dark' ? '#061219' : '#0B2240';
  }
  function setTheme(p) {
    themePref = p; PREF.theme = p;
    try { localStorage.setItem('dz-prefs', JSON.stringify(PREF)); } catch (e) {}
    applyTheme();
    api('prefs', { method: 'PUT', body: { theme: p } }).catch(function () {});
  }

  function deniedScreen(title, sub, href, btn) {
    state.denied = true;
    var box = el('div', 'denied');
    box.appendChild(el('b', '', title)); box.appendChild(el('span', '', sub));
    var a = el('a', '', btn || 'رجوع للتطبيق'); a.href = href || '/'; box.appendChild(a);
    $('msgs').replaceChildren(box);
    $('composer').hidden = true;
    var ts = $('tripstrip'); if (ts) ts.hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.rule'), function (r) { r.hidden = true; });
    $('opline').textContent = OP || '';
    $('stchip').textContent = '—';
  }

  function renderTrip(op) {
    var line = (op.from_place ? op.from_place + ' ← ' + op.to_place : 'محادثة الرحلة');
    state.sub = line;
    $('tname').textContent = 'رحلة ' + op.code;
    $('opline').textContent = line;
    $('stchip').textContent = op.status || '';
    var strip = $('tripstrip'); strip.replaceChildren();
    var bits = [];
    if (op.from_place || op.to_place) bits.push(['المسار', (op.from_place || '—') + ' ← ' + (op.to_place || '—')]);
    if (op.cargo) bits.push(['البضاعة', op.cargo]);
    if (op.tons != null) bits.push(['الحمولة', op.tons + ' طن']);
    if (op.plate) bits.push(['الشاحنة', op.plate]);
    if (op.start_date) bits.push(['البداية', op.start_date]);
    bits.forEach(function (kv) {
      var s = document.createElement('span');
      var b = el('b', '', kv[1]);
      s.appendChild(document.createTextNode(kv[0] + ': ')); s.appendChild(b);
      strip.appendChild(s);
    });
  }

  // أيقونات SVG بدل الإيموجي (الإيموجي مش مضمون على كل الأجهزة)
  function icon(name, size) {
    var paths = {
      file: 'M6 3h7l5 5v13H6z|M13 3v5h5',
      lock: 'M6 10h12v10H6z|M9 10V7a3 3 0 016 0v3',
      pin: 'M12 21s7-6.3 7-11a7 7 0 10-14 0c0 4.7 7 11 7 11z|M12 10a2.4 2.4 0 100 .01',
      play: 'M8 5l11 7-11 7z',
      pause: 'M8 5v14|M16 5v14',
      reply: 'M9 7L4 12l5 5|M4 12h9a6 6 0 016 6v1',
      chat: 'M4 5h16v11H9l-5 4z'
    };
    var d = String(paths[name] || '').split('|');
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', size || 18); svg.setAttribute('height', size || 18);
    svg.setAttribute('fill', name === 'play' ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', name === 'play' ? '0' : '1.9');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    d.forEach(function (dd) { var p2 = document.createElementNS(SVG_NS, 'path'); p2.setAttribute('d', dd); svg.appendChild(p2); });
    return svg;
  }
  // ===== علامات القراءة: ✓ اتبعتت · ✓✓ اتوصلت · ✓✓ زرقا اتقرت =====
  var SVG_NS = 'http://www.w3.org/2000/svg';
  function tickIcon(status) {
    var w = status === 'sent' ? 12 : 17;
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + w + ' 11'); svg.setAttribute('width', w); svg.setAttribute('height', 11);
    function path(x) { var p = document.createElementNS(SVG_NS, 'path'); p.setAttribute('d', 'M' + x + ' 6.2 L' + (x + 2.6) + ' 9 L' + (x + 8) + ' 1.6'); p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.6'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); return p; }
    svg.appendChild(path(0));
    if (status !== 'sent') svg.appendChild(path(4.2));
    return svg;
  }
  function tickEl(status) {
    if (!status) return null;
    var s = el('span', 'tk ' + status);
    s.title = status === 'read' ? 'اتقرت' : (status === 'delivered' ? 'اتوصلت' : 'اتبعتت');
    s.appendChild(tickIcon(status));
    return s;
  }

  // ===== بناء الفقاعة =====
  function whoEl(m) { var w = el('div', 'who ' + (m.role || ''), m.who || ''); return w; }

  function quoteEl(m) {
    var q = el('div', 'quote');
    var body = el('div', 'qb');
    body.appendChild(el('b', '', (m.reply && m.reply.who) || 'رسالة'));
    body.appendChild(el('span', '', (m.reply && m.reply.snippet) || ''));
    q.appendChild(body);
    q.title = 'روح للرسالة الأصلية';
    q.addEventListener('click', function (ev) { ev.stopPropagation(); jumpTo(m.reply && m.reply.id); });
    return q;
  }

  function fileUrl(f) { return (f && (f.url || f.orig_url)) || ''; }

  function contentEl(m) {
    var k = m.kind || 'msg';
    if (k === 'img' && m.file) {
      var wrap = el('div', 'img-wrap');
      var a = document.createElement('a'); a.href = m.file.orig_url || m.file.url; a.target = '_blank'; a.rel = 'noopener';
      var im = document.createElement('img'); im.src = m.file.url; im.alt = 'صورة في المحادثة'; im.loading = 'lazy';
      a.appendChild(im); wrap.appendChild(a);
      return wrap;
    }
    if (k === 'voice' && m.file) return voiceEl(m);
    if (k === 'doc' && m.file) {
      var row = document.createElement('a'); row.className = 'doc-row'; row.href = m.file.url + '?dl=1'; row.target = '_blank'; row.rel = 'noopener';
      var dic = el('span', 'doc-ic'); dic.appendChild(icon('file', 17)); row.appendChild(dic);
      var meta = el('div');
      meta.appendChild(el('div', 'doc-nm', m.body || 'مستند'));
      meta.appendChild(el('div', 'doc-sz', fmtSize(m.file.size)));
      row.appendChild(meta);
      return row;
    }
    if (k === 'loc' && m.lat != null && m.lng != null) return locEl(m);
    var t = el('div', 'txt', m.body || '');
    return t;
  }

  // مشغل الصوت: شريط تقدم + مدة
  function voiceEl(m) {
    var wrap = el('div', 'voice');
    var btn = el('button', 'vplay'); btn.type = 'button'; btn.setAttribute('aria-label', 'تشغيل الرسالة الصوتية'); btn.appendChild(icon('play', 16));
    function setPlay(on) { btn.replaceChildren(icon(on ? 'pause' : 'play', 16)); }
    var track = el('div', 'vtrack');
    var bars = el('div', 'vbars');
    var n = 26, cells = [];
    for (var i = 0; i < n; i++) { var c = el('i'); c.style.height = (5 + ((i * 7) % 13)) + 'px'; bars.appendChild(c); cells.push(c); }
    track.appendChild(bars);
    var dur = el('span', 'vdur', fmtDur(m.dur));
    wrap.appendChild(btn); wrap.appendChild(track); wrap.appendChild(dur);

    var audio = new Audio(m.file.url); audio.preload = 'metadata';
    var total = +m.dur || 0;
    audio.addEventListener('loadedmetadata', function () { if (isFinite(audio.duration) && audio.duration > 0) { total = audio.duration; dur.textContent = fmtDur(total); } });
    function paint() {
      var p = total ? Math.min(1, (audio.currentTime || 0) / total) : 0;
      var fill = Math.round(p * cells.length);
      cells.forEach(function (c, idx) { c.className = idx < fill ? 'on' : ''; });
      if (audio.currentTime) dur.textContent = fmtDur(audio.currentTime);
    }
    btn.addEventListener('click', function () {
      if (audio.paused) { audio.play().then(function () { setPlay(true); }).catch(function () { toast('تعذر تشغيل التسجيل', true); }); }
      else { audio.pause(); setPlay(false); }
    });
    audio.addEventListener('timeupdate', paint);
    audio.addEventListener('ended', function () { setPlay(false); audio.currentTime = 0; paint(); dur.textContent = fmtDur(total); });
    track.addEventListener('click', function (ev) {
      var r = track.getBoundingClientRect(); if (!r.width || !total) return;
      var pos = (r.right - ev.clientX) / r.width;   // RTL: التقدم من اليمين للشمال
      audio.currentTime = Math.max(0, Math.min(total, pos * total)); paint();
    });
    return wrap;
  }

  // موقع على الخريطة (Leaflet محلي) + رابط خرائط جوجل
  function locEl(m) {
    var box = el('div', 'loc');
    var map = el('div', 'map'); box.appendChild(map);
    var cap = el('div', 'cap');
    var capL = el('span', 'capl'); capL.appendChild(icon('pin', 13)); capL.appendChild(document.createTextNode(' ' + (m.body || 'موقع على الخريطة'))); cap.appendChild(capL);
    var a = document.createElement('a'); a.href = 'https://www.google.com/maps?q=' + m.lat + ',' + m.lng; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'افتح في الخرائط';
    cap.appendChild(a); box.appendChild(cap);
    loadLeaflet().then(function (L) {
      var map2 = L.map(map, { zoomControl: false, attributionControl: false, dragging: false, scrollWheelZoom: false }).setView([m.lat, m.lng], 15);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(map2);
      L.circleMarker([m.lat, m.lng], { radius: 7, color: '#2E8FA8', fillColor: '#2E8FA8', fillOpacity: 1 }).addTo(map2);
      setTimeout(function () { try { map2.invalidateSize(); } catch (e) {} }, 200);
    }).catch(function () { map.style.display = 'none'; });
    return box;
  }
  var leafletP = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (!leafletP) leafletP = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = '/vendor/leaflet.js'; s.onload = function () { ok(window.L); }; s.onerror = function () { leafletP = null; no(new Error('تعذر تحميل الخريطة')); };
      document.head.appendChild(s);
    });
    return leafletP;
  }

  function bubble(m) {
    var mine = !!(state.me && m.role === state.me.role);
    var d = el('div', 'm ' + (m.kind === 'sys' ? 'sys' : (mine ? 'mine' : 'theirs')));
    d.dataset.id = m.id;
    var b = el('div', 'bub');
    if (m.reply) b.appendChild(quoteEl(m));
    b.appendChild(contentEl(m));
    var meta = el('div', 'meta');
    if (m.redacted) { var f = el('span', 'red'); f.title = 'اتحجب منها رقم/رابط'; f.appendChild(icon('lock', 11)); meta.appendChild(f); }
    meta.appendChild(el('span', 't', hhmm(m.at)));
    if (mine && m.kind !== 'sys') { var tk = tickEl(m.status || 'sent'); if (tk) meta.appendChild(tk); }
    b.appendChild(meta);
    if (!mine && m.kind !== 'sys') d.appendChild(whoEl(m));
    d.appendChild(b);
    if (!mine && m.kind !== 'sys') {
      var mb = el('button', 'more', '⋯'); mb.type = 'button'; mb.title = 'خيارات الرسالة';
      mb.addEventListener('click', function (ev) { ev.stopPropagation(); openMenu(m, d); });
      d.appendChild(mb);
      swipeReply(d, m);
    }
    return d;
  }

  // سحب الفقاعة لليمين = رد (زي واتساب)
  function swipeReply(node, m) {
    var sx = 0, sy = 0, dx = 0, active = false;
    node.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      if (window.getSelection && String(window.getSelection())) return;
      active = true; sx = e.clientX; sy = e.clientY; dx = 0; node.style.transition = 'none';
    });
    node.addEventListener('pointermove', function (e) {
      if (!active) return;
      dx = Math.max(0, e.clientX - sx);
      var dy = Math.abs(e.clientY - sy);
      if (dx > 8 && dx > dy) { node.style.transform = 'translateX(' + Math.min(70, dx * .5) + 'px)'; }
    });
    function end() {
      if (!active) return; active = false;
      node.style.transition = 'transform .16s'; node.style.transform = '';
      if (dx > 55) setReply(m);
      dx = 0;
    }
    node.addEventListener('pointerup', end);
    node.addEventListener('pointercancel', end);
    node.addEventListener('pointerleave', end);
  }

  // ===== قائمة الرسالة: رد · إبلاغ · حجب =====
  var RB_REASONS = ['إساءة أو تهديد', 'محتوى غير لائق', 'بيانات شخصية', 'احتيال أو نصب', 'رسائل مزعجة', 'أخرى'];
  function closeMenu() { var o = $('rbmenu'); if (o) o.remove(); }
  function openMenu(m, anchor) {
    closeMenu();
    var box = el('div', 'rbmenu'); box.id = 'rbmenu';
    box.appendChild(el('div', 'rbt', 'الرسالة من: ' + (m.who || '')));
    var rp = el('button', '', 'رد على الرسالة'); rp.type = 'button';
    rp.addEventListener('click', function () { closeMenu(); setReply(m); });
    var rb = el('button', '', 'الإبلاغ عن الرسالة'); rb.type = 'button';
    rb.addEventListener('click', function () { closeMenu(); reportMsg(m); });
    var bb = el('button', '', 'حجب ' + (m.who || 'المرسل')); bb.type = 'button';
    bb.addEventListener('click', function () { closeMenu(); blockUser(m); });
    box.appendChild(rp); box.appendChild(rb); box.appendChild(bb);
    anchor.appendChild(box);
  }
  function reportMsg(m) {
    var lines = RB_REASONS.map(function (x, i) { return (i + 1) + ') ' + x; }).join('\n');
    var pick = prompt('سبب الإبلاغ:\n' + lines + '\n\nاكتب الرقم:', '1');
    if (!pick) return;
    var reason = RB_REASONS[parseInt(pick, 10) - 1] || 'أخرى';
    api(BASE + '/report', { method: 'POST', body: { message_id: m.id, reason: reason } })
      .then(function (j) { toast('تم إرسال البلاغ — ' + (j.report || '')); })
      .catch(function (e) { toast(e.message, true); });
  }
  function blockUser(m) {
    if (!confirm('تحجب ' + (m.who || 'المرسل') + ' في المحادثة دي؟ رسايله هتختفي عندك.')) return;
    api(BASE + '/block', { method: 'POST', body: { role: m.role } })
      .then(function () { toast('تم الحجب — رسايله اتخفت'); reload(); })
      .catch(function (e) { toast(e.message, true); });
  }

  // ===== إضافة الرسائل + فواصل التاريخ + التمرير =====
  function atBottomNow() { var box = $('msgs'); return (box.scrollHeight - box.scrollTop - box.clientHeight) < 90; }
  function scrollBottom(smooth) { var box = $('msgs'); try { box.scrollTo({ top: box.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); } catch (e) { box.scrollTop = box.scrollHeight; } }
  function hideJump() { var j = $('jump'); if (j) j.hidden = true; state.fresh = 0; var n = $('jumpn'); if (n) { n.textContent = '0'; n.hidden = true; } }
  function showJump(n) {
    var j = $('jump'), b = $('jumpn'); if (!j) return;
    j.hidden = false;
    if (n > 0) { b.textContent = n > 99 ? '99+' : String(n); b.hidden = false; } else { b.hidden = true; }
  }

  function appendMsgs(list, opts) {
    opts = opts || {};
    var box = $('msgs');
    var empty = box.querySelector('.empty'); if (empty && list.length) empty.remove();
    var added = 0, fromOthers = 0;
    list.forEach(function (m) {
      if (box.querySelector('[data-id="' + m.id + '"]')) return;
      state.msgs[m.id] = m;
      var k = dayKey(m.at);
      if (k && k !== state.lastDay) {
        var sep = el('div', 'day'); sep.dataset.day = k; sep.appendChild(el('span', '', dayLabel(m.at)));
        box.appendChild(sep); state.lastDay = k;
      }
      box.appendChild(bubble(m));
      if (m.id > state.lastId) state.lastId = m.id;
      added++;
      if (!(state.me && m.role === state.me.role)) fromOthers++;
    });
    if (!added) return;
    var stick = opts.force || atBottomNow();
    if (stick) { scrollBottom(!!opts.smooth); state.atBottom = true; hideJump(); if (fromOthers || opts.force) markRead(); }
    else if (fromOthers) { state.fresh += fromOthers; showJump(state.fresh); }
    if (state.search.on) applySearch($('searchinp').value);
  }

  function markRead() {
    if (!state.lastId || state.mute) return;
    api(BASE + '/read', { method: 'POST', body: { last: state.lastId } }).catch(function () {});
  }

  // تعليم المحادثة غير مقروءة من الآخر (بيوقف التعليم التلقائي مؤقتًا لحد ما المستخدم يلمس الشاشة)
  function markUnreadAll() {
    api(BASE + '/unread', { method: 'POST', body: { last: 0 } })
      .then(function () {
        state.mute = true;
        clearTimeout(state.muteT);
        state.muteT = setTimeout(function () { state.mute = false; }, 120000);
        toast('المحادثة اتعلمت غير مقروءة');
        reload();
      })
      .catch(function (e) { toast((e && e.message) || 'تعذّر تعليمها غير مقروءة', true); });
  }

  function renderQuick() {
    var q = $('quick'); q.replaceChildren();
    var list = state.quick || [];
    if (!list.length) { q.hidden = true; return; }
    q.hidden = false;
    list.forEach(function (t) {
      var b = el('button', '', t); b.type = 'button';
      b.onclick = function () { send(t, true); };
      q.appendChild(b);
    });
  }

  // ===== الرد على رسالة =====
  function snippetOf(m) {
    var k = m.kind || 'msg';
    if (k === 'img') return '📷 صورة';
    if (k === 'voice') return '🎤 رسالة صوتية';
    if (k === 'doc') return '📎 مستند: ' + (m.body || '');
    if (k === 'loc') return '📍 موقع على الخريطة';
    return String(m.body || '').slice(0, 120);
  }
  function setReply(m) {
    if (!m) return;
    state.reply = m;
    $('quotedwho').textContent = 'رد على ' + (m.who || 'رسالة');
    $('quotedtxt').textContent = snippetOf(m);
    $('quoted').hidden = false;
    $('inp').focus();
  }
  function clearReply() { state.reply = null; $('quoted').hidden = true; }
  function jumpTo(id) {
    id = +id || 0; if (!id) return;
    var box = $('msgs');
    var node = box.querySelector('[data-id="' + id + '"]');
    if (!node) { reload().then(function () { jumpTo(id); }); return; }
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.classList.add('flash'); setTimeout(function () { node.classList.remove('flash'); }, 1400);
  }

  // ===== الإرسال =====
  function send(text, isQuick) {
    var body = (text != null ? text : $('inp').value).trim();
    if (!body || state.sending) return;
    var rp = state.reply ? state.reply.id : 0;
    state.sending = true; $('send').disabled = true;
    api(BASE, { method: 'POST', body: { body: body, quick: !!isQuick, reply_to: rp } })
      .then(function (r) {
        if (text == null) { $('inp').value = ''; autoGrow(); }
        if (r.warn) toast(r.warn, true);
        var msg = { id: r.id, role: state.me.role, who: state.me.label, body: r.body, at: r.at, redacted: r.redacted, status: 'sent', reply: state.reply ? { id: state.reply.id, who: state.reply.who, snippet: snippetOf(state.reply) } : null };
        state.atBottom = true;
        appendMsgs([msg], { force: true });
        clearReply();
        markRead();
      })
      .catch(function (e) { toast(e.message || 'الرسالة ماوصلتش', true); })
      .then(function () { state.sending = false; $('send').disabled = false; });
  }

  function autoGrow() { var t = $('inp'); t.style.height = 'auto'; t.style.height = Math.min(110, t.scrollHeight) + 'px'; }

  function reload() {
    var box = $('msgs');
    if (box) box.replaceChildren();
    state.lastId = 0; state.lastDay = ''; state.msgs = {};
    return api(BASE)
      .then(function (r) {
        if (r && r.messages) appendMsgs(r.messages, { force: true });
        if (r && r.typing) renderTyping(r.typing);
      })
      .catch(function () {});
  }

  function poll() {
    if (state.denied || !state.me) return;
    if (document.hidden) return;
    api(BASE + '?since=' + state.lastId)
      .then(function (r) {
        if (r.typing) renderTyping(r.typing);
        if (r.messages && r.messages.length) { appendMsgs(r.messages, {}); }
      })
      .catch(function (e) { if (e && e.pvLocked) pvLockedScreen(); });
  }

  // DRIVER-CHAT-403-SPINNER (٢ يناير ٢٠٢٧ — أمر main): ٤٠٣ + pv_locked ⇒ شاشة تأكيد الرقم،
  //   مش سبينر ومش رسالة خطأ عامة. الزرار بيوديه شاشة توثيق الرقم في التطبيق (#/phoneverify).
  function pvLockedScreen() {
    deniedScreen('أكّد رقم موبايلك', 'محادثة الرحلة بتفتح بعد ما تأكّد رقم موبايلك. اضغط الزرار تحت وهنوديك على شاشة التأكيد.', '/#/phoneverify', 'أكّد رقمي دلوقتي');
  }

  // ===== «بيكتب…» =====
  function renderTyping(list) {
    var bar = $('typingbar');
    var op = $('opline');
    var names = (list || []).map(function (x) { return x.label; }).filter(Boolean);
    if (!names.length) { if (bar) bar.remove(); op.textContent = state.sub || op.textContent; op.classList.remove('istyping'); return; }
    op.textContent = names.join(' و ') + ' بيكتب…'; op.classList.add('istyping');
    var box = $('msgs');
    if (!bar) { bar = el('div', 'typingbub'); bar.id = 'typingbar'; bar.appendChild(el('i')); bar.appendChild(el('i')); bar.appendChild(el('i')); box.appendChild(bar); }
    else if (box.lastElementChild !== bar) box.appendChild(bar);
    if (state.atBottom) scrollBottom(true);
    clearTimeout(state.typingT);
    state.typingT = setTimeout(function () { renderTyping([]); }, 7000);
  }
  var lastTyping = 0;
  function noteTyping() {
    var now = Date.now(); if (now - lastTyping < 2500) return; lastTyping = now;
    api(BASE + '/typing', { method: 'POST', body: GID ? { gid: GID } : {} }).catch(function () {});
  }

  // ===== المرفقات: معاينة قبل الإرسال =====
  function closePreview() { var p = $('preview'); p.hidden = true; $('pvbody').replaceChildren(); if (state.pv && state.pv.revoke) { try { URL.revokeObjectURL(state.pv.revoke); } catch (e) {} } state.pv = null; }
  function openPreview(cfg) {
    state.pv = cfg;
    $('pvtitle').textContent = cfg.title || 'معاينة';
    $('pvmeta').textContent = cfg.meta || '';
    var body = $('pvbody'); body.replaceChildren();
    if (cfg.node) body.appendChild(cfg.node);
    $('preview').hidden = false;
  }

  function previewImage(file) {
    if (!/^image\//.test(file.type || '')) { toast('الملف يجب أن يكون صورة (JPG أو PNG)', true); return; }
    if (file.size > 8 * 1024 * 1024) { toast('الصورة أكبر من 8 ميجا — صوّرها مرة أخرى بجودة أقل', true); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var im = document.createElement('img'); im.src = String(fr.result);
      openPreview({ kind: 'img', title: 'إرسال صورة', node: im, meta: (file.name || 'صورة') + ' · ' + fmtSize(file.size), data: String(fr.result), name: file.name || 'photo.jpg' });
    };
    fr.readAsDataURL(file);
  }

  function previewDoc(file) {
    if (file.size > 8 * 1024 * 1024) { toast('المستند أكبر من ٨ ميجا', true); return; }
    var row = el('div', 'doc-row');
    var dic2 = el('span', 'doc-ic'); dic2.appendChild(icon('file', 17)); row.appendChild(dic2);
    var meta = el('div'); meta.appendChild(el('div', 'doc-nm', file.name || 'مستند')); meta.appendChild(el('div', 'doc-sz', fmtSize(file.size)));
    row.appendChild(meta);
    var fr = new FileReader();
    fr.onload = function () { openPreview({ kind: 'doc', title: 'إرسال مستند', node: row, meta: file.name || '', data: String(fr.result), name: file.name || 'document.pdf' }); };
    fr.readAsDataURL(file);
  }

  function previewLocation() {
    if (!navigator.geolocation) { toast('المتصفح مش بيدعم تحديد الموقع', true); return; }
    toast('بنجيب موقعك…');
    navigator.geolocation.getCurrentPosition(function (pos) {
      var lat = pos.coords.latitude, lng = pos.coords.longitude;
      var map = el('div', 'map');
      openPreview({ kind: 'loc', title: 'إرسال موقعك', node: map, meta: 'دقة ±' + Math.round(pos.coords.accuracy || 0) + ' متر', lat: lat, lng: lng });
      loadLeaflet().then(function (L) {
        var map2 = L.map(map, { zoomControl: false }).setView([lat, lng], 16);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin' }).addTo(map2);
        L.circleMarker([lat, lng], { radius: 7, color: '#2E8FA8', fillColor: '#2E8FA8', fillOpacity: 1 }).addTo(map2);
        setTimeout(function () { try { map2.invalidateSize(); } catch (e) {} }, 200);
      }).catch(function () { map.textContent = 'تعذر تحميل الخريطة — الموقع هيتابع كإحداثيات'; });
    }, function (err) {
      var why = (err && err.code === 1) ? 'الموقع مقفول — اسمح للمتصفح بالوصول للموقع وجرب تاني' : 'تعذر تحديد موقعك دلوقتي';
      toast(why, true);
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }

  function doSendPreview() {
    var p = state.pv; if (!p) return;
    var go = $('pvsend'); go.disabled = true;
    var done = function () { go.disabled = false; closePreview(); };
    if (p.kind === 'img') {
      api(BASE + '/img', { method: 'POST', body: { name: p.name, data: p.data } })
        .then(function (r) {
          if (r.duplicate) { toast(r.message || 'الصورة مبعوتة قبل كده'); done(); reload(); return; }
          state.atBottom = true;
          appendMsgs([{ id: r.id, role: state.me.role, who: state.me.label, body: '', at: r.at, kind: 'img', status: 'sent', file: r.img, reply: null }], { force: true });
          markRead(); toast(r.compressed ? 'اتحفظت الصورة (فيه نسخة مضغوطة للعرض)' : 'اتحفظت الصورة'); done();
        })
        .catch(function (e) { toast(e.message || 'الصورة ماوصلتش', true); go.disabled = false; });
      return;
    }
    var payload = { kind: p.kind, data: p.data, name: p.name, mime: p.mime, dur: p.dur, lat: p.lat, lng: p.lng, reply_to: state.reply ? state.reply.id : 0 };
    if (GID) payload.gid = GID;
    api(BASE + '/attach', { method: 'POST', body: payload })
      .then(function (r) {
        state.atBottom = true;
        appendMsgs([{ id: r.id, role: state.me.role, who: state.me.label, body: r.body, at: r.at, kind: r.kind, dur: r.dur, lat: r.lat, lng: r.lng, status: 'sent', file: r.file, reply: state.reply ? { id: state.reply.id, who: state.reply.who, snippet: snippetOf(state.reply) } : null }], { force: true });
        clearReply(); markRead(); done();
      })
      .catch(function (e) { toast(e.message || 'المرفق ماوصلش', true); go.disabled = false; });
  }

  // ===== تسجيل صوتي =====
  function startRec() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('المتصفح مش بيدعم التسجيل الصوتي', true); return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var mime = '';
      ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].forEach(function (m) { if (!mime && window.MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) mime = m; });
      var mr; try { mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream); } catch (e) { mr = new MediaRecorder(stream); }
      var chunks = [];
      mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = function () {
        try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        clearInterval(state.rec.timer); $('rec').hidden = true;
        var type = mr.mimeType || mime || 'audio/webm';
        var blob = new Blob(chunks, { type: type });
        if (!blob.size) { toast('التسجيل فارغ — حاول مرة أخرى', true); return; }
        var dur = Math.round((Date.now() - state.rec.start) / 1000);
        var url = URL.createObjectURL(blob);
        var audio = document.createElement('audio'); audio.controls = true; audio.src = url; audio.style.width = '100%';
        var fr = new FileReader();
        fr.onload = function () { openPreview({ kind: 'voice', title: 'إرسال تسجيل صوتي', node: audio, meta: 'المدة ' + fmtDur(dur), data: String(fr.result), mime: type, dur: dur, revoke: url }); };
        fr.readAsDataURL(blob);
        state.rec = null;
      };
      state.rec = { mr: mr, start: Date.now(), timer: null };
      mr.start();
      $('rec').hidden = false; $('rectmr').textContent = '0:00';
      state.rec.timer = setInterval(function () {
        if (!state.rec) return;
        var s = Math.round((Date.now() - state.rec.start) / 1000);
        $('rectmr').textContent = fmtDur(s);
        if (s >= 600) stopRec();
      }, 500);
    }).catch(function (err) {
      var why = (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) ? 'إذن الميكروفون مرفوض — اسمح للمتصفح بالميكروفون وجرب تاني' : ('تعذر بدء التسجيل' + (err && err.message ? ': ' + err.message : ''));
      toast(why, true);
    });
  }
  function stopRec() { if (state.rec && state.rec.mr && state.rec.mr.state !== 'inactive') state.rec.mr.stop(); }
  function cancelRec() { try { if (state.rec && state.rec.mr) { state.rec.mr.onstop = function () {}; state.rec.mr.stop(); } } catch (e) {} clearInterval(state.rec && state.rec.timer); $('rec').hidden = true; state.rec = null; toast('اتلغى التسجيل'); }

  // ===== البحث في المحادثة =====
  function applySearch(q) {
    q = String(q || '').trim();
    var box = $('msgs');
    var all = Array.prototype.slice.call(box.querySelectorAll('.m'));
    var days = Array.prototype.slice.call(box.querySelectorAll('.day'));
    state.search.hits = [];
    if (!q) {
      all.forEach(function (n) { n.hidden = false; });
      days.forEach(function (n) { n.hidden = false; });
      $('searchcount').textContent = '0';
      state.search.idx = -1;
      return;
    }
    var needle = q.toLowerCase();
    all.forEach(function (n) {
      var m = state.msgs[n.dataset.id];
      var hay = m ? ((m.body || '') + ' ' + (m.who || '') + ' ' + (m.kind === 'img' ? 'صورة' : '') + (m.kind === 'voice' ? 'تسجيل صوتي' : '') + (m.kind === 'doc' ? 'مستند' : '') + (m.kind === 'loc' ? 'موقع' : '')) : n.textContent;
      var hit = hay.toLowerCase().indexOf(needle) >= 0;
      n.hidden = !hit;
      if (hit) state.search.hits.push(n);
    });
    days.forEach(function (n) { n.hidden = true; });
    $('searchcount').textContent = String(state.search.hits.length);
    if (state.search.hits.length) { state.search.idx = 0; gotoHit(0); }
    else state.search.idx = -1;
  }
  function gotoHit(i) {
    var hits = state.search.hits; if (!hits.length) return;
    state.search.idx = (i + hits.length) % hits.length;
    var n = hits[state.search.idx];
    n.scrollIntoView({ block: 'center', behavior: 'smooth' });
    n.classList.add('flash'); setTimeout(function () { n.classList.remove('flash'); }, 1200);
    $('searchcount').textContent = (state.search.idx + 1) + '/' + hits.length;
  }
  function toggleSearch(on) {
    state.search.on = !!on;
    $('searchbar').hidden = !on;
    if (on) { $('searchinp').focus(); }
    else { $('searchinp').value = ''; applySearch(''); }
  }

  // ===== لوحة الجروبات =====
  function groupPanel() {
    var old = document.querySelector('.gov'); if (old) { old.remove(); return; }
    var ov = el('div', 'gov');
    var box = el('div', 'gbox');
    var hd = el('div', 'ghd');
    hd.appendChild(el('span', '', 'جروبات النقلة'));
    var x = el('button', 'gx', '✕'); x.type = 'button'; x.onclick = function () { ov.remove(); };
    hd.appendChild(x); box.appendChild(hd);
    var list = el('div', 'glist');
    box.appendChild(list);
    ov.appendChild(box); document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });

    function draw(r) {
      list.replaceChildren();
      var gs = (r && r.groups) || [];
      if (!gs.length) list.appendChild(el('div', 'gempty', 'لا مجموعات على هذه النقلة بعد'));
      gs.forEach(function (g) {
        var row = document.createElement('a'); row.className = 'grow';
        row.href = '?op=' + encodeURIComponent(OP) + '&g=' + g.id;
        row.appendChild(el('b', '', g.name));
        row.appendChild(el('small', '', (g.members || []).map(function (m) { return m.label; }).join(' · ') + (g.open ? '' : ' · مقفول') + (g.unread ? ' · ' + g.unread + ' جديد' : '')));
        list.appendChild(row);
      });
      if (r && r.can_create) {
        var f = el('div', 'gform');
        var nm = document.createElement('input'); nm.placeholder = 'اسم الجروب (اختياري)'; nm.className = 'gname';
        f.appendChild(nm);
        var parties = [['driver', 'السواق'], ['client', 'العميل'], ['ops', 'العمليات']];
        var picked = { driver: true, client: true, ops: true };
        var rowp = el('div', 'gpick');
        parties.forEach(function (p) {
          var lb = document.createElement('label');
          var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = true;
          cb.onchange = function () { picked[p[0]] = cb.checked; };
          lb.appendChild(cb); lb.appendChild(document.createTextNode(' ' + p[1]));
          rowp.appendChild(lb);
        });
        f.appendChild(rowp);
        var mk = el('button', 'gbtn2', 'اعمل جروب'); mk.type = 'button';
        mk.onclick = function () {
          var ps = Object.keys(picked).filter(function (k) { return picked[k]; });
          if (!ps.length) { toast('اختار طرف واحد على الأقل', true); return; }
          mk.disabled = true;
          api(BASE + '/groups', { method: 'POST', body: { name: nm.value || '', parties: ps } })
            .then(function (res2) { draw(res2); toast('الجروب اتعمل'); })
            .catch(function (e) { toast((e && e.message) || 'تعذّر إنشاء المجموعة', true); })
            .then(function () { mk.disabled = false; });
        };
        f.appendChild(mk);
        list.appendChild(f);
      }
    }
    api(BASE + '/groups').then(draw).catch(function (e) { list.textContent = (e && e.message) || 'تعذّر جلب المجموعات'; });
  }

  // ===== إشعارات المحادثة (web push) =====
  function pushSetup() {
    var btn = $('pushbtn'), note = $('pushnote');
    if (!btn) return;
    var ok = ('serviceWorker' in navigator) && ('Notification' in window) && ('PushManager' in window);
    if (!ok) { btn.hidden = true; if (note) note.hidden = true; return; }
    function b64ToU8(b64) { var p = '='.repeat((4 - b64.length % 4) % 4); var s = (b64 + p).replace(/-/g, '+').replace(/_/g, '/'); var raw = atob(s); var a = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i); return a; }
    function hide() { btn.hidden = true; if (note) note.hidden = true; }
    function show(m) { if (note) { note.hidden = false; note.textContent = m; } }
    // CHAT-PUSH-SW-READY (١ يناير ٢٠٢٧): كل انتظار للـService Worker بيمر من dzSwReady (سقف ٨٠٠ms)
    //   بدل `navigator.serviceWorker.ready` اللي مابتحلّش أبدًا لو مفيش SW مسجّل.
    function swReady() { return (window.dzSwReady && window.dzSwReady.ready) ? window.dzSwReady.ready() : Promise.resolve(null); }
    function reg() { return navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function () { return swReady(); }); }
    reg().then(function () { return swReady(); })
      .then(function (r) { if (!r) return; return r.pushManager.getSubscription().then(function (sub) { if (sub && Notification.permission === 'granted') hide(); }); })
      .catch(function () {});
    btn.addEventListener('click', function () {
      btn.disabled = true;
      // كل مسار لازم يرجّع الزرار — نجح أو فشل أو علّق (مفيش زرار بيفضل مقفول من غير رسالة)
      function resetBtn() { btn.disabled = false; }
      Notification.requestPermission().then(function (p) {
        if (p !== 'granted') { btn.disabled = false; show('الإشعارات مقفولة من إعدادات المتصفح. افتح إعدادات الموقع في المتصفح وفعّل الإشعارات وجرب تاني.'); return; }
        chatFetch('/api/notify', { credentials: 'same-origin', headers: { 'X-Requested-With': 'app', 'x-app-area': 'chat' } })
          .then(function (r) { return r.json(); })
          .then(function (j) {
            if (!j || !j.push_key) throw new Error('مفيش مفتاح إشعارات على السيرفر');
            return swReady().then(function (r) {
              if (!r) throw new Error('الإشعارات مش جاهزة على المتصفح ده — جرّب تحديث الصفحة وكرر المحاولة.');
              return r.pushManager.getSubscription().then(function (ex) {
                return ex || r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(j.push_key) });
              });
            }).then(function (sub) {
              return chatFetch('/api/notify/subscribe', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'x-app-area': 'chat' }, body: JSON.stringify(sub.toJSON()) })
                .then(function (r) { return r.json(); });
            });
          })
          .then(function (res) { if (!res || !res.ok) throw new Error((res && res.error) || 'تعذر الحفظ'); hide(); toast('الإشعارات اتفعّلت على الجهاز ده'); })
          .catch(function (e) { show('تعذر تفعيل الإشعارات: ' + ((e && e.message) || '')); })
          .then(resetBtn, resetBtn);
      });
    });
  }

  function boot() {
    if (!OP) { deniedScreen('الرحلة غير محددة', 'افتح المحادثة من كارت الرحلة جوه التطبيق.'); return; }
    api(BASE)
      .then(function (r) {
        state.me = r.me; state.op = r.op; state.quick = (r.rules && r.rules.quick) || [];
        renderTrip(r.op); renderQuick();
        if (GID && r.group) { state.sub = 'رحلة ' + r.op.code + ' · ' + r.group.name; $('tname').textContent = r.group.name; $('opline').textContent = state.sub; }
        $('msgs').replaceChildren();
        if (!r.messages.length) {
          var e = el('div', 'empty');
          var eic = el('div', 'ic'); eic.appendChild(icon('chat', 26)); e.appendChild(eic);
          e.appendChild(el('span', '', 'لا رسائل في هذه المحادثة بعد. ابدأ أنت.'));
          $('msgs').appendChild(e);
        }
        appendMsgs(r.messages, { force: true });
        $('composer').hidden = false;
        markRead();
        if (r.typing) renderTyping(r.typing);
        state.timer = setInterval(poll, 6000);
      })
      .catch(function (e) {
        if (e.pvLocked) { pvLockedScreen(); return; }
        if (e.status === 401) deniedScreen('سجّل الدخول الأول', 'افتح المحادثة من التطبيق وانت مسجّل دخول بحسابك.');
        else if (e.status === 403) deniedScreen('لست من أطراف هذه الرحلة', 'هذه المحادثة للسائق والعميل والأوبريشن فقط. وإن كان المفروض أن تكون طرفًا فيها، فتواصل مع الأوبريشن.');
        else deniedScreen('تعذّر فتح المحادثة', e.message || 'حاول تاني بعد شوية.');
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    try { setupUi(); } catch (e) { try { console.error('chat setup failed:', e && e.message); } catch (_) { } }
    boot();   // boot بيتنادى في كل الأحوال — فشل أي ويدجت مش هيقفل الشاشة على «جاري التحميل»
  });
  function setupUi() {
    applyTheme();
    var inp = $('inp');
    inp.addEventListener('input', function () { autoGrow(); noteTyping(); });
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(); }
    });
    $('send').addEventListener('click', function () { send(); });
    $('back').addEventListener('click', function () { if (history.length > 1) history.back(); else location.href = '/'; });

    var box = $('msgs');
    box.addEventListener('scroll', function () {
      state.atBottom = atBottomNow();
      if (state.atBottom) { hideJump(); markRead(); }
    });
    $('jump').addEventListener('click', function () { state.atBottom = true; scrollBottom(true); hideJump(); markRead(); });

    // القائمة ⋮
    var menu = $('menupanel'), mbtn = $('menubtn');
    mbtn.addEventListener('click', function (ev) { ev.stopPropagation(); menu.hidden = !menu.hidden; });
    document.addEventListener('click', function (ev) { if (!menu.hidden && !menu.contains(ev.target) && ev.target !== mbtn) menu.hidden = true; });
    $('gbtn').addEventListener('click', function () { menu.hidden = true; groupPanel(); });
    $('mkunread').addEventListener('click', function () { menu.hidden = true; markUnreadAll(); });
    $('themebtn').addEventListener('click', function () { setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); menu.hidden = true; });

    // البحث
    $('searchbtn').addEventListener('click', function () { toggleSearch($('searchbar').hidden); });
    $('searchclose').addEventListener('click', function () { toggleSearch(false); });
    $('searchinp').addEventListener('input', function (ev) { applySearch(ev.target.value); });
    $('searchnext').addEventListener('click', function () { gotoHit(state.search.idx + 1); });
    $('searchprev').addEventListener('click', function () { gotoHit(state.search.idx - 1); });

    // الرد
    $('quotex').addEventListener('click', clearReply);

    // المرفقات
    $('attach').addEventListener('click', function () { $('sheet').hidden = false; });
    $('sheet').addEventListener('click', function (ev) { if (ev.target === $('sheet')) $('sheet').hidden = true; });
    Array.prototype.forEach.call($('sheet').querySelectorAll('button[data-pick]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-pick'); $('sheet').hidden = true;
        if (k === 'img') $('file').click();
        else if (k === 'doc') $('docfile').click();
        else if (k === 'loc') previewLocation();
        else if (k === 'voice') startRec();
      });
    });
    $('file').addEventListener('change', function () { var f = $('file').files && $('file').files[0]; if (f) previewImage(f); $('file').value = ''; });
    $('docfile').addEventListener('change', function () { var f = $('docfile').files && $('docfile').files[0]; if (f) previewDoc(f); $('docfile').value = ''; });
    $('pvx').addEventListener('click', closePreview);
    $('pvcancel').addEventListener('click', closePreview);
    $('pvsend').addEventListener('click', doSendPreview);

    // التسجيل
    $('mic').addEventListener('click', startRec);
    $('recstop').addEventListener('click', stopRec);
    $('reccancel').addEventListener('click', cancelRec);

    ['pointerdown', 'keydown', 'wheel'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (state.mute) { state.mute = false; clearTimeout(state.muteT); markRead(); }
      }, { passive: true });
    });
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
    if (GID) { var pb0 = $('attach'); if (pb0) pb0.hidden = false; }
    pushSetup();
  }
})();
