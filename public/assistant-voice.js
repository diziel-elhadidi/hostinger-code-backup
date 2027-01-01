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

/* dz-assistant-voice v1 — المساعد بصوت وكتابة (طبقة فوق المساعد الحالي، من غير تغيير أي وظيفة موجودة)
   - تسجيل من الميكروفون أو رفع ملف صوتي → /api/assist/voice (تحويل الكلام لنص + رد)
   - الرد يظهر مكتوب + يتقري بصوت الوكيل من /api/assist/speak
   - زر «🔊» في هيدر المساعد بيخلّي أي رد (مكتوب أو صوتي) يتقري لوحده
   - لو السيرفر لسه مش مفعّل، بيقول كده بوضوح ومش بيكسر المساعد القديم */
(function () {
  'use strict';
  if (window.__dzv) return; window.__dzv = 1;
  var MAX_SEC = 60, SPEAK_MAX = 700;
  var V = { rec: null, stream: null, chunks: [], t0: 0, timer: null, busy: false, auto: false, audio: null, url: null, obs: null, lastSpoken: '', device: false };

  function mk(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) { if (k === 'class') e.className = attrs[k]; else if (k === 'text') e.textContent = attrs[k]; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
    var list; if (kids == null) list = []; else if (typeof kids === 'string' || typeof kids === 'number') list = [kids]; else if (typeof kids.forEach === 'function') list = kids; else list = Array.prototype.slice.call(kids);
    list.forEach(function (c) { if (c == null || c === false) return; e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return e;
  }
  var MIC = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V22h2v-3.08A7 7 0 0 0 19 12h-2Z"/></svg>';
  var STOP = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>';
  var CLIP = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M16.5 6.5v9a4.5 4.5 0 0 1-9 0V7a3 3 0 0 1 6 0v8a1.5 1.5 0 0 1-3 0V7H9v8a3 3 0 0 0 6 0V6.5a4.5 4.5 0 0 0-9 0V15.5a6 6 0 0 0 12 0v-9h-1.5Z"/></svg>';
  var SPK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M4 10v4h3l4 4V6L7 10H4Zm11.5 2a4.5 4.5 0 0 0-2-3.74v7.48A4.5 4.5 0 0 0 15.5 12Zm-2-8.3v2.06a7 7 0 0 1 0 12.48v2.06A9 9 0 0 0 13.5 3.7Z"/></svg>';

  function css() {
    if (document.getElementById('dzv-css')) return;
    var s = document.createElement('style'); s.id = 'dzv-css';
    s.textContent = [
      '.dzv-bar{display:flex;align-items:center;gap:8px;margin-bottom:8px}',
      '.dzv-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--line);background:var(--surf);color:var(--ink);border-radius:22px;min-width:44px;height:44px;padding:0 12px;cursor:pointer;font:inherit;font-weight:700}',
      '.dzv-btn:hover{border-color:var(--accent)}',
      '.dzv-btn[disabled]{opacity:.55;cursor:not-allowed}',
      '.dzv-mic{background:var(--accent);color:var(--on-accent,#fff);border-color:transparent;flex:0 0 auto}',
      '.dzv-mic.rec{background:#E5484D;color:#fff;animation:dzvp 1.1s infinite}',
      '@keyframes dzvp{0%,100%{box-shadow:0 0 0 0 rgba(229,72,77,.55)}50%{box-shadow:0 0 0 9px rgba(229,72,77,0)}}',
      '.dzv-state{flex:1;min-width:0;font-size:13px;color:var(--mut);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.dzv-state.err{color:#C4322B;white-space:normal}',
      '.dzv-turn{border:1px solid var(--line);border-radius:10px;padding:9px 11px;background:var(--tint,#F6F9FA)}',
      '.dzv-q{font-size:13px;color:var(--mut);margin-bottom:4px}',
      '.dzv-a{line-height:1.85;white-space:pre-wrap}',
      '.dzv-row{display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap}',
      '.dzv-play{border:1px solid var(--line);background:var(--surf);border-radius:20px;height:34px;padding:0 12px;display:inline-flex;align-items:center;gap:6px;cursor:pointer;font:inherit;font-size:13px;font-weight:700;color:var(--ink)}',
      '.dzv-play:hover{border-color:var(--accent)}',
      '.dzv-say{border:0;background:transparent;color:var(--mut);cursor:pointer;font:inherit;font-size:12px;padding:4px 6px;border-radius:8px}',
      '.dzv-say.on{color:var(--accent);font-weight:700}',
      '.dzv-tag{font-size:11px;color:var(--mut)}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function state(msg, isErr) { var s = document.getElementById('dzv-state'); if (!s) return; s.textContent = msg || ''; s.className = 'dzv-state' + (isErr ? ' err' : ''); }
  function panelBody() { return document.getElementById('asst-b'); }
  function panelOpen() { var p = document.getElementById('asst'); return !!p && !p.hidden; }
  function openPanel() { if (!panelOpen() && typeof window.assistToggle === 'function') window.assistToggle(true); }

  function ensureSay() {
    var head = document.querySelector('#asst .asst-h'); if (!head) return;
    if (document.getElementById('dzv-say')) return;
    var say = mk('button', { class: 'dzv-say', id: 'dzv-say', type: 'button', title: 'اقرأ الرد بصوت' }, '🔊 صوت');
    say.addEventListener('click', function () { V.auto = !V.auto; say.className = 'dzv-say' + (V.auto ? ' on' : ''); say.textContent = V.auto ? '🔊 الصوت شغال' : '🔊 صوت'; if (V.auto) speakVisible(); else stopAudio(); });
    var sp = head.querySelector('.sp');
    if (sp) head.insertBefore(say, sp); else head.appendChild(say);
  }

  function build() {
    var host = document.querySelector('#asst .asst-s'); if (!host) return false;
    css();
    if (!document.getElementById('dzv-bar')) {
      var file = mk('input', { type: 'file', accept: 'audio/*', id: 'dzv-file', style: 'display:none' });
      var mic = mk('button', { class: 'dzv-btn dzv-mic', id: 'dzv-mic', type: 'button', title: 'اسأل بصوتك', 'aria-label': 'اسأل بصوتك' });
      mic.innerHTML = MIC;
      var up = mk('button', { class: 'dzv-btn', type: 'button', title: 'ارفع ملف صوتي', 'aria-label': 'ارفع ملف صوتي' });
      up.innerHTML = CLIP;
      var st = mk('div', { class: 'dzv-state', id: 'dzv-state' });
      var bar = mk('div', { class: 'dzv-bar', id: 'dzv-bar' }, [mic, up, st, file]);
      host.insertBefore(bar, host.firstChild);
      mic.addEventListener('click', function () { V.rec ? stopRec() : startRec(); });
      up.addEventListener('click', function () { file.click(); });
      file.addEventListener('change', function () { var f = file.files && file.files[0]; file.value = ''; if (f) sendAudio(f); });
    }
    ensureSay();
    return true;
  }

  function pickMime() {
    var c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return '';
    for (var i = 0; i < c.length; i++) if (MediaRecorder.isTypeSupported(c[i])) return c[i];
    return '';
  }

  async function startRec() {
    if (V.busy) return;
    openPanel();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { state('هذا المتصفح لا يسجّل صوتًا. ارفع ملفًا صوتيًا بدل التسجيل.', true); return; }
    try { V.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { state('تعذّر الوصول إلى الميكروفون. يجب أن تسمح للموقع بالميكروفون، أو ارفع ملفًا صوتيًا.', true); return; }
    var mime = pickMime(); V.chunks = [];
    try { V.rec = new MediaRecorder(V.stream, mime ? { mimeType: mime } : undefined); }
    catch (e) { V.rec = new MediaRecorder(V.stream); }
    V.rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) V.chunks.push(ev.data); };
    V.rec.onstop = function () {
      var blob = new Blob(V.chunks, { type: V.rec.mimeType || 'audio/webm' });
      V.rec = null; V.chunks = []; if (V.stream) { V.stream.getTracks().forEach(function (t) { t.stop(); }); V.stream = null; }
      clearInterval(V.timer); setMic(false);
      if (blob.size < 1200) { state('التسجيل قصير جداً. اضغط وتحدّث مرة أخرى.', true); return; }
      sendAudio(blob);
    };
    V.rec.start(); V.t0 = Date.now(); setMic(true);
    V.timer = setInterval(function () {
      var s = Math.floor((Date.now() - V.t0) / 1000); state('بسجّل… ' + s + ' ثانية — دوس ■ لما تخلص');
      if (s >= MAX_SEC) stopRec();
    }, 250);
    state('بسجّل… دوس ■ لما تخلص');
  }

  function stopRec() { try { if (V.rec && V.rec.state !== 'inactive') V.rec.stop(); } catch (e) {} }
  function setMic(rec) {
    var b = document.getElementById('dzv-mic'); if (!b) return;
    b.className = 'dzv-btn dzv-mic' + (rec ? ' rec' : ''); b.innerHTML = rec ? STOP : MIC;
    b.title = rec ? 'وقّف التسجيل' : 'اسأل بصوتك';
  }

  async function toWav(blob) {
    // بعض المتصفحات بتسجل webm/mp4، وخدمة التحويل بتفضل WAV. بنفك الصوت ونعيد ترميزه 16kHz مونو WAV.
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return blob;
      const buf = await blob.arrayBuffer();
      const ac = new AC();
      const audio = await new Promise((ok, no) => { const p = ac.decodeAudioData(buf.slice(0), ok, no); if (p && p.then) p.then(ok, no); });
      try { ac.close(); } catch (e) {}
      const ch0 = audio.getChannelData(0);
      const ch1 = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null;
      const srcRate = audio.sampleRate, dstRate = 16000;
      const n = Math.max(1, Math.round(ch0.length * dstRate / srcRate));
      const out = new DataView(new ArrayBuffer(44 + n * 2));
      const ws = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
      ws(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
      out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, dstRate, true);
      out.setUint32(28, dstRate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); ws(36, 'data'); out.setUint32(40, n * 2, true);
      for (let i = 0; i < n; i++) {
        const pos = i * srcRate / dstRate, i0 = Math.floor(pos), i1 = Math.min(i0 + 1, ch0.length - 1), f = pos - i0;
        let v = ch0[i0] * (1 - f) + ch0[i1] * f;
        if (ch1) v = (v + (ch1[i0] * (1 - f) + ch1[i1] * f)) / 2;
        v = Math.max(-1, Math.min(1, v));
        out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      }
      return new Blob([out.buffer], { type: 'audio/wav' });
    } catch (e) { return blob; }
  }

  async function sendAudio(blob) {
    if (V.busy) return;
    V.busy = true; openPanel(); clearTurn();
    state('بسمعك… بحوّل الكلام لنص');
    var wav = await toWav(blob);
    var body = panelBody();
    var wait = mk('div', { class: 'dzv-turn' }, [mk('div', { class: 'dzv-q', text: 'سؤالك بالصوت' }), mk('div', { class: 'dzv-a', text: '…' })]);
    if (body) { body.replaceChildren(wait); }
    try {
      var r = await fetch('/api/assist/voice', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': wav.type || 'audio/wav', 'X-Requested-With': 'app', 'X-App-Area': (window.APP || '') },
        body: wav
      });
      var j = null; try { j = await r.json(); } catch (e) {}
      if (!r.ok) {
        var m = dzErrOf(j) || (r.status === 404 ? 'خدمة الصوت لسه مش متفعّلة على السيرفر.' : r.status === 429 ? 'محاولات كتير في وقت قصير. استنى دقيقة وجرب تاني.' : r.status === 413 ? 'التسجيل أطول من المسموح.' : 'مش قادر أكمّل دلوقتي. حاول تاني.');
        state(m, true); if (body) body.replaceChildren(mk('div', { class: 'dzv-turn' }, [mk('div', { class: 'dzv-a', text: m })]));
        return;
      }
      state('');
      renderTurn(j);
    } catch (e) {
      state('انقطع الاتصال. حاول مرة أخرى.', true);
      if (body) body.replaceChildren(mk('div', { class: 'dzv-turn' }, [mk('div', { class: 'dzv-a', text: 'انقطع الاتصال. حاول مرة أخرى.' })]));
    } finally { V.busy = false; }
  }

  function renderTurn(j) {
    var body = panelBody(); if (!body) return;
    var wrap = mk('div', {});
    var q = mk('div', { class: 'dzv-turn' }, [
      mk('div', { class: 'dzv-q' }, ['إنت قلت: ', mk('b', { text: j.text || '—' })]),
      mk('div', { class: 'dzv-a', text: j.answer || '' })
    ]);
    var row = mk('div', { class: 'dzv-row' });
    var play = mk('button', { class: 'dzv-play', type: 'button' }, ['🔈 اسمع الرد']);
    play.addEventListener('click', function () { speak(j.answer || '', play); });
    row.appendChild(play);
    if (j.link) { var go = mk('button', { class: 'dzv-play', type: 'button' }, ['افتح ' + (j.linkLabel || 'الشاشة')]); go.addEventListener('click', function () { if (typeof window.assistGo === 'function') window.assistGo(j.link); }); row.appendChild(go); }
    if (j.search) { var se = mk('button', { class: 'dzv-play', type: 'button' }, ['دوّر في المساعد']); se.addEventListener('click', function () { var i = document.getElementById('asst-q'); if (i) { i.value = j.text || ''; if (typeof window.assistAsk === 'function') window.assistAsk(); } }); row.appendChild(se); }
    q.appendChild(row);
    wrap.appendChild(q);
    body.replaceChildren(wrap);
    V.lastSpoken = '';
    if (V.auto) speak(j.answer || '', play);
  }

  function clearTurn() { V.lastSpoken = ''; }

  //   صوت الجهاز كخطة بديلة إن لم يكن صوت الوكيل متاحًا (السيرفر يرجع 503/429 أو الشبكة انقطعت).
  //   الأولوية لجسر التطبيق (TTS الأندرويد) إن وُجد، وبعده speechSynthesis الخاص بالمتصفح.
  function deviceStop() {
    try { if (window.DizielNativeTTS && typeof window.DizielNativeTTS.stop === 'function') window.DizielNativeTTS.stop(); } catch (e) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    V.device = false;
  }
  function deviceSpeak(text, btn) {
    var t = String(text || '').replace(/\s+/g, ' ').trim(); if (!t) return false;
    try {
      if (window.DizielNativeTTS && typeof window.DizielNativeTTS.speak === 'function') {
        window.DizielNativeTTS.speak(t, dzLoc()); V.device = true;
        if (btn) btn.textContent = '⏸ وقّف الصوت';
        return true;
      }
    } catch (e) {}
    try {
      var ss = window.speechSynthesis, U = window.SpeechSynthesisUtterance;
      if (!ss || typeof U !== 'function') return false;
      var u = new U(t); u.lang = dzLoc(); u.rate = 1; u.pitch = 1;
      var vs = [];
      try { vs = ss.getVoices() || []; } catch (e) {}
      for (var i = 0; i < vs.length; i++) { if (String(vs[i].lang || '').toLowerCase().indexOf('ar') === 0) { u.voice = vs[i]; break; } }
      u.onend = function () { V.device = false; if (btn) btn.textContent = '🔈 اسمع الرد'; };
      u.onerror = function (ev) { V.device = false; if (btn) btn.textContent = '🔈 اسمع الرد'; state('لا صوت متاح على هذا الجهاز. الرد مكتوب أمامك.', true); };
      ss.cancel(); ss.speak(u); V.device = true;
      if (btn) btn.textContent = '⏸ وقّف الصوت';
      return true;
    } catch (e) { return false; }
  }

  async function speak(text, btn) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, SPEAK_MAX);
    if (!text) return;
    if (V.playing === text && V.audio && !V.audio.paused) { V.audio.pause(); if (btn) btn.textContent = '🔈 اسمع الرد'; V.playing = ''; return; }
    if (V.playing === text && V.device) { deviceStop(); if (btn) btn.textContent = '🔈 اسمع الرد'; V.playing = ''; return; }
    stopAudio(); V.lastSpoken = text; V.playing = text; V.until = Date.now() + 2500;   //     stopAudio(); V.lastSpoken = text; V.playing = text; V.until = Date.now() + 2500;   // نقفل مراقب الـDOM قليلًا حتى لا يقرأ نفس الرد مرتين
    if (btn) btn.textContent = '⏳ بجهّز الصوت…';
    // صوت الجهاز هو المسار الأساسي الآن: لو السيرفر معروف أنه غير مفعّل، لا نذهب إليه أصلًا
    if (Date.now() < (V.srvOffUntil || 0) && deviceSpeak(text, btn)) { V.lastSpoken = text; V.until = Date.now() + 8000; state('الرد بيتقري بصوت الجهاز.'); return; }
    try {
      var r = await fetch('/api/assist/speak', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': (window.APP || '') }, body: JSON.stringify({ text: text }) });
      if (!r.ok) {
        V.playing = '';
        if (r.status === 503 || r.status === 404) V.srvOffUntil = Date.now() + 600000;   // بنجرّب السيرفر تاني بعد ١٠ دقايق
        if (deviceSpeak(text, btn)) { V.lastSpoken = text; V.until = Date.now() + 8000; state('الرد بيتقري بصوت الجهاز.'); return; }
        if (btn) btn.textContent = '🔈 اسمع الرد';
        state(r.status === 429 ? 'الصوت مشغول الآن (حد الاستخدام). الرد مكتوب أمامك.' : 'الصوت غير متاح الآن. الرد مكتوب أمامك.', true); return;
      }
      var b = await r.blob(); if (V.url) URL.revokeObjectURL(V.url);
      V.srvOffUntil = 0;
      V.url = URL.createObjectURL(b); V.audio = new Audio(V.url); V.lastSpoken = text;
      V.audio.addEventListener('ended', function () { if (btn) btn.textContent = '🔈 اسمع الرد'; });
      await V.audio.play().catch(function () {});
      if (btn) btn.textContent = '⏸ وقّف الصوت';
    } catch (e) {
      V.playing = '';
      if (deviceSpeak(text, btn)) { V.lastSpoken = text; V.until = Date.now() + 8000; state('الرد بيتقري بصوت الجهاز.'); return; }
      if (btn) btn.textContent = '🔈 اسمع الرد';
      state('الصوت غير متاح الآن. الرد مكتوب أمامك.', true);
    }
  }
  function stopAudio() { deviceStop(); try { if (V.audio) { V.audio.pause(); V.audio.currentTime = 0; } } catch (e) {} }

  function visibleText() { var b = panelBody(); return b ? b.innerText.replace(/\s+/g, ' ').trim() : ''; }
  function speakVisible() { var t = visibleText(); if (t) speak(t, null); }

  function watch() {
    var b = panelBody(); if (!b || V.obs) return;
    V.obs = new MutationObserver(function () {
      if (!V.auto) return;
      clearTimeout(V.obsT);
      V.obsT = setTimeout(function () { if (Date.now() < (V.until || 0)) return; var t = visibleText(); if (t && t !== V.lastSpoken && t.length > 12) speak(t, null); }, 700);
    });
    V.obs.observe(b, { childList: true, subtree: true, characterData: true });
  }

  function tick() {
    if (!build()) return;
    watch();
  }
  var iv = setInterval(tick, 1200); tick();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  window.addEventListener('hashchange', function () { setTimeout(tick, 400); });
})();
