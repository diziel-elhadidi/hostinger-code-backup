/* ديزل — محرّك الجولات التفاعلية: يعتم على العنصر الحقيقي في الشاشة ويشرحه بالمصري.
   ملف مستقل، من غير أي مكتبات، وبيشتغل جوه الويب فيو على الموبايل. */
(function () {
  'use strict';
  if (window.DZTOUR) return;

  var Z = 2147483000;
  var S = { tour: null, steps: [], i: 0, ui: null, key: null, busy: false, autoTried: false, styleDone: false };

  function mk(tag, cls, css) { var e = document.createElement(tag); if (cls) e.className = cls; if (css) e.style.cssText = css; return e; }
  // نفس منطقة التطبيق التي يبعثها app.js: السيرفر يفرّق بين جلسة العميل (csid) وجلسة الموظف (sid) بنفس المتصفح
  function whoami() { try { var u = document.querySelector('[data-user]'); return (u && u.getAttribute('data-user')) || ''; } catch (e) { return ''; } }
  function doneKey() { return 'dzt.closed.' + appArea() + '.' + (whoami() || 'anon'); }
  function isDone() { try { return localStorage.getItem(doneKey()) === '1'; } catch (e) { return false; } }
  function markDone() { try { localStorage.setItem(doneKey(), '1'); } catch (e) {} }
  function appArea() { var seg = String(location.pathname || '').split('/')[1] || ''; return ['client', 'supplier', 'driver', 'staff', 'agent'].indexOf(seg) >= 0 ? seg : ''; }
  function api(path, body) {
    var o = { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': appArea() } };
    if (body) { o.method = 'POST'; o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    return fetch(path, o).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function track(ev, stepId) { if (!S.tour || !S.tour.id) return; api('/api/tour/event', { tour: S.tour.id, step: stepId || null, event: ev }); }
  function toastIt(msg) { try { if (typeof window.toast === 'function') window.toast(msg); } catch (e) {} }

  function injectStyle() {
    if (S.styleDone) return; S.styleDone = true;
    var css = [
      '.dzt-ov{position:fixed;background:rgba(11,34,64,.74);z-index:' + Z + ';pointer-events:auto;}',
      '.dzt-ring{position:fixed;z-index:' + (Z + 1) + ';border:3px solid var(--accent,#00C2CB);border-radius:12px;box-shadow:0 0 0 4px color-mix(in srgb, var(--accent,#00C2CB) 30%, transparent),0 8px 30px rgba(0,0,0,.25);pointer-events:none;transition:all .18s ease;}',
      '.dzt-card{position:fixed;z-index:' + (Z + 2) + ';direction:rtl;background:#fff;color:#0B2240;border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.35);padding:14px 14px 10px;font-family:inherit;max-width:360px;}',
      '.dzt-h{display:flex;align-items:flex-start;gap:8px;}',
      '.dzt-h b{font-size:16px;line-height:1.45;flex:1;}',
      '.dzt-x{border:0;background:transparent;font-size:22px;line-height:1;color:#6b7c93;cursor:pointer;padding:0 4px;margin-top:-2px;}',
      '.dzt-b{font-size:14px;line-height:1.75;margin:8px 0 10px;color:#26364d;}',
      '.dzt-bar{height:6px;border-radius:99px;background:#E6ECF3;overflow:hidden;}',
      '.dzt-bar i{display:block;height:100%;background:var(--accent,#00C2CB);border-radius:99px;transition:width .25s ease;}',
      '.dzt-f{display:flex;align-items:center;gap:8px;margin-top:10px;}',
      '.dzt-f span{font-size:12px;color:#6b7c93;}',
      '.dzt-sp{flex:1;}',
      '.dzt-btn{border:0;border-radius:10px;padding:9px 14px;font-size:14px;font-family:inherit;cursor:pointer;}',
      '.dzt-next{background:var(--accent,#00C2CB);color:var(--on-accent,#0B2240);font-weight:700;}',
      '.dzt-back{background:#EDF2F7;color:#0B2240;}',
      '.dzt-skip{background:transparent;color:#6b7c93;font-size:12px;padding:9px 6px;}'
    ].join('');
    var st = mk('style'); st.textContent = css; document.head.appendChild(st);
  }

  function visible(n) {
    if (!n || !n.getBoundingClientRect) return false;
    var r = n.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) return false;
    if (n.offsetParent) return true;
    var st = getComputedStyle(n);
    return st.position === 'fixed' || st.display !== 'none';
  }

  function find(step) {
    var t = (step && step.target) || {}, i, n;
    if (t.sel) {
      var sels = Array.isArray(t.sel) ? t.sel : [t.sel];
      for (var k = 0; k < sels.length; k++) {
        try { n = document.querySelector(sels[k]); } catch (e) { n = null; }
        if (n && visible(n)) return n;
      }
    }
    if (t.label) {
      var fs = document.querySelectorAll('.field, label');
      for (i = 0; i < fs.length; i++) {
        var lab = fs[i].tagName === 'LABEL' ? fs[i] : fs[i].querySelector('label');
        var txt = ((lab ? lab.textContent : fs[i].textContent) || '').replace(/\s+/g, ' ').trim();
        if (txt.indexOf(t.label) === 0) {
          var box = fs[i].closest ? fs[i].closest('.field') : null;
          var hit = box || (lab ? lab.parentNode : fs[i]);
          if (visible(hit)) return hit;
        }
      }
    }
    if (t.text) {
      var cs = document.querySelectorAll('button, a, [role=button]');
      for (i = 0; i < cs.length; i++) if ((cs[i].textContent || '').replace(/\s+/g, ' ').trim() === t.text && visible(cs[i])) return cs[i];
    }
    return null;
  }

  function waitFor(sel, ms, cb) {
    var t0 = Date.now();
    (function poll() {
      if (sel) { var n = document.querySelector(sel); if (n) return cb(); }
      if (Date.now() - t0 > ms) return cb();
      setTimeout(poll, 120);
    })();
  }

  function paintCenter() {
    if (!S.ui || !S.ui.card) return;
    var vw = window.innerWidth, vh = window.innerHeight, bars = S.ui.bars;
    bars[0].style.cssText = 'position:fixed;left:0;top:0;width:' + vw + 'px;height:' + vh + 'px;z-index:' + Z + ';background:rgba(11,34,64,.74);';
    bars[1].style.cssText = 'display:none;'; bars[2].style.cssText = 'display:none;'; bars[3].style.cssText = 'display:none;';
    S.ui.ring.style.cssText = 'display:none;';
    var card = S.ui.card, cw = Math.min(360, vw - 24), ch = card.offsetHeight || 190;
    var cx = Math.max(12, (vw - cw) / 2), cy = Math.max(12, (vh - ch) / 2);
    card.style.cssText = 'position:fixed;left:' + cx + 'px;top:' + cy + 'px;width:' + cw + 'px;z-index:' + (Z + 2) + ';direction:rtl;background:#fff;color:#0B2240;border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.35);padding:14px 14px 10px;font-family:inherit;';
  }

  function paint(target) {
    if (!S.ui || !S.ui.card) return;
    var r = target.getBoundingClientRect(), pad = 6;
    var x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad);
    var w = Math.min(window.innerWidth, r.width + pad * 2), h = Math.min(window.innerHeight, r.height + pad * 2);
    var vw = window.innerWidth, vh = window.innerHeight;
    var bars = S.ui.bars;
    bars[0].style.cssText = 'position:fixed;left:0;top:0;width:' + vw + 'px;height:' + y + 'px;z-index:' + Z + ';background:rgba(11,34,64,.74);';
    bars[1].style.cssText = 'position:fixed;left:0;top:' + (y + h) + 'px;width:' + vw + 'px;height:' + Math.max(0, vh - y - h) + 'px;z-index:' + Z + ';background:rgba(11,34,64,.74);';
    bars[2].style.cssText = 'position:fixed;left:0;top:' + y + 'px;width:' + x + 'px;height:' + h + 'px;z-index:' + Z + ';background:rgba(11,34,64,.74);';
    bars[3].style.cssText = 'position:fixed;left:' + (x + w) + 'px;top:' + y + 'px;width:' + Math.max(0, vw - x - w) + 'px;height:' + h + 'px;z-index:' + Z + ';background:rgba(11,34,64,.74);';
    S.ui.ring.style.cssText = 'position:fixed;left:' + x + 'px;top:' + y + 'px;width:' + w + 'px;height:' + h + 'px;z-index:' + (Z + 1) + ';border:3px solid var(--accent,#00C2CB);border-radius:12px;box-shadow:0 0 0 4px color-mix(in srgb, var(--accent,#00C2CB) 30%, transparent);pointer-events:none;';
    var card = S.ui.card, cw = Math.min(360, vw - 24), ch = card.offsetHeight || 190;
    var cx = Math.min(Math.max(12, x + w / 2 - cw / 2), vw - cw - 12);
    var below = y + h + 14, above = y - ch - 14;
    var cy = (below + ch <= vh - 12) ? below : (above >= 12 ? above : Math.max(12, vh - ch - 12));
    card.style.cssText = 'position:fixed;left:' + cx + 'px;top:' + cy + 'px;width:' + cw + 'px;z-index:' + (Z + 2) + ';direction:rtl;background:#fff;color:#0B2240;border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.35);padding:14px 14px 10px;font-family:inherit;';
  }

  // GUIDE-VIDEO (بند 14): فيديو الشرح جوه كارت الجولة، لو الخطوة ليها فيديو محدد في الإعدادات.
  function vidBox(step) {
    var v = step && step.video; if (!v || !v.url) return null;
    var box = mk('div', 'dzt-vid'); box.style.cssText = 'margin:0 0 10px';
    if (v.kind === 'embed') {
      var ifr = mk('iframe'); ifr.src = v.url; ifr.setAttribute('allowfullscreen', 'true'); ifr.setAttribute('referrerpolicy', 'no-referrer');
      ifr.style.cssText = 'width:100%;aspect-ratio:16/9;border:0;border-radius:10px;background:#000'; box.appendChild(ifr);
    } else {
      var vid = mk('video'); vid.src = v.url; vid.controls = true; vid.preload = 'none'; vid.setAttribute('playsinline', 'playsinline');
      if (v.poster) vid.poster = v.poster;
      vid.style.cssText = 'width:100%;border-radius:10px;background:#000';
      vid.addEventListener('play', function () { track('video_played', step.id); });
      box.appendChild(vid);
    }
    return box;
  }

  function card() {
    var step = S.steps[S.i] || {}, n = S.steps.length, pct = Math.round(((S.i) / n) * 100);
    var c = mk('div', 'dzt-card');
    var hd = mk('div', 'dzt-h');
    var b = mk('b'); b.textContent = step.title || '';
    var x = mk('button', 'dzt-x'); x.type = 'button'; x.setAttribute('aria-label', 'قفل الجولة'); x.textContent = '×';
    x.onclick = function () { close(true); };
    hd.appendChild(b); hd.appendChild(x);
    var p = mk('p', 'dzt-b'); p.textContent = step.body || '';
    var bar = mk('div', 'dzt-bar'); var fill = mk('i'); fill.style.width = pct + '%'; bar.appendChild(fill);
    var ft = mk('div', 'dzt-f');
    var cnt = mk('span'); cnt.textContent = 'خطوة ' + (S.i + 1) + ' من ' + n;
    var sp = mk('span', 'dzt-sp');
    ft.appendChild(cnt); ft.appendChild(sp);
    if (S.i > 0) { var bk = mk('button', 'dzt-btn dzt-back'); bk.type = 'button'; bk.textContent = 'رجوع'; bk.onclick = function () { back(); }; ft.appendChild(bk); }
    var nx = mk('button', 'dzt-btn dzt-next'); nx.type = 'button'; nx.textContent = (S.i + 1 >= n) ? 'خلصت' : 'التالي';
    nx.onclick = function () { next(); }; ft.appendChild(nx);
    var sk = mk('button', 'dzt-btn dzt-skip'); sk.type = 'button'; sk.textContent = 'تخطي';
    sk.onclick = function () { track('tour_skipped', step.id); close(false); toastIt('تقدر تفتح الجولة تاني من «دليل الخطوات».'); };
    ft.appendChild(sk);
    var vb = vidBox(step);
    c.appendChild(hd); c.appendChild(p); if (vb) c.appendChild(vb); c.appendChild(bar); c.appendChild(ft);
    return c;
  }

  function renderCard() {
    if (!S.ui) return;
    var nc = card();
    if (S.ui.card && S.ui.card.parentNode) S.ui.card.parentNode.replaceChild(nc, S.ui.card);
    else document.body.appendChild(nc);
    S.ui.card = nc;
  }

  function show() {
    var step = S.steps[S.i];
    if (!step) return finish();
    // 2026-12-05: route first, every time. Some steps' targets exist on more than
    // one screen (e.g. #pmain .cards is on #/home and #/account), so "navigate only
    // when the target is missing" highlighted the wrong screen.
    if (step.route && location.hash !== step.route) {
      try { location.hash = step.route; } catch (e) {}
      try { if (typeof window.route === 'function') window.route(); } catch (e) {}
    }
    var tries = 0;
    (function attempt() {
      var n = find(step);
      if (!n) {
        if (++tries > 8) {
          if (S.i === 0) { close(false); toastIt('هذه الشاشة غير جاهزة للجولة الآن.'); return; }
          // العنصر ليس على الشاشة (مثل الخريطة لما الشاحنة لا تبعت موقع): نعرض الكارت في النص بدل أن نتخطى الخطوة ونسكت
          renderCard(); paintCenter(); track('tour_step_viewed', step.id); return;
        }
        return setTimeout(attempt, 250);
      }
      try { n.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); } catch (e) { try { n.scrollIntoView(); } catch (e2) {} }
      setTimeout(function () { var m = find(step) || n; renderCard(); paint(m); track('tour_step_viewed', step.id); }, 320);
      //       التمرير الناعم يأخذ وقتًا أطول من الرسم، فيُحسب الإطار ثانية بعد أن تستقر الصفحة
      [80, 200, 420, 760].forEach(function (ms) { setTimeout(repaint, ms); });
    })();
  }

  function next() {
    if (S.busy) return;
    var step = S.steps[S.i] || {}, a = step.advance || {};
    S.busy = true;
    track('tour_step_done', step.id);
    var go = function () {
      S.busy = false;
      if (S.i + 1 >= S.steps.length) return finish();
      S.i++; show();
    };
    if (a.closeModal) {
      try { if (typeof window.closeModal === 'function') window.closeModal(); } catch (e) {}
      if (a.wait) return waitFor(a.wait, 3000, go);
      return setTimeout(go, 600);
    }
    if (a.click) {
      var n = find({ target: a.click });
      if (n) { try { n.click(); } catch (e) {} if (a.wait) return waitFor(a.wait, 3500, go); return setTimeout(go, 700); }
    }
    if (a.route) { try { location.hash = a.route; } catch (e) {} if (a.wait) return waitFor(a.wait, 3000, go); return setTimeout(go, 700); }
    go();
  }

  function back() { if (S.i === 0) return; S.i--; show(); }

  function finish() {
    track('tour_completed');
    close(false);
    toastIt('خلصت الجولة. تقدر تعيدها أي وقت من «دليل الخطوات».');
  }

  // 2026-12-05: repaint/onMove لازم يكونوا في سكوب الـIIFE — show() بتنادي repaint
  //   في مؤقتات التمرير الناعم، وقبل ذلك كانوا معرَّفين داخل buildUi فيرمي ReferenceError.
  var _rp = 0;
  function repaint() {
    if (!S.ui) return;
    var s = S.steps[S.i];
    if (!s) return;
    var t = find(s);
    if (t) paint(t);
  }
  function onMove() {
    if (_rp) return;
    _rp = requestAnimationFrame(function () { _rp = 0; repaint(); });
  }

  function buildUi() {
    injectStyle();
    if (S.ui) return;
    var bars = [0, 1, 2, 3].map(function () { var d = mk('div', 'dzt-ov'); document.body.appendChild(d); return d; });
    var ring = mk('div', 'dzt-ring'); document.body.appendChild(ring);
    S.ui = { bars: bars, ring: ring, card: null };
    S.key = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); back(); }
    };
    document.addEventListener('keydown', S.key, true);
  window.addEventListener('resize', onMove);
  window.addEventListener('scroll', onMove, true);
  }

  function close(tracked) {
    if (tracked) { track('tour_closed', (S.steps[S.i] || {}).id); S.closed = true; markDone(); }   //     if (tracked) { track('tour_closed', (S.steps[S.i] || {}).id); S.closed = true; markDone(); }   // 2026-12-08: قفل الجولة يبقى مقفولًا لنفس المستخدم، لا رجوع مع كل تغيير مسار
    if (S.key) { document.removeEventListener('keydown', S.key, true); S.key = null; }
    if (S.ui) {
      S.ui.bars.forEach(function (b) { if (b.parentNode) b.parentNode.removeChild(b); });
      if (S.ui.ring.parentNode) S.ui.ring.parentNode.removeChild(S.ui.ring);
      if (S.ui.card && S.ui.card.parentNode) S.ui.card.parentNode.removeChild(S.ui.card);
    }
    S.ui = null; S.busy = false;
  }

  function start(arg) {
    if (S.ui) close(false);
    if (arg && arg.steps) {
      S.tour = { id: arg.id || 'inline', title: arg.title || '' };
      S.steps = arg.steps.slice(); S.i = arg.start || 0;
      buildUi(); show(); return;
    }
    var id = typeof arg === 'string' ? arg : (arg && arg.id);
    if (!id) return;
    api('/api/tour?tour=' + encodeURIComponent(id)).then(function (r) {
      if (!r || !r.steps || !r.steps.length) { toastIt('هذه الجولة غير جاهزة بعد.'); return; }
      S.tour = { id: r.id, title: r.title || '' };
      S.steps = r.steps; S.i = r.resume || 0;
      track('tour_started');
      buildUi(); show();
    });
  }

  function maybeAuto() {
    if (S.closed || isDone()) return;
    // TOUR-CLIENT-FIX (٢٩ ديسمبر ٢٠٢٦، أمر main): الشرط القديم كان بيوقف التشغيل التلقائي على /client كمان،
    //   وده مسار تطبيق العميل الحقيقي — فالجولة ما كانتش بتفتح لوحدها هناك. الاستثناء بقى للصفحات التسويقية بس.
    if (location.pathname.indexOf("/client") !== 0 && document.querySelector(".dz-top, .dz-ham")) return;   //     if (location.pathname.indexOf("/client") === 0 || document.querySelector(".dz-top, .dz-ham")) return;   // 2026-12-07 (قرار محمد): لا جولة تعريفية تفتح وحدها في تطبيق العميل
    if (S.ui || S.busy || S.autoTried) return;
    S.autoTried = true;
    api('/api/tour/next').then(function (r) {
      // لو النداء فشل (جلسة لم تجهز بعد) نرجّع العلم ونجرّب ثانيًا بدل أن نقفل التشغيل التلقائي تمامًا
      if (!r) { if (S.closed || isDone()) return; S.autoTried = false; setTimeout(maybeAuto, 1500); return; }
      if (!r.tour || !r.auto_start) return;
      // نستنى لحد ما عنصر الخطوة الأولى يبقى موجود فعلاً في الشاشة قبل ما نفتح الجولة
      api('/api/tour?tour=' + encodeURIComponent(r.tour.id)).then(function (p) {
        var first = p && p.steps && p.steps[0]; if (!first) return;
        var t0 = Date.now();
        (function poll() {
          if (S.ui) return;
          if (find(first)) { start(r.tour.id); return; }
          if (Date.now() - t0 > 15000) { start(r.tour.id); return; }
          setTimeout(poll, 250);
        })();
      });
    });
  }

  window.DZTOUR = { start: start, maybeAuto: maybeAuto, close: function () { close(true); }, isOpen: function () { return !!S.ui; } };

  // تشغيل تلقائي مستقل عن ترتيب السكربتات: بنجرّب بعد ما الصفحة تجهز ومع كل تغيير مسار.
  function autoKick() { setTimeout(maybeAuto, 900); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoKick);
  else autoKick();
  window.addEventListener('hashchange', autoKick);
  window.addEventListener('load', autoKick);
})();
