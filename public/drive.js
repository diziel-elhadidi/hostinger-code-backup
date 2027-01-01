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

/* trf (١ يناير ٢٠٢٧): الصفحة دي مستقلة (track.html) ومفيهاش قاموس ترجمة — الدالة بتجمّع الجملة كقالب واحد
   بمتغيّراتها بدل لزق نص + قيمة، وبنفس توقيع trf اللي في app.js. */
if (typeof window !== 'undefined' && !window.trf) window.trf = function (tpl, vars) {
  return String(tpl).replace(/\{(\w+)\}/g, function (m, k) { return (vars && vars[k] != null) ? String(vars[k]) : m; });
};
// صفحة السائق: يشارك موقعه أثناء الرحلة. تعمل والصفحة مفتوحة على الموبايل (المتصفح يوقف الموقع لو الصفحة اتقفلت).
(function () {
  const $ = (id) => document.getElementById(id);
  const token = location.pathname.split('/')[2] || '';
  const API = '/api/track/' + encodeURIComponent(token);
  const KEY = 'trk-on-' + token.slice(0, 12);
  let every = 20, watchId = null, timer = null, wake = null, latest = null, queue = [], lastSent = 0, sharing = false, ended = false;

  const show = (id, on) => { $(id).hidden = !on; };
  const mem = { get: () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } }, set: (v) => { try { v ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch {} } };
  function waNum(v) { let d = String(v || '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^\d]/g, ''); if (d.startsWith('00')) d = d.slice(2); if (/^01\d{9}$/.test(d)) d = '2' + d; return /^\d{10,15}$/.test(d) ? d : ''; }
  function setState(cls, txt) { $('state').className = 'state ' + cls; $('stxt').textContent = txt; }
  function dead(msg) { show('loading', false); show('app', false); $('dead').textContent = msg; show('dead', true); }
  function finish() { ended = true; stop(true); show('app', false); show('ended', true); }


  // DRIVE-ERROR-TEXT (١ يناير ٢٠٢٧): كل خطأ برسالته — كان أي خطأ غير ٤٠٤/٤٢٩ بيتقال عليه «لا اتصال بالإنترنت»
  function dzErrText(e) {
    const st = e && e.status;
    if (st === 404 || st === 429) return e.message;
    if (st === 401 || st === 403) return 'الصفحة محمية — سجّل الدخول الأول وارجع للرابط.';
    if (st) return window.trf('حصل خطأ، جرب تاني. ({st})', { st: st });
    return 'لا اتصال بالإنترنت. افتح النت وحدّث الصفحة.';
  }
  async function call(method, body) {
    const r = await fetch(API, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', credentials: 'omit' });
    let j = null; try { j = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(dzErrOf(j) || 'تعذر الاتصال'); e.status = r.status; throw e; }
    return j;
  }

  async function init() {
    let info;
    try { info = await call('GET'); } catch (e) { return dead(dzErrText(e)); }
    show('loading', false);
    $('co').textContent = info.company || 'تتبع الرحلة'; every = info.every || 20;
    const t = info.trip; $('who').textContent = t.driver_name ? 'أهلاً ' + t.driver_name : ''; $('route').textContent = (t.from_place || '') + ' ← ' + (t.to_place || ''); $('plate').textContent = (t.plate ? 'الشاحنة ' + t.plate : '');
    // 2026-12-18 (قرار محمد): السواق يشوف الاتنين — رقم التتبع بخط كبير، والكود الداخلي صغير تحته
    let tnEl = document.getElementById('tno'), icEl = document.getElementById('icode');
    if (!tnEl) {
      icEl = document.createElement('div'); icEl.id = 'icode';
      icEl.style.cssText = 'font-size:12px;color:#667;direction:ltr;text-align:center;margin:0 0 8px';
      tnEl = document.createElement('div'); tnEl.id = 'tno';
      tnEl.style.cssText = 'font-size:26px;font-weight:800;letter-spacing:1px;direction:ltr;text-align:center;margin:8px 0 2px;color:#0b3d2e';
      $('plate').after(icEl); $('plate').after(tnEl);
    }
    tnEl.textContent = t.track_no || '';
    icEl.textContent = t.track_no ? ('كود داخلي: ' + t.code) : ('رحلة ' + t.code);
    if (info.ended) { show('ended', true); mem.set(false); return; }
    if (t.to_place) { $('navi').href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(t.to_place); show('navi', true); }
    const w = waNum(info.whatsapp); if (w) { $('wa').href = 'https://wa.me/' + w + '?text=' + encodeURIComponent('طوارئ - رحلة ' + t.code + ' (' + (t.plate || '') + '): '); show('wa', true); }
    show('app', true);
    if (!('geolocation' in navigator)) { perr('هذا الموبايل لا يدعم تحديد الموقع من المتصفح. جرّب فتح الرابط من جوجل كروم.'); $('start').disabled = true; return; }
    // إن كان السائق قد بدأ المشاركة قبل ذلك وسمح بالموقع، نكمل دون أن يضغط مرة أخرى
    if (mem.get() && navigator.permissions && navigator.permissions.query) { try { const p = await navigator.permissions.query({ name: 'geolocation' }); if (p.state === 'granted') start(); } catch {} }
  }
  function perr(msg) { $('perr').textContent = msg || ''; show('perr', !!msg); }

  function start() {
    if (sharing || ended) return; sharing = true; mem.set(true); perr(''); show('ready', false); show('live', true); setState('warn', 'جاري تحديد موقعك…');
    watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 10000, timeout: 60000 });
    timer = setInterval(flush, 5000); lock();
  }
  function stop(silent) {
    sharing = false; if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; } if (timer) { clearInterval(timer); timer = null; }
    if (wake) { try { wake.release(); } catch {} wake = null; }
    if (!silent) { mem.set(false); show('live', false); show('ready', true); $('start').textContent = 'كمّل مشاركة الموقع'; }
  }
  async function lock() { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch {} }   // إبقاء الشاشة شغالة

  function onPos(p) {
    const c = p.coords; latest = { lat: c.latitude, lng: c.longitude, acc: c.accuracy, speed: c.speed, t: Date.now() };
    perr(''); if (Date.now() - lastSent > every * 1000 * 3) setState('warn', 'تم تحديد الموقع، جاري الإرسال…');
    flush();
  }
  function onErr(e) {
    if (e.code === 1) { stop(true); show('live', false); show('ready', true); mem.set(false); perr('الموقع غير مسموح للصفحة. اضغط على علامة القفل بجوار عنوان الصفحة ← الأذونات ← الموقع ← سماح، ثم اضغط الزر مرة أخرى.'); }
    else if (e.code === 2) { setState('bad', 'الموقع (GPS) مقفول'); perr('شغّل الموقع (GPS) من إعدادات الموبايل، والمشاركة هتكمل لوحدها.'); }
    else setState('warn', 'جاري البحث عن إشارة الموقع…');
  }
  let busy = false;
  async function flush() {
    if (!sharing || busy) return; const now = Date.now();
    if (latest && now - (queue.length ? queue[queue.length - 1].t : lastSent) >= every * 1000 - 500) { queue.push(latest); latest = null; if (queue.length > 40) queue = queue.slice(-40); }
    if (!queue.length) { if (lastSent && now - lastSent > every * 1000 * 4) setState('warn', 'لا إشارة موقع جديدة'); return; }
    busy = true; const batch = queue.slice();
    try {
      const r = await call('POST', { points: batch }); queue = queue.slice(batch.length);
      if (r.ended) return finish();
      lastSent = Date.now(); every = r.every || every; setState('on', 'جاري مشاركة موقعك');
      $('last').textContent = 'آخر إرسال: ' + new Date().toLocaleTimeString(dzLoc(), { hour: '2-digit', minute: '2-digit' }) + (batch[batch.length - 1].acc ? ' • الدقة ' + Math.round(batch[batch.length - 1].acc) + ' متر' : '');
    } catch (e) {
      if (e.status === 404) { stop(true); mem.set(false); return dead(e.message); }
      setState('warn', 'الإنترنت ضعيف، سنرسل بمجرد عودته');      // النقاط محفوظة وتتبعت مع أول اتصال
    } finally { busy = false; }
  }

  $('start').addEventListener('click', start);
  $('pause').addEventListener('click', () => stop(false));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && sharing) { lock(); flush(); } });
  window.addEventListener('online', flush);
  init();
})();
