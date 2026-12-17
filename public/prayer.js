/* مواقيت الصلاة والقبلة — ديزل (2026-12-07)
   ملف مستقل: بيشتغل جوه أي صفحة من صفحات ديزل (الداشبورد، تطبيق العميل، تطبيق السائق، بوابة الشريك، غرفة التحكم)
   من غير أي اعتماد على app.js. بيحسب المواقيت محليًا (فلكيًا) من غير أي طلب شبكة،
   وبيستخدم موقع المستخدم لو اتاح، والقاهرة افتراضيًا.
   الإعدادات: مفتاح localStorage اسمه dz_prayer_v1 — فيه الإغلاق الكامل والصوت والدقايق قبل الأذان والموقع. */
(function () {
  'use strict';
  if (window.__DZP) return; window.__DZP = 1;

  var LS = 'dz_prayer_v1';
  var CAIRO = { lat: 30.0444, lng: 31.2357, label: 'القاهرة' };
  var CITIES = [
    ['القاهرة', 30.0444, 31.2357], ['الجيزة', 30.0131, 31.2089], ['الإسكندرية', 31.2001, 29.9187],
    ['طنطا', 30.7865, 31.0004], ['المنصورة', 31.0409, 31.3785], ['بورسعيد', 31.2653, 32.3019],
    ['الإسماعيلية', 30.5965, 32.2715], ['أسيوط', 27.1809, 31.1837], ['المنيا', 28.1099, 30.7503],
    ['أسوان', 24.0889, 32.8998], ['الأقصر', 25.6872, 32.6396], ['الغردقة', 27.2579, 33.8116]
  ];
  var NAMES = ['الفجر', 'الشروق', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
  var PRAY = ['الفجر', 'الظهر', 'العصر', 'المغرب', 'العشاء'];
  var KAABA = { lat: 21.4225, lng: 39.8262 };

  // ---------- الإعدادات ----------
  function load() {
    var d = { on: true, snd: true, before: 15, loc: null, locMode: 'auto', fired: [] };
    try { var s = JSON.parse(localStorage.getItem(LS) || '{}'); for (var k in s) if (k in d) d[k] = s[k]; } catch (e) {}
    if (!Array.isArray(d.fired)) d.fired = [];
    return d;
  }
  var cfg = load();
  function save() { try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) {} try { pushSoon(); } catch (e) {} }

  // ---------- مزامنة مع السيرفر: تفضيلات الصلاة + إشعار النظام والتطبيق مقفول ----------
  var srvOk = false, putT = 0;
  function api(path, opt) {
    opt = opt || {};
    var o = { method: opt.method || 'GET', credentials: 'same-origin', headers: { 'x-requested-with': 'app' } };
    if (opt.body !== undefined) { o.headers['content-type'] = 'application/json'; o.body = JSON.stringify(opt.body); }
    return fetch('/api/' + path, o).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function tzMin() { return -new Date().getTimezoneOffset(); }
  // 2026-12-16 (قرار محمد): توقيت الحساب هو المرجع، مش توقيت المتصفح. أي قيمة برّه المدى ترجع للقاهرة.
  function acctTz() { var v = Number(cfg && cfg.tz); if (!isFinite(v) || v < -720 || v > 840) return 120; return v; }
  function pull(tries) {
    api('prayer/prefs').then(function (r) {
      if (!r || !r.prefs) {                       // لسه مش مسجّل دخول (شاشة الدخول) — بنعيد المحاولة بعد الدخول
        if ((tries || 0) < 5) setTimeout(function () { pull((tries || 0) + 1); }, 8000);
        return;
      }
      srvOk = true;
      if (!r.saved) return;                       // مفيش تفضيلات محفوظة على السيرفر — سيب اختيار المستخدم على الجهاز
      var p = r.prefs;
      cfg.on = !!p.on; cfg.snd = !!p.snd; cfg.before = +p.before || 0;
      if (p.lat != null && p.lng != null) cfg.loc = { lat: +p.lat, lng: +p.lng, label: p.city || 'موقعي', src: 'server', ts: Date.now() };
      try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) {}
      if (panel) fillPanel();
    });
  }
  function pushSoon() {
    clearTimeout(putT);
    putT = setTimeout(function () {
      var L = cfg.loc || CAIRO;
      api('prayer/prefs', { method: 'PUT', body: { on: !!cfg.on, snd: !!cfg.snd, before: +cfg.before || 0, lat: L.lat, lng: L.lng, tz: tzMin(), city: L.label || 'القاهرة' } })
        .then(function (r) { if (r && r.ok) srvOk = true; });
    }, 700);
  }
  function pushSupported() { try { return ('Notification' in window) && ('serviceWorker' in navigator) && ('PushManager' in window); } catch (e) { return false; } }
  function urlB64(s) {
    var pad = '='.repeat((4 - s.length % 4) % 4), b = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(b), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function pushSub() { return navigator.serviceWorker.ready.then(function (r) { return r.pushManager.getSubscription(); }).catch(function () { return null; }); }
  function pushSync() {
    if (!pushSupported() || Notification.permission !== 'granted') return Promise.resolve();
    return pushSub().then(function (s) { if (s) return api('notify/subscribe', { method: 'POST', body: s.toJSON() }); });
  }
  function pushEnable() {
    if (!pushSupported()) { toast('المتصفح ده مش بيدعم إشعارات النظام'); return; }
    Notification.requestPermission().then(function (per) {
      if (per !== 'granted') { toast('الإشعارات مرفوضة — اسمح بها من إعدادات المتصفح'); return null; }
      return api('notify').then(function (r) {
        var key = r && r.push_key; if (!key) throw new Error('مفتاح الإشعارات مش متاح');
        return navigator.serviceWorker.ready.then(function (reg) {
          return reg.pushManager.getSubscription().then(function (s) { return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) }); });
        });
      }).then(function (s) {
        return api('notify/subscribe', { method: 'POST', body: s.toJSON() }).then(function () { toast('إشعارات النظام اتفعّلت على الجهاز ده'); fillPanel(); });
      });
    }).catch(function (e) { toast('تعذر تفعيل الإشعارات: ' + ((e && e.message) || e)); });
  }

  // ---------- فلك: مواقيت الشمس ----------
  var dtr = function (d) { return d * Math.PI / 180; }, rtd = function (r) { return r * 180 / Math.PI; };
  var sin = function (d) { return Math.sin(dtr(d)); }, cos = function (d) { return Math.cos(dtr(d)); };
  var tan = function (d) { return Math.tan(dtr(d)); }, acos = function (x) { return rtd(Math.acos(x)); };
  function sunPos(jd) {
    var D = jd - 2451545.0;
    var g = (357.529 + 0.98560028 * D) % 360;
    var q = (280.459 + 0.98564736 * D) % 360;
    var L = (q + 1.915 * sin(g) + 0.020 * sin(2 * g)) % 360;
    var e = 23.439 - 0.00000036 * D;
    var RA = rtd(Math.atan2(cos(e) * sin(L), cos(L))) / 15;
    RA = (RA + 24) % 24;
    var eqt = q / 15 - RA; if (eqt > 12) eqt -= 24; if (eqt < -12) eqt += 24;
    var dec = rtd(Math.asin(sin(e) * sin(L)));
    return { dec: dec, eqt: eqt };
  }
  // زاوية الساعة لارتفاع الشمس المعطى (بالدرجات تحت الأفق أو زاوية الفجر/العشاء)
  function hourAngle(angle, lat, dec) {
    var x = (-sin(angle) - sin(dec) * sin(lat)) / (cos(dec) * cos(lat));
    if (x > 1 || x < -1) return null;      // خطوط العرض العالية: مفيش زاوية
    return acos(x) / 15;
  }
  function asrAngle(factor, lat, dec) {
    var alt = rtd(Math.atan(1 / (factor + tan(Math.abs(lat - dec)))));
    return hourAngle(-alt, lat, dec);
  }
  // بيرجّع مصفوفة {name, date} للنهارده بحسب موقع معيّن
  function dayTimes(baseDate, lat, lng, tz) {
    var tzd = (tz == null ? acctTz() : Number(tz));
    if (!isFinite(tzd)) tzd = acctTz();
    var shifted = new Date(baseDate.getTime() + tzd * 60000);
    var y = shifted.getUTCFullYear(), m = shifted.getUTCMonth(), d = shifted.getUTCDate();
    var utc0 = Date.UTC(y, m, d, 0, 0, 0) - tzd * 60000;
    var jd = utc0 / 86400000 + 2440587.5;
    var sp = sunPos(jd);
    var dhuhrUT = 12 - sp.eqt - lng / 15;      // بالساعات UTC
    var out = [], mk = function (h) { return new Date(Math.ceil((utc0 + (h + tzd / 60) * 3600000) / 60000) * 60000); };   /* إصلاح 2026-12-16: h ساعة UTC مطلقة — لازم تتحول لتوقيت الحساب قبل الإضافة على منتصف الليل المحلي */   // لأعلى دقيقة: الوقت ما يبقاش قبل الأذان أبدًا (مطابق للجداول المنشورة)
    var tFajr = hourAngle(19.5, lat, sp.dec);  // الهيئة المصرية العامة للمساحة
    var tIsha = hourAngle(17.5, lat, sp.dec);
    var tRise = hourAngle(0.833, lat, sp.dec);
    var tAsr = asrAngle(1, lat, sp.dec);       // الجمهور (الشافعي)
    out.push({ name: 'الفجر', date: tFajr == null ? null : mk(dhuhrUT - tFajr) });
    out.push({ name: 'الشروق', date: tRise == null ? null : mk(dhuhrUT - tRise) });
    out.push({ name: 'الظهر', date: mk(dhuhrUT) });
    out.push({ name: 'العصر', date: tAsr == null ? null : mk(dhuhrUT + tAsr) });
    out.push({ name: 'المغرب', date: tRise == null ? null : mk(dhuhrUT + tRise) });
    out.push({ name: 'العشاء', date: tIsha == null ? null : mk(dhuhrUT + tIsha) });
    return out;
  }
  function qibla(lat, lng) {
    var dL = KAABA.lng - lng;
    var b = rtd(Math.atan2(sin(dL), cos(lat) * tan(KAABA.lat) - sin(lat) * cos(dL)));
    return (b + 360) % 360;
  }

  // ---------- الموقع ----------
  function loc() {
    if (cfg.loc && typeof cfg.loc.lat === 'number') return cfg.loc;
    return { lat: CAIRO.lat, lng: CAIRO.lng, label: 'القاهرة', src: 'cairo' };
  }
  var geoBusy = false;
  function askGeo(cb) {
    if (!navigator.geolocation) { if (cb) cb(false); return; }
    if (geoBusy) return; geoBusy = true;
    navigator.geolocation.getCurrentPosition(function (p) {
      geoBusy = false;
      cfg.loc = { lat: p.coords.latitude, lng: p.coords.longitude, label: 'موقعك', src: 'gps', ts: Date.now() };
      save(); render(); if (cb) cb(true);
    }, function () { geoBusy = false; if (cb) cb(false); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 30 * 60000 });
  }

  // ---------- الحساب الحالي ----------
  var cache = { key: '', list: [] };
  function todayList() {
    var L = loc(); var now = new Date();
    var key = L.lat.toFixed(3) + ',' + L.lng.toFixed(3) + ',' + now.toDateString();
    if (cache.key === key) return cache.list;
    var list = dayTimes(now, L.lat, L.lng);
    var tm = dayTimes(new Date(now.getTime() + 86400000), L.lat, L.lng);
    for (var i = 0; i < tm.length; i++) list.push({ name: tm[i].name, date: tm[i].date, tomorrow: true });
    cache = { key: key, list: list };
    return list;
  }
  function nextPrayer() {
    var now = Date.now(), list = todayList();
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (!x.date || PRAY.indexOf(x.name) < 0) continue;
      if (x.date.getTime() > now) return x;
    }
    return null;
  }

  // ---------- الصوت ----------
  var AC = null;
  function ac() { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; } catch (e) { return null; } }
  function chime() {
    var c = ac(); if (!c) return;
    var t0 = c.currentTime, notes = [880, 1174.7, 1568], i;
    for (i = 0; i < notes.length; i++) {
      var o = c.createOscillator(), g = c.createGain(), t = t0 + i * 0.22;
      o.type = 'sine'; o.frequency.value = notes[i];
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 1.2);
    }
  }
  document.addEventListener('pointerdown', function () { ac(); }, { once: true });
  document.addEventListener('keydown', function () { ac(); }, { once: true });

  function fmtTime(d) {
    if (!d) return '—';
    var s0 = new Date(d.getTime() + acctTz() * 60000);
    var h = s0.getUTCHours(), m = s0.getUTCMinutes();
    var ap = h < 12 ? 'ص' : 'م', h12 = h % 12; if (h12 === 0) h12 = 12;
    return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
  }
  function fmtLeft(ms) {
    if (ms < 0) ms = 0;
    var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    if (h > 0) return h + ' س ' + m + ' د';
    if (m > 0) return m + ' د ' + ss + ' ث';
    return ss + ' ث';
  }

  // ---------- الستايل ----------
  function css() {
    if (document.getElementById('dzp-css')) return;
    var st = document.createElement('style'); st.id = 'dzp-css';
    st.textContent = [
      '.dzp-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line,#DDE2EC);background:var(--surf,var(--card,var(--p1,#fff)));color:var(--txt,var(--ink,#1b2333));border-radius:999px;padding:6px 12px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;line-height:1.2;white-space:nowrap;max-width:190px}',
      '.dzp-chip:hover{border-color:var(--accent,var(--brand,#B8892B))}',
      '.dzp-chip .n{overflow:hidden;text-overflow:ellipsis}',
      '.dzp-chip .t{font-variant-numeric:tabular-nums;opacity:.85;font-weight:600}',
      '.dzp-chip.mini{padding:5px 8px;opacity:.62}.dzp-chip.mini:hover{opacity:1}',
      '.dzp-chip.soon{border-color:#B8892B;background:rgba(184,137,43,.12)}',
      '.dzp-chip.ring{animation:dzpPulse 1s ease-in-out 3}',
      '@keyframes dzpPulse{50%{box-shadow:0 0 0 6px rgba(184,137,43,.25)}}',
      '.dzp-fab{position:fixed;top:10px;inset-inline-start:10px;z-index:41}',
      '.dzp-ov{position:fixed;inset:0;background:rgba(8,16,28,.55);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:5vh 12px;overflow:auto}',
      '.dzp-card{background:var(--card,var(--p1,#fff));color:var(--txt,var(--ink,#1b2333));border:1px solid var(--line,#DDE2EC);border-radius:16px;width:min(430px,100%);box-shadow:0 20px 60px rgba(4,12,24,.35);overflow:hidden;font-family:inherit}',
      '.dzp-h{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid var(--line,#DDE2EC)}',
      '.dzp-h b{font-size:16px}.dzp-h .sp{flex:1}',
      '.dzp-x{border:0;background:transparent;color:var(--mut,#667089);font-size:20px;cursor:pointer;padding:2px 6px;border-radius:8px}',
      '.dzp-b{padding:14px 16px}',
      '.dzp-next{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}',
      '.dzp-next .nm{font-size:26px;font-weight:900;letter-spacing:-.5px}',
      '.dzp-next .tm{font-size:16px;font-weight:800;color:var(--accent,var(--brand,#B8892B))}',
      '.dzp-next .lf{font-size:13px;color:var(--mut,#667089);font-weight:700}',
      '.dzp-grid{display:grid;grid-template-columns:1fr;gap:3px;margin:12px 0 4px}',
      '.dzp-row{display:flex;align-items:center;justify-content:space-between;padding:7px 10px;border-radius:9px;border:1px solid transparent;font-size:13px}',
      '.dzp-row.on{background:rgba(184,137,43,.14);border-color:rgba(184,137,43,.5);font-weight:800}',
      '.dzp-row span:last-child{font-variant-numeric:tabular-nums;font-weight:700}',
      '.dzp-row.mut{opacity:.55}',
      '.dzp-sec{margin-top:14px;padding-top:12px;border-top:1px solid var(--line,#DDE2EC)}',
      '.dzp-sec h4{margin:0 0 8px;font-size:13px;color:var(--mut,#667089);font-weight:800}',
      '.dzp-q{display:flex;align-items:center;gap:14px}',
      '.dzp-dial{position:relative;width:96px;height:96px;border-radius:50%;border:2px solid var(--line,#DDE2EC);flex:0 0 auto;background:radial-gradient(circle at 50% 50%,rgba(184,137,43,.10),transparent 70%)}',
      '.dzp-dial .nd{position:absolute;inset:0;display:grid;place-items:center;transition:transform .18s ease}',
      '.dzp-dial .arw{width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:34px solid var(--accent,var(--brand,#B8892B));transform:translateY(-8px)}',
      '.dzp-dial .c{position:absolute;left:50%;top:50%;width:8px;height:8px;border-radius:50%;background:var(--txt,var(--ink,#1b2333));transform:translate(-50%,-50%)}',
      '.dzp-dial .N{position:absolute;top:3px;left:50%;transform:translateX(-50%);font-size:10px;font-weight:900;color:var(--mut,#667089)}',
      '.dzp-q .deg{font-size:22px;font-weight:900}',
      '.dzp-q .hint{font-size:12px;color:var(--mut,#667089);margin-top:4px;line-height:1.6}',
      '.dzp-loc{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12.5px;color:var(--mut,#667089)}',
      '.dzp-loc select,.dzp-sw select{max-width:140px;padding:5px 7px;font-size:12px;background:var(--surf,var(--p2,#F4F6FA));color:inherit;border:1px solid var(--line,#DDE2EC);border-radius:8px}',
      '.dzp-btn{border:1px solid var(--line,#DDE2EC);background:var(--surf,var(--p2,#F4F6FA));color:inherit;border-radius:9px;padding:6px 11px;font:inherit;font-size:12px;font-weight:800;cursor:pointer}',
      '.dzp-btn.on{background:var(--accent,var(--brand,#B8892B));border-color:var(--accent,var(--brand,#B8892B));color:#fff}',
      '.dzp-sw{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;font-size:13px}',
      '.dzp-sw .l{font-weight:700}.dzp-sw .s{font-size:11.5px;color:var(--mut,#667089);font-weight:600;margin-top:2px}',
      '.dzp-foot{font-size:11.5px;color:var(--mut,#667089);margin-top:12px;line-height:1.7}',
      '.dzp-toast{position:fixed;inset-inline:0;bottom:24px;margin:auto;width:max-content;max-width:92vw;background:#0B2240;color:#fff;padding:11px 16px;border-radius:12px;font-size:13.5px;font-weight:700;z-index:9500;box-shadow:0 12px 40px rgba(0,0,0,.35)}',
      '@media(max-width:520px){.dzp-chip{font-size:12px;padding:5px 9px;max-width:150px}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  // ---------- الواجهة ----------
  var chip = null, panel = null, timer = null;
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

  function makeChip() {
    if (chip) return chip;
    chip = el('button', 'dzp-chip'); chip.type = 'button'; chip.id = 'dzp-chip';
    chip.appendChild(el('span', 'ic', '🕌'));
    chip.appendChild(el('span', 'n', 'الصلاة'));
    chip.appendChild(el('span', 't', ''));
    chip.addEventListener('click', open);
    return chip;
  }
  function place() {
    var c = makeChip();
    c.classList.toggle('mini', !cfg.on);
    c.title = cfg.on ? 'مواقيت الصلاة والقبلة' : 'مواقيت الصلاة (مقفولة) — اضغط لفتح الإعدادات';
    var hosts = ['.sys-top', '.dz-top', '.mtop', '.top'];
    var host = null;
    for (var i = 0; i < hosts.length; i++) { var h = document.querySelector(hosts[i]); if (h && h.offsetParent !== null) { host = h; break; } }
    if (host) {
      if (c.parentNode !== host) {
        c.classList.remove('dzp-fab');
        var bell = host.querySelector('.ntf-bell'), anchor = bell || host.querySelector('.sp') || null;
        if (anchor && anchor.parentNode === host) host.insertBefore(c, anchor); else host.appendChild(c);
      }
    } else if (!c.parentNode) { c.classList.add('dzp-fab'); document.body.appendChild(c); }
  }

  function render() {
    place();
    var nx = nextPrayer();
    if (chip) {
      var nm = chip.querySelector('.n'), tm = chip.querySelector('.t');
      if (!cfg.on) {
        if (nm) nm.style.display = 'none';
        if (tm) tm.style.display = 'none';
      } else {
        if (nm) { nm.style.display = ''; nm.textContent = nx ? nx.name : 'مواقيت الصلاة'; }
        if (tm) { tm.style.display = ''; tm.textContent = nx ? 'بعد ' + fmtLeft(nx.date.getTime() - Date.now()) : ''; }   // 2026-12-17: «بعد» عشان الشارة ما تتقراش زي وقت صلاة
        var left = nx ? nx.date.getTime() - Date.now() : 1e9;
        chip.classList.toggle('soon', left < 30 * 60000);
      }
    }
    if (panel && panel.parentNode) fillPanel();
  }

  function rowFor(x, nx) {
    var r = el('div', 'dzp-row' + (nx && x.name === nx.name && x.tomorrow === nx.tomorrow ? ' on' : '') + (x.name === 'الشروق' ? ' mut' : ''));
    r.appendChild(el('span', '', x.name + (x.tomorrow ? ' (بكرة)' : '')));
    r.appendChild(el('span', '', fmtTime(x.date)));
    return r;
  }

  function fillPanel() {
    var b = panel.querySelector('.dzp-b'); b.textContent = '';
    var nx = nextPrayer(), L = loc(), list = todayList();

    var top = el('div', 'dzp-next');
    top.appendChild(el('div', 'nm', nx ? nx.name : '—'));
    top.appendChild(el('div', 'tm', nx ? fmtTime(nx.date) : ''));
    top.appendChild(el('div', 'lf', nx ? 'بعد ' + fmtLeft(nx.date.getTime() - Date.now()) : ''));
    b.appendChild(top);

    var g = el('div', 'dzp-grid');
    for (var i = 0; i < 6; i++) { var x = list[i]; if (x) g.appendChild(rowFor(x, nx)); }
    b.appendChild(g);

    // القبلة
    var sec = el('div', 'dzp-sec'); sec.appendChild(el('h4', '', 'اتجاه القبلة'));
    var q = qibla(L.lat, L.lng), qb = el('div', 'dzp-q');
    var dial = el('div', 'dzp-dial'); dial.id = 'dzp-dial';
    var nd = el('div', 'nd'); nd.appendChild(el('div', 'arw'));
    dial.appendChild(el('div', 'N', 'ش'));
    dial.appendChild(nd); dial.appendChild(el('div', 'c'));
    var info = el('div', '');
    info.appendChild(el('div', 'deg', Math.round(q) + '° من الشمال'));
    info.appendChild(el('div', 'hint', 'خلي أعلى الموبايل ناحية الشمال، وبعدين لف لحد ما السهم يبقى قصادك.'));
    qb.appendChild(dial); qb.appendChild(info); sec.appendChild(qb);
    b.appendChild(sec);
    dial._nd = nd; dial._q = q; orientApply(dial);

    // الموقع
    var sec2 = el('div', 'dzp-sec'); sec2.appendChild(el('h4', '', 'الموقع'));
    var lc = el('div', 'dzp-loc');
    lc.appendChild(el('span', '', 'المواقيت محسوبة على: ' + (L.src === 'gps' ? 'موقعك الحالي' : L.label + (L.src === 'cairo' ? ' (افتراضي)' : ''))));
    var bg = el('button', 'dzp-btn', 'استخدم موقعي'); bg.type = 'button';
    bg.addEventListener('click', function () { bg.textContent = 'بيحدد…'; askGeo(function (ok) { if (!ok) toast('مقدرناش نحدد موقعك — فضلنا على ' + L.label); fillPanel(); }); });
    lc.appendChild(bg);
    var sel = el('select');
    var o0 = el('option', '', 'اختار مدينة'); o0.value = ''; sel.appendChild(o0);
    CITIES.forEach(function (c) { var o = el('option', '', c[0]); o.value = c[0]; sel.appendChild(o); });
    if (L.src !== 'gps') sel.value = L.label;
    sel.addEventListener('change', function () {
      var c = CITIES.filter(function (x) { return x[0] === sel.value; })[0];
      if (!c) return;
      cfg.loc = { lat: c[1], lng: c[2], label: c[0], src: 'manual', ts: Date.now() };
      save(); cache.key = ''; render();
    });
    lc.appendChild(sel);
    sec2.appendChild(lc); b.appendChild(sec2);

    // الإعدادات
    var sec3 = el('div', 'dzp-sec'); sec3.appendChild(el('h4', '', 'الإعدادات'));
    var sw1 = el('div', 'dzp-sw');
    var l1 = el('div', ''); l1.appendChild(el('div', 'l', 'مواقيت الصلاة'));
    l1.appendChild(el('div', 's', 'إظهار المواقيت والتنبيه. لما تقفلها بتختفي من الشاشة كلها.'));
    var b1 = el('button', 'dzp-btn ' + (cfg.on ? 'on' : ''), cfg.on ? 'مفعّلة — اقفلها' : 'مقفولة — فعّلها'); b1.type = 'button';
    b1.addEventListener('click', function () { cfg.on = !cfg.on; save(); close(); render(); toast(cfg.on ? 'اتفعّلت مواقيت الصلاة' : 'اتقفلت مواقيت الصلاة — هتختفي من كل الشاشات'); });
    sw1.appendChild(l1); sw1.appendChild(b1); sec3.appendChild(sw1);

    var sw2 = el('div', 'dzp-sw');
    var l2 = el('div', ''); l2.appendChild(el('div', 'l', 'تنبيه صوتي قبل الأذان'));
    l2.appendChild(el('div', 's', 'نغمة قصيرة قبل الأذان (والتطبيق مفتوح).'));
    var b2 = el('button', 'dzp-btn ' + (cfg.snd ? 'on' : ''), cfg.snd ? 'صوت مفعّل' : 'صامت'); b2.type = 'button';
    b2.addEventListener('click', function () { cfg.snd = !cfg.snd; save(); fillPanel(); if (cfg.snd) chime(); });
    sw2.appendChild(l2); sw2.appendChild(b2); sec3.appendChild(sw2);

    var sw3 = el('div', 'dzp-sw');
    var l3 = el('div', ''); l3.appendChild(el('div', 'l', 'التنبيه قبل الأذان بـ'));
    var bsel = el('select'); bsel.style.maxWidth = '110px';
    [5, 10, 15, 20, 30].forEach(function (n) { var o = el('option', '', n + ' دقيقة'); o.value = String(n); if (cfg.before === n) o.selected = true; bsel.appendChild(o); });
    bsel.addEventListener('change', function () { cfg.before = +bsel.value; save(); });
    sw3.appendChild(l3); sw3.appendChild(bsel); sec3.appendChild(sw3);

    var sw4 = el('div', 'dzp-sw');
    var l4 = el('div', ''); l4.appendChild(el('div', 'l', 'إشعار النظام والتطبيق مقفول'));
    l4.appendChild(el('div', 's', cfg.on ? 'إشعار من النظام يوصل على الجهاز ده قبل الأذان وفي وقته، حتى والصفحة مقفولة.' : 'الخاصية مقفولة — مفيش أي إشعار بيتبعت.'));
    var b4;
    if (!pushSupported()) { b4 = el('span', 'dzp-btn', 'المتصفح مش بيدعم'); b4.style.opacity = '0.55'; }
    else if (Notification.permission === 'granted') { b4 = el('button', 'dzp-btn on', 'مفعّلة'); b4.type = 'button'; b4.addEventListener('click', function () { pushEnable(); }); }
    else if (Notification.permission === 'denied') { b4 = el('span', 'dzp-btn', 'مرفوضة من المتصفح'); b4.style.opacity = '0.55'; }
    else { b4 = el('button', 'dzp-btn', 'فعّلها'); b4.type = 'button'; b4.addEventListener('click', function () { pushEnable(); }); }
    sw4.appendChild(l4); sw4.appendChild(b4); sec3.appendChild(sw4);

    b.appendChild(sec3);

    b.appendChild(el('div', 'dzp-foot', 'المواقيت محسوبة فلكيًا على طريقة الهيئة المصرية العامة للمساحة (الفجر 19.5° · العشاء 17.5° · العصر الجمهور). التنبيه الصوتي بيشتغل والتطبيق أو الصفحة مفتوحة.'));
  }

  function open() {
    if (panel) return;
    css();
    panel = el('div', 'dzp-ov'); panel.addEventListener('click', function (e) { if (e.target === panel) close(); });
    var card = el('div', 'dzp-card');
    var hd = el('div', 'dzp-h'); hd.appendChild(el('b', '', 'مواقيت الصلاة والقبلة')); hd.appendChild(el('span', 'sp'));
    var x = el('button', 'dzp-x', '✕'); x.type = 'button'; x.addEventListener('click', close); hd.appendChild(x);
    card.appendChild(hd);
    card.appendChild(el('div', 'dzp-b'));
    panel.appendChild(card); document.body.appendChild(panel);
    fillPanel();
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') { try { DeviceOrientationEvent.requestPermission().then(function () { startOrient(); }).catch(function () {}); } catch (e) {} }
    else startOrient();
  }
  function close() { if (panel && panel.parentNode) panel.parentNode.removeChild(panel); panel = null; stopOrient(); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel) close(); });

  // ---------- البوصلة (لو الجهاز بيدعم) ----------
  var heading = null;
  function onOrient(e) {
    var h = (typeof e.webkitCompassHeading === 'number') ? e.webkitCompassHeading : (typeof e.alpha === 'number' ? (360 - e.alpha) : null);
    if (h == null) return;
    heading = h;
    var d = document.getElementById('dzp-dial');
    if (d) orientApply(d);
  }
  function startOrient() { if (heading != null) return; window.addEventListener('deviceorientationabsolute', onOrient, true); window.addEventListener('deviceorientation', onOrient, true); }
  function stopOrient() { window.removeEventListener('deviceorientationabsolute', onOrient, true); window.removeEventListener('deviceorientation', onOrient, true); }
  function orientApply(d) { if (!d || !d._nd) return; var rot = d._q - (heading == null ? 0 : heading); d._nd.style.transform = 'rotate(' + rot + 'deg)'; }

  // ---------- التنبيه ----------
  function toast(msg) {
    var t = el('div', 'dzp-toast', msg); document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 7000);
  }
  function dayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function checkAlerts() {
    if (!cfg.on) return;
    var now = Date.now(), list = todayList(), k = dayKey();
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (!x.date || PRAY.indexOf(x.name) < 0) continue;
      var at = x.date.getTime() - cfg.before * 60000;
      if (now >= at && now < x.date.getTime() + 60000) {
        var id = k + '|' + x.name;
        if (cfg.fired.indexOf(id) >= 0) continue;
        cfg.fired.push(id);
        cfg.fired = cfg.fired.slice(-30);
        save();
        fire(x);
      }
    }
    if (cfg.fired.length > 20) { cfg.fired = cfg.fired.slice(-20); save(); }
  }
  function fire(x) {
    var msg = 'بعد ' + cfg.before + ' دقيقة أذان ' + x.name + ' (' + fmtTime(x.date) + ')';
    if (cfg.snd) chime();
    toast('🕌 ' + msg);
    if (chip) { chip.classList.add('ring'); setTimeout(function () { if (chip) chip.classList.remove('ring'); }, 3500); }
    try { if (window.Notification && Notification.permission === 'granted') new Notification('مواقيت الصلاة — ديزل', { body: msg, tag: 'dzp-' + x.name }); } catch (e) {}
  }

  // ---------- التشغيل ----------
  function tick() { render(); checkAlerts(); }
  function boot() {
    css();
    place();
    pull(0);
    setTimeout(function () { try { if (cfg.on) pushSync(); } catch (e) {} }, 1800);
    if (cfg.on && (!cfg.loc || cfg.loc.src !== 'gps')) setTimeout(function () { askGeo(function () {}); }, 2500);
    tick();
    if (timer) clearInterval(timer);
    timer = setInterval(tick, 1000);
    // أي إعادة رسم للصفحة (تنقّل بين الشاشات) بيرجّع الشريحة مكانها
    try {
      var mo = new MutationObserver(function () { place(); });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    // تغيير المظهر (فاتح/غامق)
      }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.DZP = { open: open, cfg: cfg, times: todayList, qibla: qibla };
})();
