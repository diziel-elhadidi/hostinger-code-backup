/* المساعد المستقل — صفحة تفتح في WebView جوه تطبيقات الموبايل (عميل/شريك/ستاف)
   بتستخدم نفس جلسة الدخول ونفس مسارات السيرفر: /api/assist/{menu,ask,answer,guide,voice,speak}
   مفيش أي مفتاح ولا إعداد محلي: كل حاجة من السيرفر وصلاحيات المستخدم. */
(function () {
  'use strict';
/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

  var $ = function (id) { return document.getElementById(id); };
  var S = { app: 'staff', user: null, menu: null, seq: 0, rec: null, stream: null, chunks: [], busy: false, audio: null, url: null, device: false, lastSpoken: '', auto: (function () { try { return sessionStorage.getItem('dzvAuto') !== '0'; } catch (e) { return true; } })() };
  var SRV_OFF_MS = 10 * 60 * 1000;   //   var SRV_OFF_MS = 10 * 60 * 1000;   // لو السيرفر قال غير مفعّل، نجرّب ثانيًا بعد ١٠ دقائق (حتى يعمل وحده لما يوضع المفتاح)
  function srvOff() { try { return Date.now() < (+sessionStorage.getItem('dzvSrvOff') || 0); } catch (e) { return false; } }
  function markSrvOff() { try { sessionStorage.setItem('dzvSrvOff', String(Date.now() + SRV_OFF_MS)); } catch (e) {} }
  function clearSrvOff() { try { sessionStorage.removeItem('dzvSrvOff'); } catch (e) {} }
  var MAX_SEC = 60, SPEAK_MAX = 700;
  var lastAnswer = '';

  function state(msg, isErr) { var s = $('dzv-state'); if (!s) return; s.textContent = msg || ''; s.className = 'dzv-state' + (isErr ? ' err' : ''); }
  function main() { return $('dzv-main'); }
  function el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function clear() { var m = main(); if (m) m.replaceChildren(); }
  function push(node) { var m = main(); if (m) m.appendChild(node); m.scrollTop = m.scrollHeight; }

  // ---------- نداءات السيرفر ----------
  function headers(extra) { return Object.assign({ 'X-Requested-With': 'app', 'X-App-Area': S.app || '' }, extra || {}); }
  async function jget(path) {
    var r = await fetch('/api/' + path, { credentials: 'same-origin', headers: headers() });
    var d = null; try { d = await r.json(); } catch (e) {}
    if (!r.ok) { var err = new Error((d && d.error) || ('فشل الطلب (' + r.status + ')')); err.status = r.status; err.data = d; throw err; }
    return d;
  }
  async function jpost(path, body, ct) {
    var h = headers(ct ? { 'Content-Type': ct } : { 'Content-Type': 'application/json' });
    var r = await fetch('/api/' + path, { method: 'POST', credentials: 'same-origin', headers: h, body: ct ? body : JSON.stringify(body || {}) });
    return r;
  }

  // ---------- الصوت: تحويل لأي تسجيل لـWAV 16kHz مونو ----------
  async function toWav(blob) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return blob;
      var buf = await blob.arrayBuffer(), ac = new AC();
      var audio = await new Promise(function (ok, no) { var p = ac.decodeAudioData(buf.slice(0), ok, no); if (p && p.then) p.then(ok, no); });
      try { ac.close(); } catch (e) {}
      var ch0 = audio.getChannelData(0), ch1 = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null;
      var srcRate = audio.sampleRate, dstRate = 16000, n = Math.max(1, Math.round(ch0.length * dstRate / srcRate));
      var out = new DataView(new ArrayBuffer(44 + n * 2));
      var ws = function (o, s) { for (var i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
      ws(0, 'RIFF'); out.setUint32(4, 36 + n * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
      out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, dstRate, true);
      out.setUint32(28, dstRate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); ws(36, 'data'); out.setUint32(40, n * 2, true);
      for (var i = 0; i < n; i++) {
        var pos = i * srcRate / dstRate, i0 = Math.floor(pos), i1 = Math.min(i0 + 1, ch0.length - 1), f = pos - i0;
        var v = ch0[i0] * (1 - f) + ch0[i1] * f;
        if (ch1) v = (v + (ch1[i0] * (1 - f) + ch1[i1] * f)) / 2;
        v = Math.max(-1, Math.min(1, v));
        out.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      }
      return new Blob([out.buffer], { type: 'audio/wav' });
    } catch (e) { return blob; }
  }

  async function startRec() {
    if (S.busy) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { state('الجهاز لا يسمح بالتسجيل من هنا. استخدم زر الرفع.', true); return; }
    try {
      S.stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      var mime = window.MediaRecorder && MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
      S.rec = mime ? new MediaRecorder(S.stream, { mimeType: mime }) : new MediaRecorder(S.stream);
      S.chunks = [];
      S.rec.ondataavailable = function (e) { if (e.data && e.data.size) S.chunks.push(e.data); };
      S.rec.onstop = function () {
        var b = new Blob(S.chunks, { type: 'audio/webm' });
        try { S.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
        S.stream = null; S.rec = null; setMic(false);
        if (b.size > 800) sendAudio(b); else state('التسجيل قصير جداً. جرّب تاني.');
      };
      S.rec.start(); setMic(true); state('جارٍ التسجيل… اضغط مرة أخرى للتوقف.');
      S.timer = setTimeout(function () { stopRec(); }, MAX_SEC * 1000);
    } catch (e) { state('تعذّر فتح المايك. تأكد من إذن الميكروفون.', true); }
  }
  function stopRec() { clearTimeout(S.timer); try { if (S.rec && S.rec.state !== 'inactive') S.rec.stop(); } catch (e) {} }
  function setMic(on) { var b = $('dzv-mic'); if (!b) return; b.classList.toggle('rec', !!on); b.textContent = on ? '⏹' : '🎙'; }

  async function sendAudio(blob) {
    if (S.busy) return; S.busy = true;
    clear(); var wait = el('div', 'dzv-turn'); wait.append(el('div', 'dzv-q', 'سؤالك بالصوت'), el('div', 'dzv-a', '…')); push(wait);
    state('أفهم ما قلته…');
    try {
      var wav = await toWav(blob);
      var r = await jpost('assist/voice', wav, 'audio/wav');
      var d = null; try { d = await r.json(); } catch (e) {}
      if (!r.ok) {
        var msg = (d && d.error) || 'تعذّر سماع التسجيل الآن.';
        clear(); push(el('div', 'dzv-turn', msg)); state('', true); return;
      }
      renderTurn(d);
      state('الرد مكتوب قدامك.');
    } catch (e) { clear(); push(el('div', 'dzv-turn', 'الشبكة قطعت. جرّب تاني.')); state('', true); }
    finally { S.busy = false; }
  }

  // ---------- صوت الجهاز كخطة بديلة ----------
  function deviceStop() {
    try { if (window.DizielNativeTTS && typeof window.DizielNativeTTS.stop === 'function') window.DizielNativeTTS.stop(); } catch (e) {}
    try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch (e) {}
    S.device = false;
  }
  function deviceSpeak(text, btn) {
    var t = String(text || '').replace(/\s+/g, ' ').trim(); if (!t) return false;
    try {
      if (window.DizielNativeTTS && typeof window.DizielNativeTTS.speak === 'function') {
        window.DizielNativeTTS.speak(t, dzLoc()); S.device = true; if (btn) btn.textContent = '⏸ وقّف الصوت'; return true;
      }
    } catch (e) {}
    try {
      var ss = window.speechSynthesis, U = window.SpeechSynthesisUtterance;
      if (!ss || typeof U !== 'function') return false;
      var u = new U(t); u.lang = dzLoc(); u.rate = 1; u.pitch = 1;
      var vs = []; try { vs = ss.getVoices() || []; } catch (e) {}
      for (var i = 0; i < vs.length; i++) { if (String(vs[i].lang || '').toLowerCase().indexOf('ar') === 0) { u.voice = vs[i]; break; } }
      u.onend = function () { S.device = false; if (btn) btn.textContent = '🔈 اسمع الرد'; };
      u.onerror = function () { S.device = false; if (btn) btn.textContent = '🔈 اسمع الرد'; state('لا صوت متاح على هذا الجهاز. والرد مكتوب أمامك.', true); };
      ss.cancel(); ss.speak(u); S.device = true;
      if (btn) btn.textContent = '⏸ وقّف الصوت';
      return true;
    } catch (e) { return false; }
  }

  async function speak(text, btn) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, SPEAK_MAX);
    if (!text) return;
    lastAnswer = text;
    if (S.audio && !S.audio.paused && S.lastSpoken === text) { S.audio.pause(); if (btn) btn.textContent = '🔈 اسمع الرد'; return; }
    if (S.device) { deviceStop(); if (btn) btn.textContent = '🔈 اسمع الرد'; return; }
    stopAudio(); S.lastSpoken = text;
    if (btn) btn.textContent = '⏳ بجهّز الصوت…';
    //     صوت الجهاز هو المسار الأساسي الآن: إن كان السيرفر معروفًا أنه غير مفعّل، لا نذهب إليه أصلًا
    if (srvOff() && deviceSpeak(text, btn)) { state('الرد بيتقري بصوت الجهاز.'); return; }
    try {
      var r = await jpost('assist/speak', { text: text });
      if (!r.ok) {
        if (r.status === 503 || r.status === 404) markSrvOff();
        if (deviceSpeak(text, btn)) { state(r.status === 429 ? 'صوت الوكيل مشغول الآن — والرد يُقرأ بصوت الجهاز.' : 'الرد بيتقري بصوت الجهاز.'); return; }
        if (btn) btn.textContent = '🔈 اسمع الرد';
        state(r.status === 429 ? 'الصوت مشغول الآن (حد الاستخدام). والرد مكتوب أمامك.' : 'الصوت غير متاح الآن. والرد مكتوب أمامك.', true);
        return;
      }
      clearSrvOff();
      var b = await r.blob(); if (S.url) URL.revokeObjectURL(S.url);
      S.url = URL.createObjectURL(b); S.audio = new Audio(S.url);
      S.audio.addEventListener('ended', function () { if (btn) btn.textContent = '🔈 اسمع الرد'; });
      await S.audio.play().catch(function () {});
      if (btn) btn.textContent = '⏸ وقّف الصوت';
    } catch (e) {
      if (deviceSpeak(text, btn)) { state('الرد بيتقري بصوت الجهاز.'); return; }
      if (btn) btn.textContent = '🔈 اسمع الرد';
      state('الصوت غير متاح الآن. والرد مكتوب أمامك.', true);
    }
  }
  function stopAudio() { deviceStop(); try { if (S.audio) { S.audio.pause(); S.audio.currentTime = 0; } } catch (e) {} }

  // ---------- فتح الشاشة ----------
  function openRoute(link) {
    if (!link) return;
    var path = String(link).replace(/^#\//, '');
    try {
      if (window.DizielNative && typeof window.DizielNative.openRoute === 'function') { window.DizielNative.openRoute(path); return; }
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'openRoute', path: path })); return; }
    } catch (e) {}
    location.href = '/' + (S.app || 'staff') + '/' + link;
  }

  // ---------- الرسم ----------
  function renderTurn(j) {
    clear();
    var w = el('div', 'dzv-turn');
    w.append(el('div', 'dzv-q', 'إنت قلت: ' + (j.text || '—')));
    var a = el('div', 'dzv-a', j.answer || ''); w.append(a);
    var row = el('div', 'dzv-row');
    if (j.answer) {
      var play = el('button', 'dzv-chip', '🔈 اسمع الرد'); play.type = 'button';
      play.addEventListener('click', function () { speak(j.answer, play); });
      row.append(play);
    }
    if (j.link) {
      var go = el('button', 'dzv-chip', 'افتح ' + (j.linkLabel || 'الشاشة')); go.type = 'button';
      go.addEventListener('click', function () { openRoute(j.link); });
      row.append(go);
    }
    if (row.children.length) w.append(row);
    push(w);
    if (S.auto && j.answer) speak(j.answer, null);
  }

  // ---------- UJ-AI-8: مصدر الإجابة ----------
  function sourcesBlock(a) {
    if (!a || !a.sources || !a.sources.length) return null;
    var box = el('div', 'dzv-src');
    box.append(el('div', 'dzv-h', 'مصدر الإجابة'));
    a.sources.forEach(function (s) {
      var line = el('div', 'dzv-muted', (s.ar || '') + (s.value != null ? ': ' : '') + (s.ref && !s.link && s.kind !== 'table' && String(s.ar || '').indexOf(String(s.ref)) < 0 ? ' — ' + s.ref : ''));
      if (s.value != null) { var vv = el('span', null, String(s.value)); vv.dir = 'ltr'; line.append(vv); }
      if (s.link) {
        var b = el('button', 'dzv-chip', 'افتح ' + (s.ar || 'الشاشة')); b.type = 'button';
        b.addEventListener('click', function () { openRoute(s.link); });
        box.append(line); box.append(b);
      } else box.append(line);
    });
    return box;
  }

  // ---------- UJ-AI-4: الإجراءات (معاينة ثم تأكيد) ----------
  async function doAction(a, body, w) {
    try {
      var r = await jpost('assist/action/' + encodeURIComponent(a.id), body || {});
      var box = el('div', 'dzv-turn');
      box.append(el('div', 'dzv-q', a.ar || a.id));
      if (r.need_confirm) {
        (r.preview && r.preview.lines || []).forEach(function (l) { box.append(el('div', 'dzv-a', l)); });
        box.append(el('div', 'dzv-muted', 'راجع قبل التنفيذ — مفيش حاجة اتعملت لسه.'));
        var ok = el('button', 'dzv-chip', '✅ نفّذ'); ok.type = 'button';
        ok.addEventListener('click', function () { doAction(a, Object.assign({}, body, { confirm: true })); });
        var no = el('button', 'dzv-chip', 'إلغاء'); no.type = 'button';
        no.addEventListener('click', function () { home(); });
        box.append(ok); box.append(no);
      } else {
        box.append(el('div', 'dzv-a', r.summary || 'تم'));
        if (r.link) { var go = el('button', 'dzv-chip', 'افتح'); go.type = 'button'; go.addEventListener('click', function () { openRoute(r.link); }); box.append(go); }
      }
      if (w) clear();
      push(box);
    } catch (e) { push(el('div', 'dzv-turn', e.message || 'الإجراء ما اتنفذش')); }
  }
  function actionItem(a) {
    var b = el('button', 'dzv-item'); b.type = 'button';
    b.append(el('b', null, a.ar || a.id));
    b.addEventListener('click', function () {
      var body = {}; var need = (a.params || []).filter(function (p) { return p.req; });
      for (var i = 0; i < need.length; i++) {
        var v = prompt(need[i].ar + (need[i].en ? ' (' + need[i].en + ')' : ''));
        if (v == null || !String(v).trim()) return;
        body[need[i].k] = String(v).trim();
      }
      doAction(a, body, true);
    });
    return b;
  }

  // ---------- UJ-AI-5: تقرير لكل دور ----------
  async function doReport() {
    clear(); push(el('div', 'dzv-muted', 'بجهّز التقرير…'));
    try {
      var r = await jget('assist/report');
      clear();
      var box = el('div', 'dzv-turn');
      box.append(el('div', 'dzv-q', 'تقرير دورك — ' + (r.role_ar || r.role || '')));
      (r.sections || []).forEach(function (sec) {
        box.append(el('div', 'dzv-h', sec.title));
        var t = el('table', 'dzv-tbl');
        (sec.lines || []).forEach(function (l) {
          var tr = el('tr'); tr.append(el('td', null, l.ar || '')); tr.append(el('td', null, String(l.value == null ? '' : l.value))); t.append(tr);
        });
        box.append(t);
        if (sec.link) { var b = el('button', 'dzv-chip', 'افتح'); b.type = 'button'; b.addEventListener('click', function () { openRoute(sec.link); }); box.append(b); }
      });
      if (!(r.sections || []).length) box.append(el('div', 'dzv-muted', 'مفيش أرقام متاحة لدورك دلوقتي.'));
      push(box);
    } catch (e) { clear(); push(el('div', 'dzv-turn', e.message || 'التقرير مش متاح')); }
  }

  function listBlock(title, items, render) {
    if (!items || !items.length) return null;
    var box = el('div');
    box.append(el('div', 'dzv-h', title));
    var list = el('div', 'dzv-list');
    items.forEach(function (it) { list.append(render(it)); });
    box.append(list);
    return box;
  }

  function askItem(x) {
    var b = el('button', 'dzv-item'); b.type = 'button';
    if (x.kind) b.append(el('span', 'b', x.kind));
    b.append(el('b', null, x.label || ''));
    if (x.code || x.sub) b.append(el('small', 'dzv-muted', ' ' + (x.code || '') + (x.sub ? ' • ' + x.sub : '')));
    b.addEventListener('click', function () { openRoute(x.link); });
    return b;
  }
  function qChip(q) {
    var b = el('button', 'dzv-chip', q.q); b.type = 'button';
    b.addEventListener('click', function () { doAnswer(q.id); });
    return b;
  }
  function gItem(g) {
    var b = el('button', 'dzv-item', g.title); b.type = 'button';
    b.addEventListener('click', function () { doGuide(g.id); });
    return b;
  }

  async function home() {
    clear(); push(el('div', 'dzv-muted', 'بجهّز الأسئلة…'));
    try {
      if (!S.menu) S.menu = await jget('assist/menu');
      clear();
      var q = listBlock('اسأل عن…', S.menu.questions, qChip);
      var g = listBlock('ماذا تريد أن تفعل؟', S.menu.guides, gItem);
      if (q) push(q); if (g) push(g);
      if (!q && !g) push(el('div', 'dzv-muted', 'لا أسئلة جاهزة لدورك — اكتب سؤالك أعلى الشاشة أو اسأل بصوتك.'));
      push(el('div', 'dzv-muted', 'المساعد يعمل من بيانات النظام مباشرة، وكل مستخدم يرى ما تسمح به صلاحياته.'));
      var rep = el('button', 'dzv-chip', '📋 تقرير دوري'); rep.type = 'button';
      rep.addEventListener('click', doReport); push(rep);
      try {
        if (!S.actions) S.actions = (await jget('assist/actions')).actions || [];
        var acts = listBlock('إجراءات المساعد', S.actions, actionItem);
        if (acts) push(acts);
      } catch (e) {}
      var _a = new URLSearchParams(location.search).get('a');   // رابط مباشر لسؤال: /assistant.html?a=trucks_free
      if (_a) doAnswer(_a);
    } catch (e) { clear(); push(el('div', 'dzv-turn', e.message || 'تعذر تحميل الأسئلة.')); }
  }

  async function doAsk(q) {
    q = String(q || '').trim(); if (!q) return home();
    var my = ++S.seq; clear(); push(el('div', 'dzv-muted', 'بدوّر…'));
    var r;
    try { r = await jget('assist/ask?q=' + encodeURIComponent(q)); } catch (e) { clear(); push(el('div', 'dzv-turn', e.message || 'فشل البحث.')); return; }
    if (my !== S.seq) return;
    clear();
    var res = listBlock('نتائج البحث (' + (r.results || []).length + ')', r.results, askItem);
    var gs = listBlock('خطوات', r.guides, gItem);
    var qs = listBlock('أسئلة قريبة', r.questions, qChip);
    var parts = r.how ? [gs, qs, res] : [qs, res, gs];
    parts.forEach(function (p) { if (p) push(p); });
    if (!res && !gs && !qs) {
      push(el('div', 'dzv-turn', 'لم أجد شيئًا بهذه الكلمات. جرّب اسمًا أو كودًا أو رقم لوحة، أو اسأل بصوتك.'));
    }
  }

  async function doAnswer(id) {
    clear(); push(el('div', 'dzv-muted', 'بجيب الرد…'));
    try {
      var a = await jget('assist/answer/' + encodeURIComponent(id));
      clear();
      var w = el('div', 'dzv-turn');
      w.append(el('div', 'dzv-q', a.title || ''));
      var txt = (a.title || '') + ': ' + (a.total != null ? a.total : '');
      if (a.rows && a.rows.length) {
        var tbl = el('table', 'dzv-tbl');
        if (a.columns && a.columns.length) {
          var hr = el('tr');
          a.columns.slice(0, 5).forEach(function (c) { hr.append(el('th', null, String(c == null ? '' : c))); });
          tbl.append(hr);
        }
        a.rows.slice(0, 20).forEach(function (row) {
          var tr = el('tr'), cells = row.cells || [];
          cells.slice(0, 5).forEach(function (c) { tr.append(el('td', null, String(c == null ? '' : c))); });
          tbl.append(tr);
        });
        w.append(el('div', 'dzv-a', txt)); w.append(tbl);
        if (a.total > a.rows.length) w.append(el('div', 'dzv-muted', 'معروض أول ' + a.rows.length + ' من ' + a.total + '.'));
      } else w.append(el('div', 'dzv-a', a.empty || txt || 'لا نتائج.'));
      if (a.note) w.append(el('div', 'dzv-muted', a.note));
      var src = sourcesBlock(a); if (src) w.append(src);
      var row2 = el('div', 'dzv-row');
      var play = el('button', 'dzv-chip', '🔈 اسمع الرد'); play.type = 'button';
      play.addEventListener('click', function () { speak(txt, play); });
      row2.append(play);
      if (a.more) {
        var go = el('button', 'dzv-chip', 'افتح الصفحة كاملة'); go.type = 'button';
        go.addEventListener('click', function () { openRoute(a.more); });
        row2.append(go);
      }
      w.append(row2); push(w);
      if (S.auto) speak(txt, null);
    } catch (e) { clear(); push(el('div', 'dzv-turn', e.message || 'تعذر جلب الرد.')); }
  }

  async function doGuide(id) {
    clear(); push(el('div', 'dzv-muted', 'بجيب الخطوات…'));
    try {
      var g = await jget('assist/guide/' + encodeURIComponent(id));
      clear();
      var w = el('div', 'dzv-turn');
      w.append(el('div', 'dzv-q', g.title || 'خطوات'));
      (g.checks || []).forEach(function (c) {
        w.append(el('div', 'dzv-a' + (c.warn ? ' err' : ''), (c.warn ? '⚠ ' : '') + (c.warn || c.info || '')));
      });
      var ol = el('div', 'dzv-a');
      (g.steps || []).forEach(function (s, i) { ol.append(el('div', null, (i + 1) + '. ' + s)); });
      w.append(ol);
      var txt = (g.title || '') + ': ' + (g.steps || []).join(' ← ');
      var row = el('div', 'dzv-row');
      var play = el('button', 'dzv-chip', '🔈 اسمع الخطوات'); play.type = 'button';
      play.addEventListener('click', function () { speak(txt, play); });
      row.append(play);
      if (g.go && g.go.link) {
        var go = el('button', 'dzv-chip', 'افتح ' + (g.go.label || 'الشاشة')); go.type = 'button';
        go.addEventListener('click', function () { openRoute(g.go.link); });
        row.append(go);
      }
      w.append(row); push(w);
      if (S.auto) speak(txt, null);
    } catch (e) { clear(); push(el('div', 'dzv-turn', e.message || 'تعذر جلب الخطوات.')); }
  }

  // ---------- الإقلاع ----------
  async function boot() {
    try {
      var m = await jget('meta');
      S.user = (m && m.user) || null;
      S.app = (m && (m.app || (m.driver ? 'driver' : m.agent ? 'agent' : 'staff'))) || 'staff';
      var who = $('dzv-who');
      if (who && S.user) who.textContent = (S.user.role_name || S.user.username || '') + ' • بحث وأسئلة وخطوات';
    } catch (e) {
      clear();
      var box = el('div', 'dzv-login');
      box.append(el('p', null, 'يجب تسجيل الدخول أولًا ليعمل المساعد بصلاحياتك.'));
      var a = el('a', null, 'افتح التطبيق وسجّل الدخول'); a.href = '/' + (S.app || 'staff') + '/';
      box.append(a); push(box);
      state('', true);
      return;
    }
    home();
  }

  function wire() {
    var q = $('dzv-q');
    var t;
    q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { doAsk(q.value); }, 300); });
    q.addEventListener('keydown', function (e) { if (e.key === 'Enter') { clearTimeout(t); doAsk(q.value); } });
    $('dzv-mic').addEventListener('click', function () { S.rec ? stopRec() : startRec(); });
    $('dzv-file-btn').addEventListener('click', function () { $('dzv-file').click(); });
    $('dzv-file').addEventListener('change', function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) sendAudio(f); });
    var auto = $('dzv-auto');
    var paintAuto = function () { if (auto) auto.textContent = S.auto ? '🔊 الصوت مقروء' : '🔇 الصوت مقفول'; };
    paintAuto();
    if (auto) auto.addEventListener('click', function () { S.auto = !S.auto; try { sessionStorage.setItem('dzvAuto', S.auto ? '1' : '0'); } catch (e) {} paintAuto(); if (S.auto) speak(lastAnswer, null); else stopAudio(); });
    $('dzv-close').addEventListener('click', function () {
      try {
        if (window.DizielNative && typeof window.DizielNative.close === 'function') { window.DizielNative.close(); return; }
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'close' })); return; }
      } catch (e) {}
      if (history.length > 1) history.back(); else location.href = '/' + (S.app || 'staff') + '/';
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { wire(); boot(); });
  else { wire(); boot(); }
})();
