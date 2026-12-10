/* ديزل — تطبيق السائق (HTML) · كل الأرقام من /api · صفر بيانات ثابتة */
(function () {
  'use strict';
  var STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
  var S = { home: null, money: null, docs: null, notif: null, tab: (function () { var t = (location.hash || '').replace('#', '').split('?')[0]; if (/^doc/.test(t)) return 'docs'; return ['trip', 'docs', 'money', 'account'].indexOf(t) >= 0 ? t : 'trip'; })(), gps: { on: false, id: null, timer: null, last: null }, busy: false };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { var v = Math.round((+n || 0) * 100) / 100; return v.toLocaleString('en-US'); }
  function dstr(s) { if (!s) return '—'; var d = new Date(s); if (isNaN(d)) return String(s).slice(0, 10); var m = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']; return d.getDate() + ' ' + m[d.getMonth()]; }
  function tstr(s) { if (!s) return ''; var d = new Date(s); if (isNaN(d)) return ''; var m = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']; var hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0'); return d.getDate() + ' ' + m[d.getMonth()] + ' · ' + hh + ':' + mm; }

  function api(path, opt) {
    opt = opt || {};
    var init = { method: opt.method || 'GET', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-Requested-With': 'app' } };
    if (opt.body) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opt.body); }
    return fetch('/api' + path, init).then(function (r) {
      return r.text().then(function (txt) {
        var j = null; try { j = JSON.parse(txt); } catch (e) { j = { error: txt }; }
        if (!r.ok) {
          var m = (j && j.error) || (r.status === 429 ? 'بعّدت رسايل ورا بعض، استنى شوية وجرب تاني' : ('خطأ ' + r.status));
          var err = new Error(m); err.status = r.status; err.data = j; throw err;
        }
        return j;
      });
    }).catch(function (e) {
      if (e && e.status) throw e;
      var ne = new Error('مفيش اتصال. الكلام اللي كتبته لسه مكانه — جرّب تاني لما النت يرجع.');
      ne.offline = true; throw ne;
    });
  }

  var toastT = null;
  function toast(msg, bad) {
    var t = $('#toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast hidden'; }, bad ? 6000 : 3200);
  }
  function sheetOpen(title, build) {
    $('#sheet-title').textContent = title;
    var b = $('#sheet-body'); b.innerHTML = '';
    build(b);
    $('#sheet').classList.remove('hidden');
  }
  function sheetClose() { $('#sheet').classList.add('hidden'); }

  function filePicker() {
    var box = el('div', 'filebox');
    var inp = el('input'); inp.type = 'file'; inp.accept = 'image/jpeg,image/png,image/webp,application/pdf';
    var fake = el('div', 'fake', 'اختار ملف · JPG / PNG / PDF');
    inp.addEventListener('change', function () {
      if (inp.files && inp.files[0]) { box.classList.add('has'); fake.textContent = inp.files[0].name; }
    });
    box.appendChild(inp); box.appendChild(fake);
    return { box: box, input: inp };
  }

  function readFileB64(file) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result)); };
      fr.onerror = function () { rej(new Error('مش قادر أقرا الملف')); };
      fr.readAsDataURL(file);
    });
  }

  /* ---------------- boot ---------------- */
  function boot() {
    return api('/driver/home').then(function (h) {
      S.home = h;
      $('#v-login').classList.add('hidden'); $('#v-main').classList.remove('hidden');
      renderHeader(); renderTab();
      loadNotifCount(); startGpsIfNeeded();
    }).catch(function (e) {
      if (e.status === 401 || e.status === 403) { $('#v-main').classList.add('hidden'); $('#v-login').classList.remove('hidden'); return; }
      toast(e.message || 'مشكلة في التحميل', true);
    });
  }

  function renderHeader() {
    var d = (S.home && S.home.driver) || {};
    $('#tb-name').textContent = d.name || 'سواق';
    var sub = [d.code || '', (S.home && S.home.company) || ''].filter(Boolean).join(' · ');
    $('#tb-sub').textContent = sub || '—';
  }

  function loadNotifCount() {
    api('/notifications?lim=1').then(function (j) {
      var n = j.unread || 0, b = $('#badge');
      if (n > 0) { b.textContent = n > 99 ? '99+' : String(n); b.title = n + ' إشعار غير مقروء'; b.setAttribute('aria-label', n + ' إشعار غير مقروء'); b.classList.remove('hidden'); } else { b.classList.add('hidden'); }
    }).catch(function () { });
  }

  /* ---------------- tabs ---------------- */
  function renderTab() {
    var map = { trip: renderTrip, docs: renderDocs, money: renderMoney, account: renderAccount };
    ['trip', 'docs', 'money', 'account'].forEach(function (k) {
      var p = $('#pane-' + k); if (k === S.tab) p.classList.remove('hidden'); else p.classList.add('hidden');
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      if (b.dataset.tab === S.tab) b.classList.add('active'); else b.classList.remove('active');
    });
    (map[S.tab] || function () { })();
    if (S.tab !== 'trip') paintChatBar(null);
  }

  /* ---------------- ربط الشاحنة (قواعد محمد العشرة — 2026-12-10) ---------------- */
  function lkText(t) { t = t || {}; return [t.head_plate || t.code, t.type, t.tons ? t.tons + ' طن' : '', t.region].filter(Boolean).join(' • '); }
  function lkPill(txt, cls) { return '<span class="pill ' + (cls || '') + '">' + esc(txt) + '</span>'; }
  function lkBtn(label, cls, fn) { var b = el('button', 'btn ' + cls, esc(label)); b.type = 'button'; b.onclick = fn; return b; }
  function linkCard() {
    var card = el('div', 'card');
    card.appendChild(el('div', 'card-h', '<div class="card-t">العربية بتاعتي</div>'));
    var body = el('div'); card.appendChild(body);
    body.appendChild(el('div', 'xs muted', 'بيتحمّل…'));
    function paint(j) {
      body.innerHTML = '';
      var lk = (j && j.link) || null, hist = (j && j.history) || [], un = lk && lk.unlink;
      if (lk && lk.status === 'active') {
        body.appendChild(el('div', 'card-h', '<div class="card-t">' + esc(lk.truck.head_plate || lk.truck.code) + '</div>' + lkPill('مرتبط', 'ok')));
        body.appendChild(el('div', 'xs muted', esc(lkText(lk.truck))));
        if (un) body.appendChild(el('div', 'note warn', esc((un.side === 'party' ? 'صاحب الشاحنة طلب فك الربط: ' : 'طلب فك الربط اتبعت لصاحب الشاحنة: ') + (un.reason || '') + (un.admin_needed ? ' (فيه رحلة جارية — القرار عند الإدارة)' : ''))));
        if (lk.busy) body.appendChild(el('div', 'note warn', 'العربية في رحلة جارية، فك الربط محتاج موافقة الإدارة.'));
        var acts = el('div', 'btn-row');
        if (un && un.side === 'party') {
          acts.appendChild(lkBtn('موافق على الفك', 'btn-primary btn-sm', function () {
            var b = this; b.disabled = true;
            api('/driver/link/' + lk.id + '/unlink-approve', { method: 'POST', body: {} }).then(function (r) {
              toast(r && r.waiting === 'admin' ? 'تمت موافقتك، والقرار عند الإدارة لأن فيه رحلة جارية' : 'تم فك الربط');
              renderTab();
            }).catch(function (e) { b.disabled = false; toast(e.message, true); });
          }));
        } else if (un && un.side === 'driver') {
          acts.appendChild(lkBtn('إلغاء طلب الفك', 'btn-ghost btn-sm', function () {
            var b = this; b.disabled = true;
            api('/driver/link/' + lk.id + '/unlink', { method: 'DELETE' }).then(function () { toast('تم إلغاء طلب الفك'); renderTab(); }).catch(function (e) { b.disabled = false; toast(e.message, true); });
          }));
        } else {
          acts.appendChild(lkBtn('طلب فك الربط', 'btn-ghost btn-sm', function () { sheetUnlink(lk); }));
        }
        body.appendChild(acts);
      } else if (lk && lk.status === 'pending') {
        body.appendChild(el('div', 'card-h', '<div class="card-t">' + esc(lk.truck.head_plate || lk.truck.code) + '</div>' + lkPill('بانتظار موافقة صاحب العربية', 'warn')));
        body.appendChild(el('div', 'xs muted', esc(lkText(lk.truck))));
        body.appendChild(el('div', 'xs muted', 'طلبك مستني موافقة صاحب العربية. لو مش عايزه اسحبه.'));
        body.appendChild(lkBtn('اسحب الطلب', 'btn-ghost btn-sm', function () {
          var b = this; b.disabled = true;
          api('/driver/link/' + lk.id, { method: 'DELETE' }).then(function () { toast('تم سحب الطلب'); renderTab(); }).catch(function (e) { b.disabled = false; toast(e.message, true); });
        }));
      } else {
        body.appendChild(el('div', 'xs muted', 'مش مربوط بعربية'));
        body.appendChild(el('div', 'xs muted', 'اطلب ربط عربية واختار من العربيات المتاحة'));
        body.appendChild(lkBtn('اطلب ربط عربية', 'btn-primary btn-sm', function () { sheetLinkAsk(); }));
      }
      if (hist.length) {
        body.appendChild(el('div', 'card-t', 'ارتباطات سابقة'));
        var list = el('div', 'list');
        hist.slice(0, 6).forEach(function (x) {
          var r = el('div', 'row');
          r.innerHTML = '<div class="r-main"><div class="r-t">' + esc(lkText(x.truck)) + '</div><div class="r-s">' +
            esc([dstr(x.at), x.status === 'withdrawn' ? 'مسحوب' : 'منتهي', x.end_reason].filter(Boolean).join(' • ')) + '</div></div>';
          list.appendChild(r);
        });
        body.appendChild(list);
      }
    }
    api('/driver/link').then(paint).catch(function () {
      body.innerHTML = '';
      body.appendChild(el('div', 'err', 'مش قادرين نجيب بيانات العربية.'));
      body.appendChild(lkBtn('حاول تاني', 'btn-ghost btn-sm', function () { renderTab(); }));
    });
    return card;
  }
  function sheetLinkAsk() {
    api('/driver/link/trucks').then(function (j) {
      var list = (j && j.trucks) || [];
      if (!list.length) { toast('مفيش شاحنات متاحة دلوقتي. كلّم صاحب الشاحنة يسجّلها الأول.', true); return; }
      sheetOpen('طلب ربط شاحنة', function (b) {
        b.appendChild(el('div', 'note', 'اختار الشاحنة اللي عايز تشتغل عليها. صاحب الشاحنة هيوافق ويشوف بياناتك ومستنداتك.'));
        var sel = el('select', 'inp');
        list.forEach(function (t) { var o = el('option'); o.value = t.code; o.textContent = lkText(t); sel.appendChild(o); });
        b.appendChild(sel);
        var nt = el('textarea', 'inp'); nt.rows = 2; nt.placeholder = 'ملاحظة لصاحب الشاحنة (اختياري)'; b.appendChild(nt);
        var er = el('div', 'err hidden'); b.appendChild(er);
        var go = el('button', 'btn btn-primary btn-block btn-lg', 'إرسال الطلب'); go.type = 'button';
        go.onclick = function () {
          go.disabled = true;
          api('/driver/link', { method: 'POST', body: { truck: sel.value, note: nt.value } }).then(function () {
            sheetClose(); toast('تم إرسال الطلب'); renderTab();
          }).catch(function (e) { er.textContent = e.message; er.classList.remove('hidden'); go.disabled = false; });
        };
        b.appendChild(go);
      });
    }).catch(function (e) { toast(e.message, true); });
  }
  function sheetUnlink(lk) {
    sheetOpen('طلب فك الربط', function (b) {
      b.appendChild(el('div', 'note', 'صاحب الشاحنة هيشوف السبب وهيوافق. لو فيه رحلة جارية القرار بيروح للإدارة.'));
      var ta = el('textarea', 'inp'); ta.rows = 3; ta.placeholder = 'سبب فك الربط (صاحب الشاحنة هيشوفه)'; b.appendChild(ta);
      var er = el('div', 'err hidden'); b.appendChild(er);
      var go = el('button', 'btn btn-primary btn-block btn-lg', 'اطلب الفك'); go.type = 'button';
      go.onclick = function () {
        var reason = String(ta.value || '').trim();
        if (!reason) { er.textContent = 'لازم تكتب السبب'; er.classList.remove('hidden'); return; }
        go.disabled = true;
        api('/driver/link/' + lk.id + '/unlink', { method: 'POST', body: { reason: reason } }).then(function (r) {
          sheetClose(); toast(r && r.admin_needed ? 'الطلب اتسجل والقرار عند الإدارة لأن فيه رحلة جارية' : 'تم إرسال طلب الفك'); renderTab();
        }).catch(function (e) { er.textContent = e.message; er.classList.remove('hidden'); go.disabled = false; });
      };
      b.appendChild(go);
    });
  }
  /* ---------------- تغيير كلمة المرور ---------------- */
  function sheetChangePw() {
    sheetOpen('تغيير كلمة المرور', function (b) {
      function fld(lbl) {
        var l = el('label', 'fld', '<span>' + esc(lbl) + '</span>');
        var i = el('input'); i.type = 'password'; i.autocomplete = 'current-password';
        l.appendChild(i); b.appendChild(l); return i;
      }
      var o = fld('كلمة المرور الحالية');
      var n = fld('كلمة المرور الجديدة (8 أحرف على الأقل)');
      var n2 = fld('تأكيد كلمة المرور الجديدة');
      var er = el('div', 'err hidden'); b.appendChild(er);
      var go = el('button', 'btn btn-primary btn-block btn-lg', 'حفظ'); go.type = 'button';
      function bad(m) { er.textContent = m; er.classList.remove('hidden'); }
      go.onclick = function () {
        var ov = String(o.value || ''), nv = String(n.value || ''), cv = String(n2.value || '');
        if (!ov) return bad('اكتب كلمة المرور الحالية');
        if (nv.length < 8) return bad('كلمة المرور الجديدة 8 أحرف على الأقل');
        if (nv !== cv) return bad('تأكيد كلمة المرور مش مطابق للجديدة');
        go.disabled = true;
        api('/password', { method: 'POST', body: { old: ov, new: nv } }).then(function () {
          sheetClose(); toast('تم تغيير كلمة المرور');
        }).catch(function (e) { bad(e.message || 'فشل'); go.disabled = false; });
      };
      b.appendChild(go);
    });
  }
  /* ---------------- trip ---------------- */
  function stageRail(cur) {
    var i = cur.stage;
    var w = el('div', 'rail');
    STAGES.forEach(function (nm, k) {
      var cls = k < i ? 'step done' : (k === i ? 'step now' : 'step');
      w.appendChild(el('div', cls, '<div class="node">' + (k < i ? '✓' : (k + 1)) + '</div><div class="lbl">' + esc(nm) + '</div>'));
    });
    return w;
  }

  function statusPill(cur) {
    if (cur.cancelled) return '<span class="pill bad">ملغاة</span>';
    if (cur.waiting_client) return '<span class="pill warn">بانتظار العميل</span>';
    if (cur.status === 'تم التسليم') return '<span class="pill mute">تم التسليم</span>';
    return '<span class="pill acc">' + esc(cur.status) + '</span>';
  }

  function tripCard(cur, opts) {
    opts = opts || {};
    var c = el('div', 'hero');
    c.innerHTML =
      '<div class="hero-top"><div><div class="code">' + esc(cur.code) + '</div><div class="small muted">' + dstr(cur.start_date) + '</div></div>' + statusPill(cur) + '</div>' +
      '<div class="route">' +
        '<div class="route-col"><div class="route-lbl">من</div><div class="route-val">' + esc(cur.from_place || '—') + '</div></div>' +
        '<div class="route-mid"><svg class="ar" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M11 6l-6 6 6 6"/></svg><div class="ln"></div></div>' +
        '<div class="route-col"><div class="route-lbl">إلى</div><div class="route-val">' + esc(cur.to_place || '—') + '</div></div>' +
      '</div>' +
      '<div class="meta">' +
        '<div class="m"><div class="k">العربية</div><div class="v">' + esc(cur.plate || '—') + '</div></div>' +
        '<div class="m"><div class="k">الحمولة</div><div class="v">' + esc(cur.cargo || '—') + '</div></div>' +
        '<div class="m"><div class="k">الطن</div><div class="v">' + esc(cur.tons == null ? '—' : cur.tons) + '</div></div>' +
      '</div>';
    if (!opts.compact) { var r = el('div', 'card tight'); r.style.background = 'transparent'; r.style.border = '0'; r.style.padding = '14px 0 0'; r.appendChild(stageRail(cur)); c.appendChild(r); }
    return c;
  }

  // الزرار الكبير: كل حالة بتفتح إجراء واحد بالظبط، ومفيش خطوة من غير شرطها
  /* D36: نقطة التحميل — وقت الوصول + خرائط جوجل + أيام الانتظار والتعتيق */
  function tripExtras(cur) {
    var w = el('div', '');
    var canArrive = ['جاري التنفيذ', 'تم التحميل'].indexOf(cur.status) >= 0;
    var arrived = cur.load_arrived_at ? String(cur.load_arrived_at).slice(0, 16).replace('T', ' ') : '';
    var c1 = el('div', 'card');
    var h1 = '<div class="row r-main"><div class="r-t">نقطة التحميل</div></div>';
    if (arrived) h1 += '<div class="note">وقت الوصول: ' + esc(arrived) + '</div>';
    else if (canArrive) h1 += '<button type="button" class="btn btn-ghost btn-block btn-sm" id="btn-arrive">وصلت نقطة التحميل</button>';
    else h1 += '<div class="xs muted">وقت الوصول بيتسجل على النقلة الجارية.</div>';
    if (cur.from_place) h1 += '<a class="btn btn-ghost btn-block btn-sm" style="margin-top:8px" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(cur.from_place) + '">افتح نقطة التحميل في خرائط جوجل</a>';
    if (cur.to_place) h1 += '<a class="btn btn-ghost btn-block btn-sm" style="margin-top:8px" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(cur.to_place) + '">افتح الوجهة في خرائط جوجل</a>';
    c1.innerHTML = h1;
    w.appendChild(c1);

    var det = cur.det || null;
    var c2 = el('div', 'card');
    var h2 = '<div class="row r-main"><div class="r-t">الانتظار والتعتيق</div>' + (det && det.status ? '<span class="pill ' + (det.status === 'معتمدة' ? 'acc' : 'warn') + '">' + esc(det.status) + '</span>' : '') + '</div>';
    if (det && (det.load_days != null || det.unload_days != null)) {
      h2 += '<div class="list xs"><div class="row r-s"><span>التحميل</span><span>' + (det.load_days || 0) + ' يوم</span></div><div class="row r-s"><span>التعتيق</span><span>' + (det.unload_days || 0) + ' يوم</span></div>' + (det.days != null ? '<div class="row r-s"><span>المحتسب بعد السماح</span><span>' + det.days + ' يوم</span></div>' : '') + '</div>';
    } else {
      h2 += '<div class="xs muted">لو السيارة اتعطلت في التحميل أو التعتيق بلّغ الشركة عشان تتسجل.</div>';
    }
    c2.innerHTML = h2;
    w.appendChild(c2);

    var ab = w.querySelector('#btn-arrive');
    if (ab) ab.onclick = function () { arriveLoad(cur, ab); };
    return w;
  }

  function arriveLoad(cur, btn) {
    btn.disabled = true;
    function send(g) {
      api('/driver/arrive-load', { method: 'POST', body: Object.assign({ code: cur.code }, g || {}) }).then(function () {
        toast('تم تسجيل وصولك' + (g ? ' مع الموقع' : ''));
        return boot();
      }).catch(function (e) { btn.disabled = false; toast(e.message || 'حصل خطأ', true); });
    }
    if (!navigator.geolocation) return send(null);
    navigator.geolocation.getCurrentPosition(function (pos) {
      send({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    }, function () { send(null); }, { timeout: 8000, maximumAge: 60000 });
  }

  /* twoway-rating: تقييم في الاتجاهين — نجوم + ملاحظات + إرسال */
  function starsHtml(n) { var o = ''; for (var i = 1; i <= 5; i++) o += '<span style="color:' + (i <= (n || 0) ? '#f5b301' : '#666') + '">★</span>'; return o; }

  function rtBox(code, bare) {
    var box = el('div', bare ? '' : 'card');
    box.innerHTML = '<div class="card-t">قيّم العميل</div><div class="xs muted">بيحمّل…</div>';
    function draw(d) {
      if (!d) { box.innerHTML = ''; return; }
      var h = '<div class="card-t">قيّم العميل' + (d.ratee ? ' — ' + esc(d.ratee.name) : '') + '</div>';
      if (d.can_rate) {
        var mine = d.mine ? d.mine.stars : 0;
        h += '<div dir="ltr" style="text-align:center;margin:6px 0">' + [1, 2, 3, 4, 5].map(function (i) {
          return '<button type="button" class="rt-star" data-i="' + i + '" style="background:none;border:0;font-size:26px;cursor:pointer;color:' + (i <= mine ? '#f5b301' : '#666') + '">★</button>';
        }).join('') + '</div>';
        h += '<div class="xs muted" style="text-align:center">' + (d.mine ? 'تقييمك الحالي ' + d.mine.stars + ' من 5 — تقدر تعدّل خلال 48 ساعة' : 'اختار النجوم') + '</div>';
        if (d.tags && d.tags.length) h += '<div style="display:flex;flex-wrap:wrap;gap:6px;margin:8px 0">' + d.tags.map(function (t) {
          return '<button type="button" class="btn btn-sm btn-ghost rt-tag" data-t="' + esc(t) + '">' + esc(t) + '</button>';
        }).join('') + '</div>';
        h += '<textarea class="inp" id="rt-note" rows="2" maxlength="300" placeholder="ملاحظة (اختياري)" style="width:100%;margin-top:6px"></textarea>';
        h += '<button type="button" class="btn btn-primary btn-block btn-sm" id="rt-send" style="margin-top:8px">' + (d.mine ? 'تعديل التقييم' : 'إرسال التقييم') + '</button>';
      }
      if (d.mine && !d.can_rate) h += '<div class="note">تقييمك: ' + starsHtml(d.mine.stars) + ' ' + esc((d.mine.tags || []).join(' • ')) + '</div>';
      if (d.theirs) h += '<div class="note">تقييم العميل ليك: ' + starsHtml(d.theirs.stars) + (d.theirs.note ? ' — ' + esc(d.theirs.note) : '') + '</div>';
      else if (d.theirs_pending) h += '<div class="xs muted">الطرف التاني قيّم — تقييمه هيبان بعد ما تقيّم أنت أو تنتهي المدة.</div>';
      if (!d.can_rate && !d.mine && d.closed) h += '<div class="xs muted">مدة التقييم على الرحلة دي خلصت.</div>';
      box.innerHTML = h;
      var stars = d.mine ? d.mine.stars : 0;
      var picked = {};
      ((d.mine && d.mine.tags) || []).forEach(function (t) { picked[t] = 1; });
      var btns = box.querySelectorAll('.rt-star');
      Array.prototype.forEach.call(btns, function (b) {
        b.onclick = function () {
          stars = +b.getAttribute('data-i');
          Array.prototype.forEach.call(btns, function (x) { x.style.color = (+x.getAttribute('data-i') <= stars) ? '#f5b301' : '#666'; });
        };
      });
      Array.prototype.forEach.call(box.querySelectorAll('.rt-tag'), function (b) {
        if (picked[b.getAttribute('data-t')]) b.className = 'btn btn-sm btn-primary rt-tag';
        b.onclick = function () {
          var t = b.getAttribute('data-t');
          if (picked[t]) delete picked[t];
          else if (Object.keys(picked).length >= 3) return toast('3 ملاحظات بالكتير');
          else picked[t] = 1;
          b.className = 'btn btn-sm ' + (picked[t] ? 'btn-primary' : 'btn-ghost') + ' rt-tag';
        };
      });
      var noteEl = box.querySelector('#rt-note');
      if (noteEl && d.mine && d.mine.note) noteEl.value = d.mine.note;
      var sb = box.querySelector('#rt-send');
      if (sb) sb.onclick = function () {
        if (!stars) return toast('اختار النجوم الأول');
        sb.disabled = true;
        api('/twoway/rate', { method: 'POST', body: { code: code, stars: stars, tags: Object.keys(picked), note: noteEl ? noteEl.value.trim() : '' } })
          .then(function (r) {
            toast(r && r.case_code ? 'اتسجّل تقييمك، والتشغيل هيراجع الحالة' : 'اتسجّل تقييمك — شكراً');
            return api('/twoway/trip?code=' + encodeURIComponent(code));
          }).then(draw).catch(function (e) { sb.disabled = false; toast(e.message || 'حصل خطأ', true); });
      };
    }
    api('/twoway/trip?code=' + encodeURIComponent(code)).then(draw).catch(function () { box.innerHTML = ''; });
    return box;
  }

  function rtPendingCard() {
    var w = el('div', '');
    api('/twoway/pending').then(function (j) {
      var rows = (j && j.rows) || [];
      if (!rows.length) return;
      var c = el('div', 'card');
      c.appendChild(el('div', 'card-t', rows.length === 1 ? 'عندك رحلة مستنية تقييمك' : 'عندك ' + rows.length + ' رحلات مستنية تقييمك'));
      rows.slice(0, 3).forEach(function (r) {
        c.appendChild(el('div', 'xs muted', esc(r.code) + (r.ratee ? ' • ' + esc(r.ratee) : '') + ' • لحد ' + dstr(r.deadline)));
        c.appendChild(rtBox(r.code, true));
      });
      w.appendChild(c);
    }).catch(function () {});
    return w;
  }

  function rtSummaryCard(code) {
    var w = el('div', 'card');
    w.innerHTML = '<div class="card-t">تقييمي في الرحلات</div><div class="xs muted">بيحمّل…</div>';
    api('/twoway/summary?kind=drivers&code=' + encodeURIComponent(code)).then(function (d) {
      if (!d || !d.n) { w.innerHTML = '<div class="card-t">تقييمي في الرحلات</div><div class="xs muted">لسه مفيش تقييمات على رحلاتك.</div>'; return; }
      var h = '<div class="card-t">تقييمي في الرحلات</div><div class="row r-main"><div class="r-t">' + starsHtml(Math.round(d.avg)) + ' <b>' + d.avg + '</b> / 5</div><div class="r-s">' + d.n + ' تقييم' + (d.label ? ' • ' + esc(d.label) : '') + (d.cases ? ' • ' + d.cases + ' سالب اتحوّل لحالة' : '') + '</div></div>';
      h += '<div class="list xs">' + [5, 4, 3, 2, 1].map(function (s2) { return '<div class="row r-s"><span>' + s2 + '★</span><span>' + (d.dist[s2] || 0) + '</span></div>'; }).join('') + '</div>';
      if (d.recent && d.recent.length) h += '<div class="list xs">' + d.recent.map(function (r) {
        return '<div class="row r-s"><span>' + starsHtml(r.stars) + '</span><span class="muted">' + esc(r.by || '') + '</span></div>' + (r.note ? '<div class="xs muted">' + esc(r.note) + '</div>' : '');
      }).join('') + '</div>';
      w.innerHTML = h;
    }).catch(function (e) { w.innerHTML = '<div class="card-t">تقييمي في الرحلات</div><div class="xs muted">' + esc(e.message || 'مش متاح دلوقتي') + '</div>'; });
    return w;
  }

  function nextAction(cur) {
    if (!cur) return null;
    if (cur.cancelled) return { kind: 'none', why: 'الرحلة ملغاة.' };
    if (cur.waiting_client) return { kind: 'none', why: 'العميل لسه ما وافقش على الشاحنة. استنى تعليمات الشركة.' };
    if (cur.accept && cur.accept.can_act) return { kind: 'accept', label: 'الرحلة محتاجة قبولك', sub: 'اقبل أو ارفض بسبب' };
    var n = cur.next;
    if (!n) return { kind: 'none', why: 'الرحلة خلصت. مفيش خطوة جاية.' };
    if (n === 'في الطريق') {
      if (cur.custody_required && !cur.custody_confirmed) return { kind: 'custody', label: 'أكّدت استلام العهدة', sub: 'قبل التحرك' };
      if (!(cur.load_photos > 0)) return { kind: 'loadphoto', label: 'صوّر التحميل', sub: 'مفيش تحميل من غير إثبات' };
    }
    if (n === 'تم التسليم') {
      if (!(cur.unload_weight > 0)) return { kind: 'weights', label: 'سجّل وزن التفريغ', sub: 'التسليم من غير وزن مرفوض' };
      if (!(cur.pod > 0)) return { kind: 'pod', label: 'ارفع إثبات التسليم', sub: 'إيصال العميل الموقّع' };
    }
    var lbl = { 'تم التحميل': 'أعلن التحميل', 'في الطريق': 'اتحرك', 'تم التسليم': 'أكّد التسليم' }[n] || ('الخطوة الجاية: ' + n);
    return { kind: 'status', to: n, label: lbl, sub: 'الخطوة الجاية' };
  }

  function actionBlock(cur) {
    var a = nextAction(cur);
    var w = el('div', 'action');
    if (!a) return w;
    if (a.kind === 'none') { w.appendChild(el('div', 'note warn', esc(a.why))); return w; }
    var b = el('button', 'btn btn-primary btn-block btn-lg', esc(a.label) + (a.sub ? '<span class="xs" style="opacity:.75;font-weight:600">' + esc(a.sub) + '</span>' : ''));
    b.type = 'button';
    b.onclick = function () { runAction(a, cur); };
    w.appendChild(b);
    return w;
  }

  function runAction(a, cur) {
    if (a.kind === 'accept') return sheetAccept(cur);
    if (a.kind === 'custody') return sheetCustody(cur);
    if (a.kind === 'loadphoto') return pickUpload('صور التحميل', cur, '/driver/load-photo');
    if (a.kind === 'pod') return sheetPod(cur);
    if (a.kind === 'weights') return sheetWeights(cur);
    if (a.kind === 'status') return sheetStatus(cur, a.to);
  }

  function renderTrip() {
    var p = $('#pane-trip'); p.innerHTML = '';
    var h = S.home; if (!h) return;
    var cur = h.current;

    p.appendChild(linkCard());   /* قاعدة ٧: بوكس ربط الشاحنة في الصفحة الرئيسية مش الملف الشخصي */
    if (!cur) {
      p.appendChild(el('div', 'card', '<div class="empty">مفيش رحلة جارية على حسابك دلوقتي.<br>أول ما تتسندلك رحلة هتظهر هنا.</div>'));
    } else {
      var expB = expiryBanner();
      if (expB) p.appendChild(expB);
      p.appendChild(tripCard(cur));
      p.appendChild(tripExtras(cur));   /* D36: وقت الوصول + التعتيق + خرائط جوجل */
      if (cur.status === 'تم التسليم') p.appendChild(rtBox(cur.code));

      // ملاحظة رحلة بدأت قبل قاعدة صورة التحميل (قراءة بس، مفيش تجاوز)
      if (cur.stage > 1 && !(cur.load_photos > 0) && cur.can_load_photo === false) {
        p.appendChild(el('div', 'note', 'الرحلة دي بدأت قبل ما صورة التحميل تبقى إلزامية. كمّلها عادي، والخطوة الجاية مش هتطلب صورة.'));
      }
      if (cur.need_waybill === 'نعم' && cur.waybill_status !== 'تم تسليمها للعميل') {
        p.appendChild(el('div', 'note warn', 'البوليصة الورقية: ' + esc(cur.waybill_status || '') + '.'));
      }
      if (cur.custody_required && !cur.custody_confirmed) {
        p.appendChild(el('div', 'note warn', 'الرحلة دي عليها عهدة. لازم تأكيد استلام قبل التحرك.'));
      }
      p.appendChild(actionBlock(cur));

      var q = el('div', 'quick');
      q.appendChild(qbtn('تفاصيل الرحلة', function () { sheetDetail(cur); }));
      q.appendChild(qbtn('العهدة والبوليصة', function () { sheetPapers(cur); }));
      q.appendChild(qbtn('الأوزان', function () { sheetWeights(cur); }));
      q.appendChild(qbtn('بلاغ عطل / حادث', function () { sheetIncident(cur); }));
      p.appendChild(q);
      var sos = el('button', 'btn btn-danger btn-block', 'استغاثة (SOS)');
      sos.type = 'button'; sos.onclick = function () { sheetSos(cur); };
      p.appendChild(sos);
    }

    p.appendChild(rtPendingCard());

    // السجل
    if (h.history && h.history.length) {
      var box = el('div', 'card');
      box.appendChild(el('div', 'card-h', '<div class="card-t">رحلات سابقة</div><div class="xs muted">' + h.history.length + '</div>'));
      var list = el('div', 'list');
      var srch = null;
      function paintHistory(term) {
        list.innerHTML = '';
        var t = (term || '').trim().toLowerCase();
        var rows = h.history.filter(function (o) {
          if (!t) return true;
          return [o.code, o.from_place, o.to_place, o.status, o.start_date, o.plate].join(' ').toLowerCase().indexOf(t) >= 0;
        });
        if (!rows.length) { list.appendChild(el('div', 'empty', 'مفيش رحلة مطابقة لـ«' + esc(term) + '»')); return; }
        rows.slice(0, 20).forEach(function (o) {
          var r = el('div', 'row');
          r.innerHTML = '<div class="r-main"><div class="r-t">' + esc(o.code) + ' · ' + esc(o.from_place || '') + ' ← ' + esc(o.to_place || '') + '</div><div class="r-s">' + dstr(o.start_date) + ' · ' + esc(o.status) + '</div></div>';
          var b = el('button', 'btn btn-ghost btn-sm', 'تفاصيل'); b.type = 'button';
          b.onclick = function () { sheetDetail(o); };
          r.appendChild(b); list.appendChild(r);
        });
      }
      if (h.history.length > 4) {
        srch = el('input', 'search-in');
        srch.type = 'search'; srch.placeholder = 'دوّر بكود الرحلة أو المكان أو التاريخ';
        srch.oninput = function () { paintHistory(srch.value); };
        box.appendChild(srch);
      }
      paintHistory('');
      box.appendChild(list); p.appendChild(box);
    }

    // دعوات
    if (h.invites && h.invites.length) {
      var inv = el('div', 'card');
      inv.appendChild(el('div', 'card-h', '<div class="card-t">دعوات</div>'));
      var il = el('div', 'list');
      h.invites.forEach(function (v) {
        var r = el('div', 'row');
        r.innerHTML = '<div class="r-main"><div class="r-t">' + esc(v.party_name || v.party || '') + '</div><div class="r-s">' + esc(v.status || '') + (v.agent_name ? ' · ' + esc(v.agent_name) : '') + '</div></div>';
        if (v.status === 'بانتظار الرد') {
          var yes = el('button', 'btn btn-primary btn-sm', 'قبول'); yes.type = 'button';
          yes.onclick = function () { act('/driver/invites/' + v.id + '/accept', {}, 'تم قبول الدعوة'); };
          r.appendChild(yes);
        }
        il.appendChild(r);
      });
      inv.appendChild(il); p.appendChild(inv);
    }

    paintChatBar(cur);
  }

  var CHATBAR = null;
  function paintChatBar(cur) {
    var bar = CHATBAR || document.getElementById('chatbar');
    if (!bar) return;
    CHATBAR = bar;
    var show = !!cur && S.tab === 'trip';
    bar.classList.toggle('hidden', !show);
    document.body.classList.remove('has-chatbar');
    var card = document.querySelector('#pane-trip .card');
    if (show && card) { if (bar.parentElement !== card) card.appendChild(bar); }
    else if (bar.parentElement !== document.body) document.body.appendChild(bar);
  }
  function refreshChatBadge() {
    return api('/chat/unread').then(function (j) {
      var n = (j && j.unread) || 0;
      var b = document.getElementById('chat-badge');
      var bl = document.getElementById('chat-badge-lbl');
      if (!b) return;
      b.textContent = n > 99 ? '99+' : String(n);
      if (bl) bl.classList.add('hidden');
      b.classList.toggle('hidden', !n);
    }).catch(function () { });
  }


  /* تنبيه انتهاء المستندات على الرئيسية */
  function docDays(d) {
    if (!d || !d.expiry) return null;
    var t = new Date(String(d.expiry).slice(0, 10) + 'T00:00:00').getTime();
    if (isNaN(t)) return null;
    var now = new Date(); var mid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return Math.round((t - mid) / 86400000);
  }
  function expiryBanner() {
    var docs = (S.docs && S.docs.docs) || [];
    var warn = [];
    docs.forEach(function (d) {
      var k = docDays(d);
      if (k === null) return;
      if (k <= 30) warn.push({ kind: d.kind, days: k, expiry: d.expiry });
    });
    var demo = /[?&]demo=expiry/.test(location.search);
    if (!warn.length && demo) warn.push({ kind: 'رخصة قيادة (حالة معاينة)', days: 10, expiry: '2026-12-20' });
    if (!warn.length) return null;
    warn.sort(function (a, b) { return a.days - b.days; });
    var w = warn[0];
    var txt = w.days < 0
      ? ('انتهت ' + esc(w.kind) + ' في ' + dstr(w.expiry) + '. ارفع المستند الجديد قبل ما تحاول تقبل رحلة.')
      : (esc(w.kind) + ' بتنتهي في ' + dstr(w.expiry) + ' — باقي ' + w.days + ' يوم. ارفع التجديد قبل ما تنتهي.');
    var b = el('div', 'note bad banner');
    b.innerHTML = '<div><div style="font-weight:800;margin-bottom:2px">تنبيه مستند</div><div>' + txt + '</div></div>';
    var go = el('button', 'btn btn-ghost btn-sm', 'افتح مستنداتي'); go.type = 'button';
    go.onclick = function () { S.tab = 'docs'; try { history.replaceState(null, '', '#docs'); } catch (e) { } renderTab(); };
    b.appendChild(go);
    return b;
  }
  function ensureDocs() {
    if (S.docs) return Promise.resolve(S.docs);
    return api('/driver/profile-docs').then(function (j) { S.docs = j; return j; }).catch(function () { return null; });
  }

  function msgIsMine(m) {
    var me = (S.home && S.home.driver && S.home.driver.code) || '';
    var who = String(m.role || m.by || m.sender || m.from || '');
    return m.mine === true || who === 'driver' || (me && who === me);
  }
  function msgText(m) { return String(m.body || m.text || m.msg || m.message || ''); }
  var WHO_AR = { driver: 'السائق', client: 'العميل', ops: 'التشغيل', operation: 'التشغيل', admin: 'الإدارة', agent: 'الوكيل' };
  function msgWho(m) {
    var w = String(m.label || m.role || m.by || m.sender || '');
    w = w.replace(/الأوبريشن/g, 'التشغيل').replace(/\bops\b/g, 'التشغيل');
    var k = w.trim().toLowerCase();
    return WHO_AR[k] || w;
  }
  function msgAt(m) { return String(m.at || m.created_at || m.ts || m.time || ''); }

  var EMOJIS = ['😀','😄','😊','🙂','😉','😍','😎','🤔','😐','😴','😢','😭','😡','😱','😅','😇','🤝','👍','👎','👌','✌️','🙏','💪','👋','🚚','🚛','📦','⏱️','✅','❌','⚠️','🔥','💧','🌧️','📍','🕐','🔧','⛽','☎️'.replace('☎️','🚧'),'🛑'];
  var MEDIA_WIRED = { img: true, voice: true, loc: true };

  /* ---- بلاغ عن المحادثة: بيروح لصندوق مراجعة التشغيل (/staff/reports) ---- */
  function sheetReport(code) {
    sheetOpen('بلاغ · ' + (code || ''), function (b) {
      b.appendChild(el('div', 'note', 'البلاغ بيروح للتشغيل لوحده. المحادثة زي ما هي — مفيش رسالة بتتعدل ولا بتتشال.'));

      var reasons = ['إساءة أو تحقير', 'تهديد', 'محتوى غير لائق', 'معلومات غلط', 'حاجة تانية'];
      var picked = '';
      var chips = el('div', 'chips');
      reasons.forEach(function (r) {
        var c = el('button', 'chip', esc(r)); c.type = 'button';
        c.addEventListener('click', function () {
          picked = r;
          Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle('on', x === c); });
          upd();
        });
        chips.appendChild(c);
      });
      b.appendChild(el('div', 'xs muted', 'سبب البلاغ'));
      b.appendChild(chips);

      var d = (S.home && S.home.driver) || {};
      var nameIn = el('input', 'inp'); nameIn.type = 'text'; nameIn.placeholder = 'اسمك'; nameIn.value = d.name || '';
      var phIn = el('input', 'inp'); phIn.type = 'tel'; phIn.inputMode = 'tel'; phIn.placeholder = 'رقم موبايلك للمتابعة'; phIn.value = d.phone || '';
      var det = el('textarea', 'chatbox'); det.rows = 3; det.maxLength = 1000; det.placeholder = 'اكتب اللي حصل…';
      b.appendChild(el('div', 'xs muted', 'اسمك'));
      b.appendChild(nameIn);
      b.appendChild(el('div', 'xs muted', 'رقم الموبايل'));
      b.appendChild(phIn);
      b.appendChild(el('div', 'xs muted', 'التفاصيل'));
      b.appendChild(det);

      var out = el('div', 'xs muted', '');
      var go = el('button', 'btn btn-primary', 'ابعت البلاغ'); go.type = 'button';
      b.appendChild(out); b.appendChild(go);

      function ok() {
        return picked && (nameIn.value || '').trim().length >= 2 && (phIn.value || '').replace(/\D/g, '').length >= 8 && (det.value || '').trim().length >= 10;
      }
      function upd() { go.disabled = !ok(); }
      nameIn.oninput = phIn.oninput = det.oninput = upd; upd();

      go.addEventListener('click', function () {
        if (!ok() || go.dataset.busy) return;
        go.dataset.busy = '1'; go.disabled = true; out.textContent = 'بيبعت…';
        api('/public/report', { method: 'POST', body: { name: nameIn.value, phone: phIn.value, type: picked, details: det.value, operation: code, website: '' } })
          .then(function (j) {
            out.className = 'xs okline';
            out.textContent = 'تم. رقم البلاغ ' + ((j && j.code) || '') + ' — التشغيل هيشوفه.';
            go.textContent = 'اتبعت'; go.dataset.busy = '';
          })
          .catch(function (e) {
            out.className = 'xs bad'; out.textContent = (e && e.message) || 'مش قادر أبعت البلاغ — جرّب تاني';
            go.disabled = false; go.dataset.busy = '';
          });
      });
    });
  }

  function sheetChat(cur) {
    sheetOpen('محادثة الرحلة · ' + (cur.code || ''), function (b) {
      var CAP = 1000;
      var code = cur.code;
      b.appendChild(el('div', 'note', 'محادثة جوه التطبيق بينك وبين التشغيل والعميل على الرحلة دي. مش بتتمسح ومش بتتعدّل.'));

      /* بلاغ عن المحادثة — سجل مستقل تمامًا عن الرسائل (مفيش تعديل ولا حذف للرسالة) */
      var repRow = el('div', 'repline');
      var repBtn = el('button', 'repbtn', '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4v16"/><path d="M4 5h12l-1.6 4L16 13H4"/></svg><span>بلاغ</span>');
      repBtn.type = 'button'; repBtn.title = 'بلاغ عن المحادثة';
      repBtn.addEventListener('click', function () { sheetReport(code); });
      repRow.appendChild(repBtn); b.appendChild(repRow);

      var list = el('div', 'msgs'); b.appendChild(list);
      var quick = el('div', 'chips'); b.appendChild(quick);

      /* ---- شريط الوسائط ---- */
      var mbar = el('div', 'mbar');
      var IC = {
        emo: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0"/><circle cx="9" cy="10" r="1" fill="currentColor" stroke="none"/><circle cx="15" cy="10" r="1" fill="currentColor" stroke="none"/></svg>',
        img: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.7l1.2-1.7h5.2L15 6h3.5A2.5 2.5 0 0 1 21 8.5v8A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5Z"/><circle cx="12" cy="12.5" r="3.2"/></svg>',
        voice: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>',
        loc: '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/></svg>'
      };
      var btnEmo = el('button', 'mbtn', IC.emo); btnEmo.type = 'button'; btnEmo.title = 'إيموشن';
      var btnImg = el('button', 'mbtn', IC.img); btnImg.type = 'button'; btnImg.title = 'صورة';
      var btnVoice = el('button', 'mbtn', IC.voice); btnVoice.type = 'button'; btnVoice.title = 'تسجيل صوتي';
      var btnLoc = el('button', 'mbtn', IC.loc); btnLoc.type = 'button'; btnLoc.title = 'موقعي';
      [btnEmo, btnImg, btnVoice, btnLoc].forEach(function (x) { mbar.appendChild(x); });
      b.appendChild(mbar);

      var emoPanel = el('div', 'emopanel hidden'); b.appendChild(emoPanel);
      var imgPick = el('div', 'imgpick hidden'); b.appendChild(imgPick);
      var preview = el('div', 'attprev hidden'); b.appendChild(preview);

      var row = el('div', 'chatrow');
      var ta = el('textarea', 'chatbox'); ta.rows = 2; ta.placeholder = 'اكتب رسالتك…'; ta.maxLength = CAP;
      var send = el('button', 'btn btn-primary', 'ابعت'); send.type = 'button';
      row.appendChild(ta); row.appendChild(send); b.appendChild(row);
      var counter = el('div', 'xs muted chat-count', '');
      var rulesNote = el('div', 'xs muted', '');
      b.appendChild(counter); b.appendChild(rulesNote);

      function refreshCount() {
        var n = (ta.value || '').length;
        counter.textContent = n + ' / ' + CAP + ' حرف';
        counter.className = 'xs chat-count' + (n > CAP ? ' bad' : (n > CAP * 0.9 ? ' warn' : ''));
        send.disabled = !n;
      }
      ta.oninput = refreshCount;
      refreshCount();
      var _t = (/[?&]type=(\d+)/.exec(location.search) || [])[1];
      if (_t) { var _bn = 'رسالة تجربة: الكلام اللي كتبته المفروض يفضل مكانه لو النت قطع. '; var _n = +_t; ta.value = _bn.repeat(Math.ceil(_n / _bn.length) + 1).slice(0, _n); refreshCount(); }
      var _as = (/[?&]autosend=(\d+)/.exec(location.search) || [])[1];
      if (_as) setTimeout(function () { if (send.disabled === false) send.click(); }, +_as || 1400);

      /* ---- إيموشن ---- */
      EMOJIS.forEach(function (e) {
        var x = el('button', 'emo', e); x.type = 'button';
        x.onclick = function () {
          var p = ta.selectionStart == null ? ta.value.length : ta.selectionStart;
          ta.value = ta.value.slice(0, p) + e + ta.value.slice(p);
          ta.selectionStart = ta.selectionEnd = p + e.length;
          ta.focus(); refreshCount();
        };
        emoPanel.appendChild(x);
      });
      btnEmo.onclick = function () { emoPanel.classList.toggle('hidden'); imgPick.classList.add('hidden'); };

      /* ---- صورة ---- */
      var inGal = el('input'); inGal.type = 'file'; inGal.accept = 'image/*'; inGal.className = 'hidden';
      var inCam = el('input'); inCam.type = 'file'; inCam.accept = 'image/*'; inCam.setAttribute('capture', 'environment'); inCam.className = 'hidden';
      b.appendChild(inGal); b.appendChild(inCam);
      var bGal = el('button', 'btn btn-ghost btn-sm', 'من المعرض'); bGal.type = 'button';
      var bCam = el('button', 'btn btn-ghost btn-sm', 'الكاميرا'); bCam.type = 'button';
      imgPick.appendChild(bCam); imgPick.appendChild(bGal);
      btnImg.onclick = function () { imgPick.classList.toggle('hidden'); emoPanel.classList.add('hidden'); };
      bGal.onclick = function () { imgPick.classList.add('hidden'); inGal.click(); };
      bCam.onclick = function () { imgPick.classList.add('hidden'); inCam.click(); };
      [inGal, inCam].forEach(function (inp) { inp.onchange = function () { imgPick.classList.add('hidden'); if (inp.files && inp.files[0]) stageImage(inp.files[0]); inp.value = ''; }; });

      var staged = null; /* {kind, blob, url, name, size, text} */

      function clearPreview() {
        if (staged && staged.url) { try { URL.revokeObjectURL(staged.url); } catch (e) { } }
        staged = null; preview.innerHTML = ''; preview.classList.add('hidden');
      }
      function showPreview() {
        preview.innerHTML = ''; preview.classList.remove('hidden');
        if (staged.kind === 'img') {
          var im = el('img', 'att-img'); im.src = staged.url; preview.appendChild(im);
        } else if (staged.kind === 'voice') {
          var au = el('audio'); au.controls = true; au.src = staged.url; preview.appendChild(au);
        }
        var meta = el('div', 'xs muted', staged.text || '');
        preview.appendChild(meta);
        var acts = el('div', 'att-acts');
        var ok = el('button', 'btn btn-primary btn-sm', 'إرسال'); ok.type = 'button';
        var no = el('button', 'btn btn-ghost btn-sm', 'إلغاء'); no.type = 'button';
        no.onclick = function () { clearPreview(); };
        ok.onclick = function () { sendStaged(ok); };
        if (!MEDIA_WIRED[staged.kind]) { ok.disabled = true; ok.textContent = 'مستني الربط'; }
        acts.appendChild(ok); acts.appendChild(no); preview.appendChild(acts);
        if (!MEDIA_WIRED[staged.kind]) preview.appendChild(el('div', 'xs muted', 'الوسيط جاهز ومظبوط على الشاشة، والربط بالسيرفر لسه مش متوصل.'));
      }
      function stageImage(file) {
        if (file.size > 8 * 1024 * 1024) return toast('الصورة أكبر من ٨ ميجا', true);
        clearPreview();
        staged = { kind: 'img', file: file, url: URL.createObjectURL(file), text: file.name + ' · ' + Math.round(file.size / 1024) + ' ك.ب' };
        showPreview();
      }
      function sendStaged(btn) {
        if (!staged) return;
        if (staged.kind === 'voice') {
          btn.disabled = true; btn.textContent = 'بيبعت…';
          readFileB64(staged.blob).then(function (data) {
            return api('/chat/' + encodeURIComponent(code) + '/audio', { method: 'POST', body: { name: staged.name, data: data, dur: staged.dur } });
          }).then(function () { clearPreview(); return load(); }).then(function () { toast('التسجيل اتبعت'); })
            .catch(function (e) { toast(e.message || 'فشل إرسال التسجيل', true); btn.disabled = false; btn.textContent = 'إرسال'; });
          return;
        }
        if (staged.kind === 'loc') {
          btn.disabled = true; btn.textContent = 'بيبعت…';
          api('/chat/' + encodeURIComponent(code) + '/loc', { method: 'POST', body: { lat: staged.lat, lng: staged.lng, label: staged.label || '' } })
            .then(function () { clearPreview(); return load(); }).then(function () { toast('الموقع اتبعت'); })
            .catch(function (e) { toast(e.message || 'فشل إرسال الموقع', true); btn.disabled = false; btn.textContent = 'إرسال'; });
          return;
        }
        if (staged.kind === 'img') {
          btn.disabled = true; btn.textContent = 'بيبعت…';
          readFileB64(staged.file).then(function (data) {
            return api('/chat/' + encodeURIComponent(code) + '/img', { method: 'POST', body: { name: staged.file.name, data: data } });
          }).then(function () { clearPreview(); return load(); }).then(function () { toast('الصورة اتبعتت'); })
            .catch(function (e) { toast(e.message || 'فشل إرسال الصورة', true); btn.disabled = false; btn.textContent = 'إرسال'; });
        }
      }

      /* ---- تسجيل صوتي ---- */
      var rec = { mr: null, chunks: [], stream: null, t0: 0, timer: null, bar: null };
      btnVoice.onclick = function () { if (rec.mr) stopRec(true); else startRec(); };
      function pickAudioMime() {
        var cands = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
        if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
        for (var i = 0; i < cands.length; i++) if (MediaRecorder.isTypeSupported(cands[i])) return cands[i];
        return '';
      }
      function startRec() {
        if (!navigator.mediaDevices || !window.MediaRecorder) return toast('الجهاز ده مش بيدعم التسجيل', true);
        navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
          rec.stream = stream; rec.chunks = [];
          var mt = pickAudioMime();
          var mr = mt ? new MediaRecorder(stream, { mimeType: mt }) : new MediaRecorder(stream);
          rec.mime = mr.mimeType || mt || 'audio/webm';
          mr.ondataavailable = function (e) { if (e.data && e.data.size) rec.chunks.push(e.data); };
          mr.onstop = function () {
            (rec.stream.getTracks() || []).forEach(function (t) { t.stop(); });
            clearInterval(rec.timer); rec.timer = null; rec.mr = null;
            if (rec.bar) { rec.bar.remove(); rec.bar = null; }
            btnVoice.classList.remove('rec');
            var blob = new Blob(rec.chunks, { type: rec.mime || 'audio/webm' });
            if (!blob.size) return;
            if (blob.size > 5 * 1024 * 1024) { toast('التسجيل أكبر من ٥ ميجا — سجّل أقصر', true); return; }
            clearPreview();
            var secs = Math.max(1, Math.round((Date.now() - rec.t0) / 1000));
            var isMp4 = /mp4|m4a/i.test(rec.mime || '');
            staged = { kind: 'voice', blob: blob, url: URL.createObjectURL(blob), dur: secs,
              name: 'voice-' + Date.now() + (isMp4 ? '.mp4' : '.webm'),
              text: 'تسجيل صوتي · ' + secs + ' ثانية · ' + Math.round(blob.size / 1024) + ' ك.ب' };
            showPreview();
          };
          mr.start(); rec.mr = mr; rec.t0 = Date.now();
          btnVoice.classList.add('rec');
          rec.bar = el('div', 'recbar');
          var dot = el('span', 'recdot');
          var lbl = el('span', 'rec-lbl', 'بيسجّل… 0:00');
          var stop = el('button', 'btn btn-ghost btn-sm', 'إيقاف'); stop.type = 'button';
          stop.onclick = function () { stopRec(false); };
          rec.bar.appendChild(dot); rec.bar.appendChild(lbl); rec.bar.appendChild(stop);
          preview.innerHTML = ''; preview.classList.add('hidden');
          mbar.parentNode.insertBefore(rec.bar, mbar.nextSibling);
          rec.timer = setInterval(function () {
            var s = Math.round((Date.now() - rec.t0) / 1000);
            lbl.textContent = 'بيسجّل… ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' (الحد ٢:٠٠)';
            if (s >= 120) { stopRec(false); toast('وصلنا حد الدقيقتين — التسجيل وقف'); }
          }, 500);
        }).catch(function (err) {
          var m = (err && err.name === 'NotAllowedError') ? 'الميكروفون مرفوض. لازم تسمح للمتصفح بالوصول للميكروفون من إعدادات الموقع.' : 'مش قادر أوصل للميكروفون. اتأكد إنه مش مستخدم في تطبيق تاني.';
          toast(m, true);
        });
      }
      function stopRec(cancel) {
        if (!rec.mr) return;
        if (cancel) { rec.chunks = []; }
        rec.mr.stop();
      }

      /* ---- موقع ---- */
      btnLoc.onclick = function () {
        if (!navigator.geolocation) return toast('الجهاز مش بيدعم تحديد الموقع', true);
        btnLoc.disabled = true;
        navigator.geolocation.getCurrentPosition(function (p) {
          btnLoc.disabled = false;
          clearPreview();
          var la = p.coords.latitude.toFixed(5), ln = p.coords.longitude.toFixed(5), ac = Math.round(p.coords.accuracy || 0);
          staged = { kind: 'loc', lat: +la, lng: +ln, label: 'موقع السواق',
            text: 'موقعي: ' + la + ' , ' + ln + ' (دقة ~' + ac + ' م)' };
          showPreview();
        }, function (err) {
          btnLoc.disabled = false;
          var m = (err && err.code === 1) ? 'الموقع مرفوض. لازم تسمح للمتصفح بالوصول للموقع.' : 'مش قادر أحدد الموقع دلوقتي.';
          toast(m, true);
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
      };

      /* ---- الرسم ---- */
      var PIN = '<svg class="b-pin" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>';
      function paint(j) {
        var msgs = (j && j.messages) || [];
        list.innerHTML = '';
        if (!msgs.length) list.appendChild(el('div', 'empty', 'مفيش رسائل على الرحلة دي لسه. ابدأ انت.'));
        msgs.forEach(function (m) {
          var mine = msgIsMine(m);
          var bub = el('div', 'bub' + (mine ? ' mine' : ''));
          var head = '<div class="b-who">' + esc(msgWho(m) || (mine ? 'أنا' : '')) + (msgAt(m) ? ' · ' + esc(dstr(msgAt(m))) : '') + '</div>';
          if (m.kind === 'audio' && m.audio && m.audio.url) {
            bub.innerHTML = head + '<audio class="b-audio" controls src="' + esc(m.audio.url) + '"></audio>' +
              (m.audio.dur ? '<div class="xs muted">' + esc(String(m.audio.dur)) + ' ثانية</div>' : '');
          } else if (m.kind === 'loc' && m.loc) {
            bub.innerHTML = head + '<div class="b-loc">' + PIN + ' ' + esc(m.loc.label || 'موقع') + '<div class="xs muted">' + esc((m.loc.lat != null ? m.loc.lat : '') + ' , ' + (m.loc.lng != null ? m.loc.lng : '')) + '</div></div>';
          } else if (m.kind === 'img' && m.img && m.img.url) {
            bub.innerHTML = head + '<img class="b-img" src="' + esc(m.img.url) + '" alt="صورة">';
            var im = bub.querySelector('img');
            im.onclick = function () { openViewerUrl(m.img.url, 'صورة في المحادثة'); };
          } else {
            bub.innerHTML = head + '<div class="b-t">' + esc(msgText(m)) + '</div>';
          }
          list.appendChild(bub);
        });
        list.scrollTop = list.scrollHeight;
        var r = (j && j.rules) || {};
        quick.innerHTML = '';
        (r.quick || []).forEach(function (q) {
          var c = el('button', 'chip', esc(q)); c.type = 'button';
          c.onclick = function () { ta.value = q; ta.focus(); refreshCount(); };
          quick.appendChild(c);
        });
        rulesNote.textContent = 'الحد ' + CAP + ' حرف — قسّم رسالتك لو أطول.';
        refreshCount();
      }
      function load() {
        return api('/chat/' + encodeURIComponent(code)).then(paint).catch(function (e) {
          list.innerHTML = ''; list.appendChild(el('div', 'note bad', esc(e.message || 'مش قادر أفتح المحادثة')));
        });
      }
      send.onclick = function () {
        var txt = (ta.value || '').trim();
        if (!txt) return toast('اكتب رسالة الأول', true);
        send.disabled = true; send.textContent = 'بيبعت…';
        api('/chat/' + encodeURIComponent(code), { method: 'POST', body: { body: txt } })
          .then(function () { ta.value = ''; refreshCount(); return load(); })
          .then(function () { toast('اتبعتت'); })
          .catch(function (e) { toast(e.message || 'فشل الإرسال', true); })
          .then(function () { send.disabled = false; send.textContent = 'ابعت'; refreshCount(); });
      };
      load();
    });
  }

  function openViewerUrl(url, title) {
    $('#vw-title').textContent = title || 'صورة';
    var body = $('#vw-body'); body.innerHTML = '';
    var im = el('img'); im.src = url; body.appendChild(im);
    $('#vw-meta').innerHTML = '';
    $('#viewer').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function qbtn(label, fn) {
    var b = el('button', 'btn btn-ghost', esc(label)); b.type = 'button'; b.onclick = fn; return b;
  }

  /* ---------------- actions ---------------- */
  function act(path, body, okMsg) {
    if (S.busy) return Promise.reject(new Error('في عملية شغالة'));
    S.busy = true;
    return api(path, { method: 'POST', body: body || {} }).then(function (j) {
      S.busy = false;
      toast(okMsg || 'تم');
      sheetClose();
      return boot().then(function () { return j; });
    }).catch(function (e) {
      S.busy = false;
      toast(e.message || 'فشل', true);
      throw e;
    });
  }

  function sheetStatus(cur, to) {
    sheetOpen('تأكيد: ' + to, function (b) {
      b.appendChild(el('div', 'note', 'هتغيّر حالة الرحلة ' + esc(cur.code) + ' لـ«' + esc(to) + '». الخطوة دي مش بتترجع.'));
      var btn = el('button', 'btn btn-primary btn-block btn-lg', 'تأكيد ' + esc(to)); btn.type = 'button';
      btn.onclick = function () { act('/driver/status', { to: to }, 'تم تحديث الرحلة'); };
      b.appendChild(btn);
    });
  }

  function sheetCustody(cur) {
    sheetOpen('تأكيد استلام العهدة', function (b) {
      var f = el('label', 'fld', '<span>المرحلة</span>');
      var sel = el('select');
      ['قبل التحرك', 'بعد التحميل', 'قبل التفريغ', 'بعد التفريغ'].forEach(function (s) { var o = el('option', null, esc(s)); o.value = s; sel.appendChild(o); });
      f.appendChild(sel); b.appendChild(f);
      var f2 = el('label', 'fld', '<span>ملاحظة (اختياري)</span>'); var inp = el('input'); inp.type = 'text'; f2.appendChild(inp); b.appendChild(f2);
      var btn = el('button', 'btn btn-primary btn-block', 'تأكيد'); btn.type = 'button';
      btn.onclick = function () { act('/driver/custody-confirm', { code: cur.code, stage: sel.value, note: inp.value || null }, 'تم تأكيد العهدة'); };
      b.appendChild(btn);
    });
  }

  function sheetWeights(cur) {
    sheetOpen('الأوزان', function (b) {
      b.appendChild(el('div', 'note', 'وزن التفريغ مطلوب قبل تأكيد التسليم. لو فيه فرق، التشغيل بيتبلّغ أوتوماتيك.'));
      var f1 = el('label', 'fld', '<span>وزن التحميل (طن)</span>'); var i1 = el('input'); i1.type = 'number'; i1.step = '0.01'; i1.inputMode = 'decimal'; i1.value = cur.load_weight == null ? '' : cur.load_weight; f1.appendChild(i1); b.appendChild(f1);
      var f2 = el('label', 'fld', '<span>وزن التفريغ (طن)</span>'); var i2 = el('input'); i2.type = 'number'; i2.step = '0.01'; i2.inputMode = 'decimal'; i2.value = cur.unload_weight == null ? '' : cur.unload_weight; f2.appendChild(i2); b.appendChild(f2);
      if (cur.weight_diff != null) b.appendChild(el('div', 'note warn', 'الفرق المسجّل: ' + esc(cur.weight_diff) + ' طن'));
      var btn = el('button', 'btn btn-primary btn-block', 'حفظ'); btn.type = 'button';
      btn.onclick = function () {
        var body = { code: cur.code };
        if (i1.value !== '') body.load_weight = i1.value;
        if (i2.value !== '') body.unload_weight = i2.value;
        if (body.load_weight == null && body.unload_weight == null) return toast('اكتب وزن واحد على الأقل', true);
        act('/driver/weights', body, 'تم حفظ الأوزان');
      };
      b.appendChild(btn);
    });
  }

  /* ---------------- إثبات التسليم: صورة · توقيع العميل · كود ٤ أرقام ---------------- */
  function postPodAlt(cur, body) {
    return fetch('/api/operations/' + encodeURIComponent(cur.code) + '/pod-alt', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-Requested-With': 'app' },
      body: JSON.stringify(body)
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) { j = { error: t }; }
        return { status: r.status, ok: r.ok, j: j || {} };
      });
    });
  }

  function sheetPod(cur) {
    sheetOpen('إثبات التسليم', function (b) {
      b.appendChild(el('div', 'note', 'التسليم مش بيتقفل من غير إثبات. اختار واحد من التلاتة — كلهم بيسدّوا القفل المالي زي بعض.'));

      var seg = el('div', 'seg');
      var holder = el('div');
      var err = el('div', 'note bad hidden', '');
      var mode = 'photo';

      /* ١) صورة */
      var photoBox = el('div');
      photoBox.appendChild(el('div', 'note', 'صورة واضحة (JPG / PNG) أو PDF، أقصى ٨ ميجا.'));
      var fp = filePicker(); photoBox.appendChild(fp.box);
      var pbtn = el('button', 'btn btn-primary btn-block', 'ارفع الصورة'); pbtn.type = 'button';
      pbtn.onclick = function () {
        if (!fp.input.files || !fp.input.files[0]) return toast('اختار ملف الأول', true);
        var file = fp.input.files[0];
        if (file.size > 8 * 1024 * 1024) return toast('الملف أكبر من ٨ ميجا', true);
        pbtn.disabled = true; pbtn.textContent = 'بيرفع…';
        readFileB64(file).then(function (data) {
          return act('/driver/pod', { code: cur.code, name: file.name, data: data }, 'اتسجل إثبات التسليم');
        }).catch(function () { pbtn.disabled = false; pbtn.textContent = 'ارفع الصورة'; });
      };
      photoBox.appendChild(pbtn);

      /* ٢) توقيع العميل */
      var sigBox = el('div', 'hidden');
      sigBox.appendChild(el('div', 'note', 'خلّي العميل يوقّع بإصبعه في المساحة دي.'));
      var wrap = el('div', 'sigwrap');
      var cv = document.createElement('canvas');
      cv.className = 'sigpad'; cv.width = 900; cv.height = 380;
      var ctx = cv.getContext('2d');
      ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#F1EEE6';
      wrap.appendChild(cv);
      wrap.appendChild(el('div', 'sighint', 'وقّع هنا'));
      sigBox.appendChild(wrap);
      var strokes = [], drawing = null;
      function cpos(e) { var r = cv.getBoundingClientRect(); return { x: Math.round((e.clientX - r.left) * (cv.width / r.width)), y: Math.round((e.clientY - r.top) * (cv.height / r.height)) }; }
      cv.addEventListener('pointerdown', function (e) {
        e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
        drawing = [cpos(e)]; strokes.push(drawing); wrap.classList.add('has'); err.classList.add('hidden');
      });
      cv.addEventListener('pointermove', function (e) {
        if (!drawing) return; e.preventDefault();
        var p = cpos(e), a = drawing[drawing.length - 1];
        drawing.push(p);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { cv.addEventListener(ev, function () { drawing = null; }); });
      var sigRow = el('div', 'btn-row');
      var clr = el('button', 'btn btn-ghost', 'امسح'); clr.type = 'button';
      clr.onclick = function () { strokes = []; ctx.clearRect(0, 0, cv.width, cv.height); wrap.classList.remove('has'); };
      var sbtn = el('button', 'btn btn-primary', 'ارفع التوقيع'); sbtn.type = 'button';
      sbtn.onclick = function () {
        var pts = 0;
        var paths = strokes.map(function (s) {
          pts += s.length; if (!s.length) return '';
          var d = 'M' + s.map(function (p) { return p.x + ' ' + p.y; }).join(' L');
          return '<path d="' + d + '" fill="none" stroke="#111" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>';
        }).join('');
        if (pts < 2) return toast('وقّع الأول قبل الرفع', true);
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + cv.width + ' ' + cv.height + '">' + paths + '</svg>';
        var payload = 'data:image/svg+xml;base64,' + btoa(svg);
        if (payload.length > 400 * 1024) return toast('التوقيع كبير — امسح ووقّع تاني', true);
        send({ kind: 'signature', payload: payload }, sbtn, 'ارفع التوقيع');
      };
      sigRow.appendChild(clr); sigRow.appendChild(sbtn);
      sigBox.appendChild(sigRow);

      /* ٣) كود ٤ أرقام */
      var codeBox = el('div', 'hidden');
      codeBox.appendChild(el('div', 'note', 'خد الكود من العميل واكتبه هنا. ٤ أرقام.'));
      var cin = el('input', 'codein'); cin.type = 'text'; cin.inputMode = 'numeric'; cin.maxLength = 4;
      cin.setAttribute('autocomplete', 'one-time-code'); cin.placeholder = '0000';
      cin.addEventListener('input', function () { cin.value = String(cin.value || '').replace(/[^0-9]/g, '').slice(0, 4); });
      codeBox.appendChild(cin);
      var cbtn = el('button', 'btn btn-primary btn-block', 'تأكيد الكود'); cbtn.type = 'button';
      cbtn.onclick = function () {
        var v = String(cin.value || '').replace(/[^0-9]/g, '');
        if (v.length !== 4) return toast('اكتب ٤ أرقام', true);
        send({ kind: 'code', payload: v }, cbtn, 'تأكيد الكود');
      };
      codeBox.appendChild(cbtn);

      var MODES = [['photo', 'صورة'], ['signature', 'توقيع العميل'], ['code', 'كود ٤ أرقام']];
      MODES.forEach(function (m) {
        var t = el('button', m[0] === mode ? 'on' : null, m[1]); t.type = 'button';
        t.onclick = function () {
          mode = m[0];
          Array.prototype.forEach.call(seg.querySelectorAll('button'), function (x) { x.classList.remove('on'); });
          t.classList.add('on');
          photoBox.classList.toggle('hidden', mode !== 'photo');
          sigBox.classList.toggle('hidden', mode !== 'signature');
          codeBox.classList.toggle('hidden', mode !== 'code');
          err.classList.add('hidden');
        };
        seg.appendChild(t);
      });

      holder.appendChild(photoBox); holder.appendChild(sigBox); holder.appendChild(codeBox);
      b.appendChild(seg); b.appendChild(holder); b.appendChild(err);

      function send(bodyObj, btn, label) {
        err.classList.add('hidden');
        btn.disabled = true; btn.textContent = 'بيبعت…';
        postPodAlt(cur, bodyObj).then(function (r) {
          if (r.ok) { toast('اتسجل إثبات التسليم'); sheetClose(); return boot(); }
          btn.disabled = false; btn.textContent = label;
          var msg = (r.j && r.j.error) ? r.j.error : ('خطأ ' + r.status);
          if (r.status === 409) { msg = 'فيه إثبات مسجل بالفعل على النقلة دي.'; boot(); }
          if (r.status === 400 && r.j && r.j.attempts_left != null) msg = msg + ' · فاضل ' + r.j.attempts_left + ' محاولات';
          err.textContent = msg; err.classList.remove('hidden');
          toast(msg, true);
        }).catch(function () {
          btn.disabled = false; btn.textContent = label;
          err.textContent = 'مفيش اتصال. جرّب تاني لما النت يرجع.';
          err.classList.remove('hidden');
        });
      }
    });
  }

  function pickUpload(title, cur, path) {
    sheetOpen(title, function (b) {
      b.appendChild(el('div', 'note', 'صورة واضحة (JPG / PNG) أو PDF، أقصى ٨ ميجا.'));
      var fp = filePicker(); b.appendChild(fp.box);
      var inp = fp.input;
      var btn = el('button', 'btn btn-primary btn-block', 'ارفع'); btn.type = 'button';
      btn.onclick = function () {
        if (!inp.files || !inp.files[0]) return toast('اختار ملف الأول', true);
        var file = inp.files[0];
        if (file.size > 8 * 1024 * 1024) return toast('الملف أكبر من ٨ ميجا', true);
        btn.disabled = true; btn.textContent = 'بيرفع…';
        readFileB64(file).then(function (data) {
          return act(path, { code: cur.code, name: file.name, data: data }, 'تم الرفع');
        }).catch(function () { btn.disabled = false; btn.textContent = 'ارفع'; });
      };
      b.appendChild(btn);
    });
  }

  function sheetAccept(cur) {
    sheetOpen('الرحلة محتاجة قبولك', function (b) {
      b.appendChild(el('div', 'note', esc(cur.code) + ' · ' + esc(cur.from_place || '') + ' ← ' + esc(cur.to_place || '')));
      var f = el('label', 'fld', '<span>سبب الرفض (لو هترفض)</span>'); var inp = el('input'); inp.type = 'text'; f.appendChild(inp); b.appendChild(f);
      var row = el('div', 'btn-row');
      var yes = el('button', 'btn btn-primary', 'قبول'); yes.type = 'button';
      yes.onclick = function () { act('/driver/ops/' + encodeURIComponent(cur.code) + '/accept', { ok: true }, 'تم قبول الرحلة'); };
      var no = el('button', 'btn btn-danger', 'رفض'); no.type = 'button';
      no.onclick = function () {
        if (!inp.value.trim()) return toast('اكتب سبب الرفض', true);
        act('/driver/ops/' + encodeURIComponent(cur.code) + '/accept', { ok: false, note: inp.value.trim() }, 'تم رفض الرحلة');
      };
      row.appendChild(no); row.appendChild(yes); b.appendChild(row);
    });
  }

  function sheetPapers(cur) {
    sheetOpen('العهدة والبوليصة', function (b) {
      var rows = el('div', 'list');
      rows.appendChild(kv('العهدة', cur.has_custody === 'نعم' ? 'عليها عهدة' : 'مفيش عهدة'));
      rows.appendChild(kv('تأكيد العهدة', cur.custody_confirmed ? 'متأكدة' : 'لسه'));
      rows.appendChild(kv('البوليصة', cur.waybill_status || '—'));
      rows.appendChild(kv('وزن التحميل', cur.load_weight == null ? '—' : cur.load_weight + ' طن'));
      rows.appendChild(kv('وزن التفريغ', cur.unload_weight == null ? '—' : cur.unload_weight + ' طن'));
      b.appendChild(rows);
      if (cur.custody_required && !cur.custody_confirmed) {
        var c = el('button', 'btn btn-ghost btn-block', 'تأكيد استلام العهدة'); c.type = 'button';
        c.onclick = function () { sheetClose(); sheetCustody(cur); }; b.appendChild(c);
      }
      var w = el('button', 'btn btn-ghost btn-block', 'تحديث حالة البوليصة الورقية'); w.type = 'button';
      w.onclick = function () {
        sheetOpen('البوليصة الورقية', function (b2) {
          var f = el('label', 'fld', '<span>الحالة</span>'); var sel = el('select');
          ['مع السائق', 'تم تسليمها للعميل'].forEach(function (s) { var o = el('option', null, esc(s)); o.value = s; sel.appendChild(o); });
          if (cur.waybill_status === 'تم تسليمها للعميل') sel.value = 'تم تسليمها للعميل';
          f.appendChild(sel); b2.appendChild(f);
          var btn = el('button', 'btn btn-primary btn-block', 'حفظ'); btn.type = 'button';
          btn.onclick = function () { act('/driver/waybill', { code: cur.code, status: sel.value }, 'تم تحديث البوليصة'); };
          b2.appendChild(btn);
        });
      };
      b.appendChild(w);
    });
  }

  function kv(k, v) { var r = el('div', 'row'); r.innerHTML = '<div class="r-main"><div class="r-t">' + esc(k) + '</div></div><div class="r-v">' + esc(v) + '</div>'; return r; }

  function sheetDetail(cur) {
    sheetOpen('تفاصيل ' + cur.code, function (b) {
      var rows = el('div', 'list');
      [['الكود', cur.code], ['التاريخ', dstr(cur.start_date)], ['من', cur.from_place], ['إلى', cur.to_place], ['الحمولة', cur.cargo], ['الطن', cur.tons], ['العربية', cur.plate], ['الحالة', cur.status], ['الخطوة الجاية', cur.next || '—'], ['تاريخ التسليم', cur.delivery_date ? dstr(cur.delivery_date) : '—'], ['صور التحميل', cur.load_photos || 0], ['إثبات التسليم', cur.pod || 0]].forEach(function (x) { rows.appendChild(kv(x[0], x[1] == null ? '—' : x[1])); });
      if (cur.calc && cur.calc.calc) rows.appendChild(kv('طريقة الحساب', cur.calc.calc));
      b.appendChild(rows);
      if (cur.can_load_photo) {
        var lp = el('button', 'btn btn-ghost btn-block', 'صور التحميل (' + (cur.load_photos || 0) + ')'); lp.type = 'button';
        lp.onclick = function () { sheetClose(); pickUpload('صور التحميل', cur, '/driver/load-photo'); }; b.appendChild(lp);
      }
      if (cur.can_pod) {
        var pd = el('button', 'btn btn-ghost btn-block', 'إثبات التسليم (' + (cur.pod || 0) + ')'); pd.type = 'button';
        pd.onclick = function () { sheetClose(); sheetPod(cur); }; b.appendChild(pd);
      }
      if (cur.status === 'تم التسليم') b.appendChild(rtBox(cur.code, true));   /* تقييم رحلة سابقة من الهيستوري */
    });
  }

  function sheetIncident(cur) {   /* drvinc-type-geo-photo 2026-12-10: نوع من القايمة + موقع GPS + صورة اختيارية */
    sheetOpen('بلاغ عطل / حادث', function (b) {
      var L = (S.home && S.home.lists) || {};
      var types = (L.incident_types && L.incident_types.length) ? L.incident_types : ['حادث', 'عطل', 'تلف بضاعة', 'تأخير', 'أخرى'];
      var sevs = (L.severity && L.severity.length) ? L.severity : ['بسيط', 'متوسط', 'جسيم'];
      b.appendChild(el('div', 'note', 'النوع إجباري، والموقع بيتحدد تلقائي من GPS الموبايل وقت البلاغ.' + (cur ? ' البلاغ هيتربط بالرحلة ' + esc(cur.code) + '.' : '')));
      var f1 = el('label', 'fld', '<span>النوع (إجباري)</span>'); var s1 = el('select');
      var ph = el('option', null, '— اختار النوع —'); ph.value = ''; s1.appendChild(ph);
      types.forEach(function (x) { var o = el('option', null, esc(x)); o.value = x; s1.appendChild(o); });
      f1.appendChild(s1); b.appendChild(f1);
      var f2 = el('label', 'fld', '<span>الخطورة</span>'); var s2 = el('select');
      sevs.forEach(function (x) { var o = el('option', null, esc(x)); o.value = x; if (x === 'متوسط') o.selected = true; s2.appendChild(o); });
      f2.appendChild(s2); b.appendChild(f2);
      var f3 = el('label', 'fld', '<span>الوصف</span>'); var t = el('textarea'); t.rows = 4; f3.appendChild(t); b.appendChild(f3);
      var geo = { lat: null, lng: null, acc: null };
      var gbox = el('div', 'note', 'الموقع: بيتحدد…');
      b.appendChild(gbox);
      var setGeo = function (la, ln, ac) { geo.lat = la; geo.lng = ln; geo.acc = ac; gbox.textContent = 'الموقع: اتحدد ' + '\u2066(' + Number(la).toFixed(5) + ', ' + Number(ln).toFixed(5) + ')\u2069'; };
      if (S.gps && S.gps.last) setGeo(S.gps.last.lat, S.gps.last.lng, S.gps.last.acc);
      if (navigator.geolocation) navigator.geolocation.getCurrentPosition(function (p) { setGeo(p.coords.latitude, p.coords.longitude, p.coords.accuracy); }, function () { if (geo.lat == null) gbox.textContent = 'الموقع: مش متاح — اسمح بالموقع من المتصفح، أو ابعت البلاغ من غير موقع.'; }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
      b.appendChild(el('div', 'note', 'صورة اختيارية (JPG / PNG) — أقصى ٨ ميجا.'));
      var fp = filePicker(); b.appendChild(fp.box);
      var btn = el('button', 'btn btn-primary btn-block', 'ابعت البلاغ'); btn.type = 'button';
      btn.onclick = function () {
        if (!s1.value) return toast('اختار نوع البلاغ من القايمة', true);
        if (t.value.trim().length < 5) return toast('اكتب وصف المشكلة', true);
        var body = { type: s1.value, severity: s2.value, details: t.value.trim() };
        if (cur) body.code = cur.code;
        if (geo.lat != null && geo.lng != null) { body.lat = geo.lat; body.lng = geo.lng; if (geo.acc) body.acc = Math.round(geo.acc); }
        var file = fp.input.files && fp.input.files[0];
        var go = function () { act('/driver/incident', body, 'البلاغ وصل للتشغيل'); };
        if (!file) return go();
        if (file.size > 8 * 1024 * 1024) return toast('الصورة أكبر من ٨ ميجا', true);
        btn.disabled = true; btn.textContent = 'بيبعت…';
        readFileB64(file).then(function (data) { body.photo = { name: file.name, data: data }; go(); }).catch(function () { btn.disabled = false; btn.textContent = 'ابعت البلاغ'; });
      };
      b.appendChild(btn);
    });
  }

  function sheetSos(cur) {
    sheetOpen('استغاثة', function (b) {
      b.appendChild(el('div', 'note bad', 'الاستغاثة بتروح لغرفة التشغيل فورًا. استخدمها في الخطر بس.'));
      var f = el('label', 'fld', '<span>السبب (اختياري)</span>'); var inp = el('input'); inp.type = 'text'; f.appendChild(inp); b.appendChild(f);
      var btn = el('button', 'btn btn-danger btn-block btn-lg', 'ابعت الاستغاثة'); btn.type = 'button';
      btn.onclick = function () {
        var body = { reason: inp.value || '' };
        var send = function () {
          act('/driver/sos', body, 'الاستغاثة وصلت').catch(function () { });
        };
        if (S.gps.last) { body.lat = S.gps.last.lat; body.lng = S.gps.last.lng; return send(); }
        if (navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(function (p) { body.lat = p.coords.latitude; body.lng = p.coords.longitude; send(); }, function () { send(); }, { timeout: 6000 });
        } else send();
      };
      b.appendChild(btn);
    });
  }

  /* ---------------- GPS ---------------- */
  function gpsChip() {
    var c = $('#btn-gps'), l = $('#gps-label');
    c.classList.remove('on'); c.classList.remove('busy');
    if (S.gps.on && S.gps.last) { c.classList.add('on'); l.textContent = 'الموقع شغال'; }
    else if (S.gps.on) { c.classList.add('busy'); l.textContent = 'بيحدد الموقع'; }
    else { l.textContent = 'الموقع واقف'; }
  }
  function startGpsIfNeeded() {
    var cur = S.home && S.home.current;
    if (!cur) { stopGps(); return; }
    if (S.gps.on) return;
    startGps(true);
  }
  function startGps(silent) {
    if (!navigator.geolocation) { if (!silent) toast('الجهاز مش بيدعم تحديد الموقع', true); return; }
    var every = Math.max(10, +((S.home && S.home.every) || 20));
    S.gps.id = navigator.geolocation.watchPosition(function (p) {
      S.gps.last = { lat: p.coords.latitude, lng: p.coords.longitude, t: Date.now() };
      gpsChip();
    }, function () { if (!silent) toast('مش قادر أجيب الموقع', true); stopGps(); }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
    S.gps.timer = setInterval(function () {
      if (!S.gps.last) return;
      if (!(S.home && S.home.current)) return;
      api('/driver/points', { method: 'POST', body: { points: [S.gps.last] } }).catch(function () { });
    }, every * 1000);
    S.gps.on = true; gpsChip();
  }
  function stopGps() {
    if (S.gps.id != null) { try { navigator.geolocation.clearWatch(S.gps.id); } catch (e) { } }
    if (S.gps.timer) clearInterval(S.gps.timer);
    S.gps.id = null; S.gps.timer = null; S.gps.on = false; gpsChip();
  }

  /* ---------------- docs ---------------- */
  function docOf(j, kind) {
    var best = null;
    (j.docs || []).forEach(function (d) { if (d.kind === kind && (!best || d.id > best.id)) best = d; });
    return best;
  }
  function isOptional(j, kind) { return (j.optional_kinds || []).indexOf(kind) >= 0; }

  function renderDocs() {
    var p = $('#pane-docs'); p.innerHTML = '';
    if (!S.docs) {
      p.appendChild(el('div', 'card', '<div class="empty">بيحمّل…</div>'));
      api('/driver/profile-docs').then(function (j) { S.docs = j; renderDocs(); }).catch(function (e) { p.innerHTML = ''; p.appendChild(el('div', 'note bad', esc(e.message))); });
      return;
    }
    var j = S.docs;
    var req = (j.kinds || []).filter(function (k) { return !isOptional(j, k); });
    var opt = (j.kinds || []).filter(function (k) { return isOptional(j, k); });
    var missing = req.filter(function (k) { return !docOf(j, k); });

    var head = el('div', 'card');
    head.appendChild(el('div', 'card-h', '<div class="card-t">مستنداتي</div><div class="xs muted">' + req.length + ' إلزامي · ' + opt.length + ' اختياري</div>'));
    head.appendChild(el('div', 'small muted', missing.length ? ('ناقص: ' + missing.map(esc).join(' · ')) : 'كل المستندات الإلزامية مرفوعة'));
    p.appendChild(head);

    function group(title, kinds) {
      if (!kinds.length) return;
      var box = el('div', 'card');
      box.appendChild(el('div', 'card-h', '<div class="card-t">' + title + '</div>'));
      var list = el('div', 'list');
      kinds.forEach(function (kind) {
        var d = docOf(j, kind);
        var r = el('div', 'row');
        var state = d ? (d.review || 'بانتظار المراجعة') : 'مرفوعش';
        var st = d ? (d.review === 'معتمد' ? 'pill acc' : (d.review === 'مرفوض' ? 'pill bad' : 'pill warn')) : 'pill mute';
        var sub = d ? ((d.name || '') + (d.expiry ? ' · ينتهي ' + dstr(d.expiry) : '')) : 'مفيش ملف';
        r.innerHTML = '<div class="r-main"><div class="r-t">' + esc(kind) + '</div><div class="r-s">' + esc(sub) + '</div></div><span class="' + st + '">' + esc(state) + '</span>';
        var acts = el('div', 'row-acts');
        if (d) { var vw = el('button', 'btn btn-ghost btn-sm', 'شوف'); vw.type = 'button'; vw.onclick = function () { openDoc(kind, d); }; acts.appendChild(vw); }
        var up = el('button', 'btn btn-ghost btn-sm', d ? 'استبدال' : 'رفع'); up.type = 'button';
        up.onclick = function () { uploadDoc(kind); };
        acts.appendChild(up); r.appendChild(acts);
        list.appendChild(r);
      });
      box.appendChild(list); p.appendChild(box);
    }
    group('إلزامي', req);
    group('اختياري', opt);
    if (/^#doc/.test(location.hash)) {
      var first = null, fk = null;
      var want = (location.hash.split('-')[1] || '');
      req.concat(opt).forEach(function (k) { var dd = docOf(j, k); if (!dd || !dd.id) return; if (want && String(dd.id) === want) { first = dd; fk = k; } else if (!first && !want) { first = dd; fk = k; } });
      if (first) openDoc(fk, first);
    }
  }


  function docIsImg(d) { return /^image\//i.test(d.mime || '') || /\.(png|jpe?g|webp|gif)$/i.test(d.name || ''); }
  function docIsPdf(d) { return /pdf/i.test(d.mime || '') || /\.pdf$/i.test(d.name || ''); }
  function kb(n) { if (!n) return ''; return (n >= 1048576 ? (Math.round(n / 104857.6) / 10) + ' ميجا' : Math.round(n / 1024) + ' ك.ب'); }
  function openDoc(kind, d) {
    if (!d || !d.id) return toast('مفيش ملف مرفوع على البند ده', true);
    var url = '/api/attachments/' + d.id + '/file';
    $('#vw-title').textContent = kind;
    var body = $('#vw-body'); body.innerHTML = '';
    if (docIsImg(d)) {
      var im = el('img'); im.src = url; im.alt = d.name || kind;
      im.onerror = function () { body.innerHTML = ''; body.appendChild(el('div', 'note bad', 'الصورة مش ظاهرة دلوقتي. جرّب تفتحها من الزرار تحت.')); };
      body.appendChild(im);
      var open2 = el('a', 'btn btn-ghost btn-sm', 'افتح الصورة لوحدها'); open2.href = url; open2.target = '_blank'; open2.rel = 'noopener'; body.appendChild(open2);
    } else if (docIsPdf(d)) {
      var fr = el('iframe'); fr.src = url; body.appendChild(fr);
      var op = el('a', 'btn btn-ghost btn-sm', 'افتح الـPDF في تاب جديد'); op.href = url; op.target = '_blank'; op.rel = 'noopener'; body.appendChild(op);
    } else {
      var dl = el('a', 'btn btn-primary btn-sm', 'نزّل الملف'); dl.href = url + '?dl=1'; dl.rel = 'noopener'; body.appendChild(dl);
    }
    var state = d.review || 'بانتظار المراجعة';
    var st = d.review === 'معتمد' ? 'pill acc' : (d.review === 'مرفوض' ? 'pill bad' : 'pill warn');
    var meta = $('#vw-meta'); meta.innerHTML = '';
    function mr(k, v) { if (!v) return; var x = el('div', 'm-row'); x.innerHTML = '<span class="k">' + esc(k) + '</span><span class="v">' + esc(v) + '</span>'; meta.appendChild(x); }
    mr('الملف', d.name || '—');
    var stRow = el('div', 'm-row'); stRow.innerHTML = '<span class="k">الحالة</span><span class="' + st + '">' + esc(state) + '</span>'; meta.appendChild(stRow);
    mr('اترفع في', d.created_at ? dstr(d.created_at) : '');
    mr('الحجم', kb(d.size));
    mr('ينتهي في', d.expiry ? dstr(d.expiry) : '');
    mr('راجعه', d.review_by || '');
    mr('ملاحظة المراجعة', d.review_note || '');
    $('#viewer').classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeDoc() { $('#viewer').classList.add('hidden'); document.body.style.overflow = ''; }

  function uploadDoc(kind) {
    sheetOpen('رفع: ' + kind, function (b) {
      var fp = filePicker(); b.appendChild(fp.box); var fi = fp.input;
      var f2 = el('label', 'fld', '<span>تاريخ الانتهاء (اختياري)</span>'); var dt = el('input'); dt.type = 'date'; f2.appendChild(dt); b.appendChild(f2);
      var btn = el('button', 'btn btn-primary btn-block', 'ارفع'); btn.type = 'button';
      btn.onclick = function () {
        if (!fi.files || !fi.files[0]) return toast('اختار ملف', true);
        var file = fi.files[0];
        btn.disabled = true; btn.textContent = 'بيرفع…';
        readFileB64(file).then(function (data) {
          return api('/driver/profile-docs', { method: 'POST', body: { kind: kind, name: file.name, data: data, expiry: dt.value || null } });
        }).then(function () { S.docs = null; sheetClose(); toast('تم الرفع'); renderDocs(); })
          .catch(function (e) { toast(e.message, true); btn.disabled = false; btn.textContent = 'ارفع'; });
      };
      b.appendChild(btn);
    });
  }

  /* ---------------- money ---------------- */
  function renderMoney() {
    var p = $('#pane-money'); p.innerHTML = '';
    if (!S.money) {
      p.appendChild(el('div', 'card', '<div class="empty">بيحمّل…</div>'));
      api('/driver/money').then(function (j) { S.money = j; renderMoney(); }).catch(function (e) { p.innerHTML = ''; p.appendChild(el('div', 'note bad', esc(e.message))); });
      return;
    }
    var j = S.money, t = j.totals || {};
    var trips0 = j.trips || [];
    var hasMoney = trips0.length > 0 || (+t.tip_total || 0) !== 0 || (+t.custody || 0) !== 0;
    if (!hasMoney) {
      var ec = el('div', 'card');
      ec.appendChild(el('div', 'card-h', '<div class="card-t">فلوسي</div>'));
      ec.appendChild(el('div', 'empty', 'مفيش رحلات مسلّمة على حسابك لحد دلوقتي.<br>الإكرامية والعهدة بيظهروا هنا أول ما أول رحلة تتسلّم.'));
      p.appendChild(ec);
      if (j.note) p.appendChild(el('div', 'note', esc(j.note)));
      return;
    }
    var head = el('div', 'hero');
    head.innerHTML = '<div class="hero-top"><div><div class="card-t">الإكرامية</div><div style="font-size:26px;font-weight:800">' + money(t.tip_total) + ' <span class="small muted">ج.م</span></div></div>' +
      '<div style="text-align:end"><div class="card-t">العهدة</div><div style="font-size:18px;font-weight:800;color:var(--muted)">' + money(t.custody) + '</div></div></div>' +
      (j.note ? '<div class="xs muted">' + esc(j.note) + '</div>' : '');
    p.appendChild(head);
    var list = el('div', 'list');
    (j.trips || []).forEach(function (x) {
      var r = el('div', 'row');
      r.innerHTML = '<div class="r-main"><div class="r-t">' + esc(x.code) + '</div><div class="r-s">' + esc(x.route || '') + ' · ' + dstr(x.date) + '</div></div><div class="r-v">' + money(x.tip_total) + '</div>';
      list.appendChild(r);
    });
    if (!(j.trips || []).length) list.appendChild(el('div', 'empty', 'مفيش رحلات مسلّمة على حسابك لحد دلوقتي.'));
    p.appendChild(list);
  }

  /* ---------------- account ---------------- */
  /* ---------------- إشعارات الموبايل + التثبيت ---------------- */
  var pushOk = function () { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; };
  var b64u8 = function (s) { var p = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4); return Uint8Array.from(atob(p), function (c) { return c.charCodeAt(0); }); };
  var swReg = null;
  function swInit() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    return navigator.serviceWorker.register('/app/driver/sw.js', { scope: '/app/driver/' }).then(function (r) { swReg = r; return navigator.serviceWorker.ready; }).catch(function () { return null; });
  }
  function pushSubGet() { return swInit().then(function (reg) { return reg ? reg.pushManager.getSubscription() : null; }).catch(function () { return null; }); }
  function pushSyncNow() { if (!pushOk() || Notification.permission !== 'granted') return; pushSubGet().then(function (sub) { if (sub) api('/notify/subscribe', { method: 'POST', body: sub.toJSON() }).catch(function () { }); }); }
  function pushEnableNow() {
    if (!pushOk()) { toast('الجهاز أو المتصفح ده مش بيدعم إشعارات الموبايل', true); return Promise.resolve(false); }
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') { toast('الإشعارات مقفولة. افتحها من إعدادات المتصفح للموقع ده وجرّب تاني.', true); return false; }
      return swInit().then(function (reg) {
        if (!reg) throw new Error('عامل الخدمة مش شغال');
        return api('/notify').then(function (n) {
          return reg.pushManager.getSubscription().then(function (sub) { return sub || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u8(n.push_key) }); });
        }).then(function (sub) { return api('/notify/subscribe', { method: 'POST', body: sub.toJSON() }); }).then(function () { toast('إشعارات الموبايل اتفعّلت على الجهاز ده'); return true; });
      });
    }).catch(function (e) { toast('تعذر تفعيل الإشعارات: ' + (e.message || e), true); return false; });
  }
  function pushDisableNow() {
    return pushSubGet().then(function (sub) { if (!sub) return; return api('/notify/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).then(function () { return sub.unsubscribe(); }).then(function () { toast('اتوقفت إشعارات الموبايل على الجهاز ده'); }); }).catch(function (e) { toast(e.message || 'تعذر الإيقاف', true); });
  }
  var installEv = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEv = e; var c = document.getElementById('inst-card'); if (c) c.classList.remove('hidden'); });
  window.addEventListener('appinstalled', function () { installEv = null; var c = document.getElementById('inst-card'); if (c) c.classList.add('hidden'); });
  function deviceCard() {
    var c = el('div', 'card'); c.id = 'dev-card';
    c.appendChild(el('div', 'card-t', 'الإشعارات والتثبيت'));
    var row = el('div', 'row'); var st = el('div', 'r-main'); row.appendChild(st);
    var btn = el('button', 'btn btn-sm btn-ghost', '…'); btn.type = 'button'; row.appendChild(btn); c.appendChild(row);
    function paint() {
      if (!pushOk()) { st.innerHTML = '<div class="r-t">إشعارات الموبايل</div><div class="r-s">الجهاز ده مش بيدعمها. على الآيفون ثبّت التطبيق على الشاشة الرئيسية الأول.</div>'; btn.classList.add('hidden'); return; }
      if (Notification.permission === 'denied') { st.innerHTML = '<div class="r-t">إشعارات الموبايل</div><div class="r-s">مقفولة من إعدادات المتصفح للموقع ده</div>'; btn.classList.add('hidden'); return; }
      pushSubGet().then(function (sub) {
        var on = !!sub && Notification.permission === 'granted';
        st.innerHTML = '<div class="r-t">إشعارات الموبايل</div><div class="r-s">' + (on ? 'شغالة على الجهاز ده' : 'واقفة. فعّلها عشان توصلك الرحلات والتنبيهات والتطبيق مقفول') + '</div>';
        btn.textContent = on ? 'إيقاف' : 'تفعيل'; btn.className = 'btn btn-sm ' + (on ? 'btn-ghost' : 'btn-primary');
        btn.onclick = function () { btn.disabled = true; (on ? pushDisableNow() : pushEnableNow()).then(function () { btn.disabled = false; paint(); }); };
      });
    }
    paint();
    var ic = el('div', 'row' + (installEv ? '' : ' hidden')); ic.id = 'inst-card';
    ic.innerHTML = '<div class="r-main"><div class="r-t">ثبّت التطبيق</div><div class="r-s">أيقونة على الشاشة الرئيسية وفتح بملء الشاشة</div></div>';
    var ib = el('button', 'btn btn-sm btn-primary', 'تثبيت'); ib.type = 'button';
    ib.onclick = function () { if (!installEv) return; installEv.prompt(); installEv.userChoice.finally(function () { installEv = null; ic.classList.add('hidden'); }); };
    ic.appendChild(ib); c.appendChild(ic);
    return c;
  }

  function renderAccount() {
    var p = $('#pane-account'); p.innerHTML = '';
    var h = S.home || {}, d = h.driver || {};
    var card = el('div', 'card');
    card.appendChild(el('div', 'card-h', '<div class="card-t">الحساب</div>'));
    var rows = el('div', 'list');
    rows.appendChild(kv('الاسم', d.name || '—'));
    rows.appendChild(kv('الكود', d.code || '—'));
    rows.appendChild(kv('اسم المستخدم', d.username || '—'));
    rows.appendChild(kv('الشركة', h.company || '—'));
    rows.appendChild(kv('إجمالي الرحلات', (h.stats && h.stats.total) || 0));
    rows.appendChild(kv('رحلات الشهر', (h.stats && h.stats.month) || 0));
    card.appendChild(rows); p.appendChild(card);
    if (d.code) p.appendChild(rtSummaryCard(d.code));

    if (h.whatsapp) {
      var wa = el('div', 'card');
      wa.appendChild(el('div', 'card-t', 'طوارئ الشركة'));
      var a = el('a', 'btn btn-ghost btn-block', 'واتساب ' + esc(h.whatsapp));
      a.href = 'https://wa.me/' + String(h.whatsapp).replace(/\D/g, '');
      a.target = '_blank'; a.rel = 'noopener';
      wa.appendChild(a); p.appendChild(wa);
    }

    var pr = el('div', 'card');
    pr.appendChild(el('div', 'card-t', 'إشعارات الصلاة'));
    var body = el('div', 'small muted', 'بيحمّل…');
    pr.appendChild(body); p.appendChild(pr);
    api('/prayer/prefs').then(function (j) {
      body.innerHTML = '';
      var on = !!(j.prefs && j.prefs.enabled);
      var row = el('div', 'row');
      row.innerHTML = '<div class="r-main"><div class="r-t">تنبيه الصلاة</div><div class="r-s">' + (j.saved ? 'محفوظ' : 'مش محفوظ') + '</div></div>';
      var b = el('button', 'btn btn-sm ' + (on ? 'btn-primary' : 'btn-ghost'), on ? 'شغال' : 'واقف');
      b.type = 'button';
      b.onclick = function () {
        api('/prayer/prefs', { method: 'POST', body: { enabled: !on } }).then(function () { toast('تم'); renderAccount(); }).catch(function (e) { toast(e.message, true); });
      };
      row.appendChild(b); body.appendChild(row);
    }).catch(function (e) { body.textContent = e.message; });

    p.appendChild(deviceCard());

    var onb = el('div', 'card');
    onb.appendChild(el('div', 'card-t', 'كروت البداية'));
    var orow = el('div', 'row');
    orow.innerHTML = '<div class="r-main"><div class="r-t">شوف كروت البداية تاني</div><div class="r-s">شرح الشاشة من الأول</div></div>';
    var ob = el('button', 'btn btn-sm btn-ghost', 'افتح'); ob.type = 'button';
    ob.onclick = function () { if (window.DZOnb) window.DZOnb.open(); };
    orow.appendChild(ob); onb.appendChild(orow); p.appendChild(onb);

    var pwc = el('div', 'card');
    pwc.appendChild(el('div', 'card-t', 'كلمة المرور'));
    var pwrow = el('div', 'row');
    pwrow.innerHTML = '<div class="r-main"><div class="r-t">تغيير كلمة المرور</div><div class="r-s">تقدر تغيّرها في أي وقت</div></div>';
    var pwb = el('button', 'btn btn-sm btn-ghost', 'تغيير'); pwb.type = 'button';
    pwb.onclick = function () { sheetChangePw(); };
    pwrow.appendChild(pwb); pwc.appendChild(pwrow); p.appendChild(pwc);

    var out = el('button', 'btn btn-ghost btn-block', 'خروج'); out.type = 'button';
    out.onclick = function () { api('/logout', { method: 'POST', body: {} }).then(function () { location.reload(); }).catch(function () { location.reload(); }); };
    p.appendChild(out);
  }

  /* ---------------- notifications ---------------- */
  function openNotifs() {
    sheetOpen('الإشعارات', function (b) {
      b.appendChild(el('div', 'empty', 'بيحمّل…'));
      api('/notifications').then(function (j) {
        b.innerHTML = '';
        b.appendChild(el('div', 'small muted', (j.unread || 0) + ' غير مقروء'));
        var list = el('div', 'list');
        (j.items || []).forEach(function (n) {
          var r = el('div', 'row');
          r.innerHTML = '<div class="r-main"><div class="r-t">' + esc(n.title) + '</div><div class="r-s">' + esc(n.body || '') + '</div><div class="xs muted">' + tstr(n.at) + (n.read_at ? '' : ' · جديد') + '</div></div>';
          list.appendChild(r);
        });
        if (!(j.items || []).length) list.appendChild(el('div', 'empty', 'مفيش إشعارات'));
        b.appendChild(list);
        if ((j.unread || 0) > 0) {
          var all = el('button', 'btn btn-ghost btn-block', 'علّم الكل مقروء'); all.type = 'button';
          all.onclick = function () { api('/notify/read', { method: 'POST', body: { all: true } }).then(function () { sheetClose(); loadNotifCount(); toast('تم'); }).catch(function (e) { toast(e.message, true); }); };
          b.appendChild(all);
        }
      }).catch(function (e) { b.innerHTML = ''; b.appendChild(el('div', 'note bad', esc(e.message))); });
    });
  }

  /* ---------------- wiring ---------------- */
  $('#login-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var u = $('#lg-user').value.trim(), pw = $('#lg-pass').value;
    var err = $('#lg-err'); err.classList.add('hidden');
    api('/login', { method: 'POST', body: { username: u, password: pw } }).then(function () { boot(); })
      .catch(function (e) { err.textContent = e.message || 'الدخول فشل'; err.classList.remove('hidden'); });
  });
  $('#sheet-close').addEventListener('click', sheetClose);
  $('#sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') sheetClose(); });
  $('#btn-notify').addEventListener('click', openNotifs);
  $('#btn-gps').addEventListener('click', function () { if (S.gps.on) { stopGps(); toast('وقفت مشاركة الموقع'); } else { startGps(); toast('مشاركة الموقع شغالة'); } });
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () { S.tab = b.dataset.tab; try { history.replaceState(null, '', '#' + S.tab); } catch (e) { } renderTab(); });
  });
  gpsChip();
  var fab = document.getElementById('chat-fab');
  var _pt = (/[?&]trip=([A-Za-z0-9_-]+)/.exec(location.search) || [])[1];
  if (_pt) S.previewTrip = _pt;
  function chatTarget() { return (S.home && S.home.current) || (S.previewTrip ? { code: S.previewTrip } : null); }
  if (fab) fab.addEventListener('click', function () { var c = chatTarget(); if (c) sheetChat(c); else toast('مفيش رحلة جارية', true); });
  var origClose = sheetClose;
  sheetClose = function () { origClose(); refreshChatBadge(); };
  var vc = document.getElementById('vw-close'); if (vc) vc.addEventListener('click', closeDoc);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDoc(); });
  boot();
  swInit().then(function () { pushSyncNow(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', function (e) { var m = e.data || {}; if (m.type === 'notify') { try { refreshChatBadge(); } catch (x) { } } else if (m.type === 'open' && m.url) { var h = String(m.url).split('#')[1]; if (h) location.hash = '#' + h; } });
  setTimeout(function () { ensureDocs().then(function () { if (S.tab === 'trip' && S.home) renderTrip(); }); }, 400);
  setTimeout(function () { refreshChatBadge(); }, 700);
  if (/^#chat/.test(location.hash)) setTimeout(function () {
    var c = chatTarget(); if (!c) return; sheetChat(c);
    if (/emo/.test(location.hash)) setTimeout(function () { var m = document.querySelector('.mbtn'); if (m) m.click(); }, 600);
  }, 900);
})();
