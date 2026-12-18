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
  return dzErrOf(j) ? dzErrOf(j) : '';
};

// صفحة دردشة الرحلة — الواجهة. بتكلّم /api/chat/* (سيرفر chat.js).
(function () {
  var OP = (new URLSearchParams(location.search).get('op') || '').trim();
  var GID = (new URLSearchParams(location.search).get('g') || '').trim();
  var BASE = 'chat/' + encodeURIComponent(OP) + (GID ? '/g/' + encodeURIComponent(GID) : '');
  var $ = function (id) { return document.getElementById(id); };
  var state = { me: null, lastId: 0, op: null, timer: null, sending: false, denied: false, quick: [] };

  function toast(msg, err) {
    var t = $('toast'); t.textContent = msg; t.className = 'on' + (err ? ' err' : '');
    clearTimeout(t._h); t._h = setTimeout(function () { t.className = ''; }, err ? 5000 : 2600);
  }
  function esc(s) { return String(s == null ? '' : s); }
  function hhmm(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    try { return d.toLocaleTimeString(dzLoc(), { hour: '2-digit', minute: '2-digit' }); } catch (e) {
      return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    }
  }
  function api(path, opt) {
    opt = opt || {};
    return fetch('/api/' + path, {
      method: opt.method || 'GET',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'x-app-area': 'chat' },
      body: opt.body ? JSON.stringify(opt.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(dzErrOf(j) || ('خطأ ' + r.status)); e.status = r.status; e.data = j; throw e; }
        return j;
      });
    });
  }

  function deniedScreen(title, sub) {
    state.denied = true;
    var box = document.createElement('div');
    box.className = 'denied';
    var b = document.createElement('b'); b.textContent = title;
    var s = document.createElement('span'); s.textContent = sub;
    var a = document.createElement('a'); a.href = '/'; a.textContent = 'رجوع للتطبيق';
    box.appendChild(b); box.appendChild(s); box.appendChild(a);
    $('msgs').replaceChildren(box);
    $('composer').hidden = true;
    $('opline').textContent = OP || '';
    $('stchip').textContent = '—';
  }

  function renderTrip(op) {
    $('opline').textContent = 'رحلة ' + op.code + (op.from_place ? ' · ' + op.from_place + ' ← ' + op.to_place : '');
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
      var b = document.createElement('b'); b.textContent = kv[1];
      s.appendChild(document.createTextNode(kv[0] + ': ')); s.appendChild(b);
      strip.appendChild(s);
    });
  }

  function bubble(m) {
    var d = document.createElement('div');
    d.className = 'm ' + (state.me && m.role === state.me.role ? 'mine' : 'theirs');
    d.dataset.id = m.id;
    var who = document.createElement('div'); who.className = 'who'; who.textContent = m.who || '';
    var b = document.createElement('div'); b.className = 'b';
    if (m.img) {
      b.className = 'b img';
      var a = document.createElement('a'); a.href = m.img.orig_url || m.img.url; a.target = '_blank'; a.rel = 'noopener';
      var im = document.createElement('img'); im.src = m.img.url; im.alt = 'صورة في المحادثة'; im.loading = 'lazy';
      a.appendChild(im); b.appendChild(a);
    } else { b.textContent = m.body; }
    var at = document.createElement('div'); at.className = 'at'; at.textContent = hhmm(m.at);
    d.appendChild(who); d.appendChild(b);
    if (m.redacted) { var f = document.createElement('div'); f.className = 'flag'; f.textContent = 'اتحجب منها رقم/رابط'; d.appendChild(f); }
    if (m.readers && m.readers.length) {
      var rd = document.createElement('div'); rd.className = 'read';
      rd.textContent = '✓✓ اقرأها: ' + m.readers.map(function (x) { return x.label + ' ' + hhmm(x.at); }).join(' · ');
      rd.title = m.readers.map(function (x) { return x.label + ' قرأها ' + hhmm(x.at); }).join('\n');
      d.appendChild(rd);
    }
    if (!(state.me && m.role === state.me.role)) {
      var mb = document.createElement('button');
      mb.type = 'button'; mb.className = 'more'; mb.title = 'خيارات الرسالة'; mb.textContent = '⋯';
      mb.addEventListener('click', function (ev) { ev.stopPropagation(); openMenu(m, d); });
      d.appendChild(mb);
    }
    d.appendChild(at);
    return d;
  }

  // RB-1 (2026-12-12): الإبلاغ عن رسالة + حجب المرسل (محادثة الرحلة)
  var RB_REASONS = ['إساءة أو تهديد', 'محتوى غير لائق', 'بيانات شخصية', 'احتيال أو نصب', 'رسائل مزعجة', 'أخرى'];
  function closeMenu() { var o = $('rbmenu'); if (o) o.remove(); }
  function openMenu(m, anchor) {
    closeMenu();
    var box = document.createElement('div'); box.className = 'rbmenu'; box.id = 'rbmenu';
    var t = document.createElement('div'); t.className = 'rbt'; t.textContent = 'الرسالة من: ' + (m.who || ''); box.appendChild(t);
    var rb = document.createElement('button'); rb.type = 'button'; rb.textContent = 'الإبلاغ عن الرسالة';
    rb.addEventListener('click', function () { closeMenu(); reportMsg(m); });
    var bb = document.createElement('button'); bb.type = 'button'; bb.textContent = 'حجب ' + (m.who || 'المرسل');
    bb.addEventListener('click', function () { closeMenu(); blockUser(m); });
    box.appendChild(rb); box.appendChild(bb);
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
  function appendMsgs(list) {
    var box = $('msgs');
    var empty = box.querySelector('.empty'); if (empty) empty.remove();
    list.forEach(function (m) {
      if (box.querySelector('[data-id="' + m.id + '"]')) return;
      box.appendChild(bubble(m));
      if (m.id > state.lastId) state.lastId = m.id;
    });
    box.scrollTop = box.scrollHeight;
  }

  function markRead() {
    if (!state.lastId || state.mute) return;
    api(BASE + '/read', { method: 'POST', body: { last: state.lastId } }).catch(function () {});
  }

  // تعليم المحادثة غير مقروءة من الآخر (بيوقف التعليم التلقائي مؤقتًا لحد ما المستخدم يلمس الشاشة)
  function markUnreadAll() {
    api(BASE + '/unread', { method: 'POST', body: { last: 0 } })
      .then(function (r) {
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
      var b = document.createElement('button'); b.type = 'button'; b.textContent = t;
      b.onclick = function () { send(t, true); };
      q.appendChild(b);
    });
  }

  function send(text, isQuick) {
    var body = (text != null ? text : $('inp').value).trim();
    if (!body || state.sending) return;
    state.sending = true; $('send').disabled = true;
    api(BASE, { method: 'POST', body: { body: body, quick: !!isQuick } })
      .then(function (r) {
        if (text == null) { $('inp').value = ''; autoGrow(); }
        if (r.warn) toast(r.warn, true);
        appendMsgs([{ id: r.id, role: state.me.role, who: state.me.label, body: r.body, at: r.at, redacted: r.redacted }]);
        markRead();
      })
      .catch(function (e) { toast(e.message || 'الرسالة ماوصلتش', true); })
      .then(function () { state.sending = false; $('send').disabled = false; });
  }

  function autoGrow() { var t = $('inp'); t.style.height = 'auto'; t.style.height = Math.min(110, t.scrollHeight) + 'px'; }

  function reload() {
    var box = $('msgs');
    if (box) box.replaceChildren();
    state.lastId = 0;
    return api(BASE)
      .then(function (r) { if (r && r.messages) appendMsgs(r.messages); })
      .catch(function () {});
  }

  function poll() {
    if (state.denied || !state.me) return;
    if (document.hidden) return;
    api(BASE + '?since=' + state.lastId)
      .then(function (r) { if (r.messages && r.messages.length) { appendMsgs(r.messages); markRead(); } })
      .catch(function () {});
  }

  function sendImage(file) {
    if (!file) return;
    if (!/^image\//.test(file.type || '')) { toast('الملف لازم يكون صورة (JPG أو PNG)', true); return; }
    if (file.size > 8 * 1024 * 1024) { toast('الصورة أكبر من 8 ميجا — صوّرها تاني بجودة أقل', true); return; }
    var fr = new FileReader();
    fr.onload = function () {
      $('send').disabled = true; toast('بترفع الصورة…');
      api(BASE + '/img', { method: 'POST', body: { name: file.name || 'photo.jpg', data: fr.result } })
        .then(function (r) {
          appendMsgs([{ id: r.id, role: state.me.role, who: state.me.label, body: '', at: r.at, kind: 'img', img: r.img }]);
          markRead(); toast(r.compressed ? 'اتحفظت الصورة (فيه نسخة مضغوطة للعرض)' : 'اتحفظت الصورة');
        })
        .catch(function (e) { toast(e.message || 'الصورة ماوصلتش', true); })
        .then(function () { $('send').disabled = false; var f = $('file'); if (f) f.value = ''; });
    };
    fr.readAsDataURL(file);
  }

  // ===== لوحة الجروبات =====
  function groupPanel() {
    var old = document.querySelector('.gov'); if (old) { old.remove(); return; }
    var ov = document.createElement('div'); ov.className = 'gov';
    var box = document.createElement('div'); box.className = 'gbox';
    var hd = document.createElement('div'); hd.className = 'ghd';
    var ht = document.createElement('span'); ht.textContent = 'جروبات النقلة';
    var x = document.createElement('button'); x.type = 'button'; x.className = 'gx'; x.textContent = '✕';
    x.onclick = function () { ov.remove(); };
    hd.appendChild(ht); hd.appendChild(x); box.appendChild(hd);
    var list = document.createElement('div'); list.className = 'glist';
    box.appendChild(list);
    ov.appendChild(box); document.body.appendChild(ov);
    ov.addEventListener('click', function (e) { if (e.target === ov) ov.remove(); });

    function draw(r) {
      list.replaceChildren();
      var gs = (r && r.groups) || [];
      if (!gs.length) { var e = document.createElement('div'); e.className = 'gempty'; e.textContent = 'لا مجموعات على هذه النقلة بعد'; list.appendChild(e); }
      gs.forEach(function (g) {
        var row = document.createElement('a'); row.className = 'grow';
        row.href = '?op=' + encodeURIComponent(OP) + '&g=' + g.id;
        var t = document.createElement('b'); t.textContent = g.name;
        var s2 = document.createElement('small');
        s2.textContent = (g.members || []).map(function (m) { return m.label; }).join(' · ') + (g.open ? '' : ' · مقفول') + (g.unread ? ' · ' + g.unread + ' جديد' : '');
        row.appendChild(t); row.appendChild(s2); list.appendChild(row);
      });
      if (r && r.can_create) {
        var f = document.createElement('div'); f.className = 'gform';
        var nm = document.createElement('input'); nm.placeholder = 'اسم الجروب (اختياري)'; nm.className = 'gname';
        f.appendChild(nm);
        var parties = [['driver', 'السواق'], ['client', 'العميل'], ['ops', 'الأوبريشن']];
        var picked = { driver: true, client: true, ops: true };
        var rowp = document.createElement('div'); rowp.className = 'gpick';
        parties.forEach(function (p) {
          var lb = document.createElement('label');
          var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = true;
          cb.onchange = function () { picked[p[0]] = cb.checked; };
          lb.appendChild(cb); lb.appendChild(document.createTextNode(' ' + p[1]));
          rowp.appendChild(lb);
        });
        f.appendChild(rowp);
        var mk = document.createElement('button'); mk.type = 'button'; mk.className = 'gbtn2'; mk.textContent = 'اعمل جروب';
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

  function boot() {
    if (!OP) { deniedScreen('الرحلة غير محددة', 'افتح المحادثة من كارت الرحلة جوه التطبيق.'); return; }
    api(BASE)
      .then(function (r) {
        state.me = r.me; state.op = r.op; state.quick = (r.rules && r.rules.quick) || [];
        renderTrip(r.op); renderQuick();
        $('msgs').replaceChildren();
        if (!r.messages.length) {
          var e = document.createElement('div'); e.className = 'empty';
          var ic = document.createElement('div'); ic.className = 'ic'; ic.textContent = '💬';
          var sp = document.createElement('span'); sp.textContent = 'لا رسائل في هذه الرحلة بعد. ابدأ أنت.';
          e.appendChild(ic); e.appendChild(sp); $('msgs').appendChild(e);
        }
        appendMsgs(r.messages);
        $('composer').hidden = false;
        markRead();
        state.timer = setInterval(poll, 6000);
      })
      .catch(function (e) {
        if (e.status === 401) deniedScreen('سجّل الدخول الأول', 'افتح المحادثة من التطبيق وانت مسجّل دخول بحسابك.');
        else if (e.status === 403) deniedScreen('لست من أطراف هذه الرحلة', 'هذه المحادثة للسائق والعميل والأوبريشن فقط. وإن كان المفروض أن تكون طرفًا فيها، فتواصل مع الأوبريشن.');
        else deniedScreen('تعذّر فتح المحادثة', e.message || 'حاول تاني بعد شوية.');
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var inp = $('inp');
    inp.addEventListener('input', autoGrow);
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(); }
    });
    $('send').addEventListener('click', function () { send(); });
    var gb = $('gbtn'); if (gb) gb.addEventListener('click', function () { groupPanel(); });
    if (GID && $('gbtn')) $('gbtn').textContent = 'الجروبات';
    var mu = $('mkunread');
    if (mu) mu.addEventListener('click', function () { markUnreadAll(); });
    ['pointerdown', 'keydown', 'wheel'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        if (state.mute) { state.mute = false; clearTimeout(state.muteT); markRead(); }
      }, { passive: true });
    });
    if (GID) { var pb0 = $('pick'); if (pb0) pb0.hidden = true; }
    var fi = $('file'), pb = $('pick');
    if (pb && fi) {
      pb.addEventListener('click', function () { fi.click(); });
      fi.addEventListener('change', function () { sendImage(fi.files && fi.files[0]); });
    }
    document.addEventListener('visibilitychange', function () { if (!document.hidden) poll(); });
    boot();
  });
})();
