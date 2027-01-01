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

/* ============================================================================
   landing-widget.js — نافذة الشركة من بره (2026-12-10)
   الزائر بيكلّم موظف حقيقي باسمه وقسمه، والمحادثة بتتحفظ في نفس سجل العميل
   المحتمل (leads) كتعليقات على السجل — يعني الموظف بيفتحها جوه النظام ويكمّل
   مكان المساعد على نفس الخيط.
   • مفيش مفتاح ولا بيانات داخلية في المتصفح.
   • مفيش «تم الحفظ محلياً» ولا أرقام مزيفة: اللي بيتحفظ بيتحفظ على السيرفر،
     ولو السيرفر رفض بنقول للزائر الحقيقة.
   • الاسم والرقم بنطلبهما بعد أول كلمة من الزائر، مش فورم في وشه من الأول.
   ========================================================================== */
(function () {
  'use strict';
  if (window.__dzwLoaded) return;
  var path = location.pathname.replace(/\/index\.html$/, '/');
  if (path !== '/' && path !== '') return;   // الصفحة الرئيسية بس
  window.__dzwLoaded = true;

  var SELF = document.currentScript;
  var API = (SELF && SELF.dataset && SELF.dataset.api) || '';
  var WA = (SELF && SELF.dataset && SELF.dataset.wa) || '';
  var LS = 'dz_visitor_v1';

  var CSS = [
    ':host{all:initial}',
    '*{box-sizing:border-box;font-family:Alexandria,"IBM Plex Sans Arabic",Tahoma,sans-serif}',
    '.wrap{position:absolute;inset:0;pointer-events:none;direction:rtl}',
    /* ---------- زر الفتح ---------- */
    '.launch{position:absolute;left:18px;bottom:18px;pointer-events:auto;display:flex;align-items:center;gap:8px;',
    'background:#48AFC7;color:#06171d;border:0;border-radius:999px;padding:12px 18px 12px 16px;font-size:14px;font-weight:700;',
    'cursor:pointer;box-shadow:0 10px 30px rgba(0,0,0,.45);transition:transform .15s ease,box-shadow .15s ease}',
    '.launch:hover{transform:translateY(-2px);box-shadow:0 14px 34px rgba(0,0,0,.5)}',
    '.launch svg{width:18px;height:18px;flex:0 0 18px}',
    '.launch .dot{width:7px;height:7px;border-radius:50%;background:#0B0F13;opacity:.55}',
    /* ---------- اللوحة ---------- */
    // WA-OVERLAY-31 (١ يناير ٢٠٢٧): اللوحة المقفولة كانت opacity:0 بس وpointer-events:auto — يعني
    // مستطيل ٣٧٤×٦٢٠ (وعلى الموبايل ٨٨vh) قاعد فوق الشاشة وبياكل الكليكات وهي مش باينة.
    '.panel{position:absolute;left:18px;bottom:18px;pointer-events:none;width:374px;max-width:calc(100vw - 20px);',
    'height:min(620px,82vh);background:#0B0F13;border:1px solid #27303A;border-radius:18px;display:flex;flex-direction:column;',
    'overflow:hidden;box-shadow:0 24px 70px rgba(0,0,0,.6);opacity:0;visibility:hidden;transform:translateY(10px) scale(.98);',
    'transition:opacity .16s,transform .16s,visibility 0s linear .16s}',
    '.panel.on{opacity:1;visibility:visible;transform:none;pointer-events:auto;transition:opacity .16s,transform .16s,visibility 0s}',
    /* ---------- الهيدر ---------- */
    '.head{display:flex;align-items:center;gap:10px;padding:12px 14px;background:#0F1419;border-bottom:1px solid #27303A}',
    '.av{width:38px;height:38px;border-radius:50%;flex:0 0 38px;display:grid;place-items:center;font-size:14px;font-weight:700;',
    'color:#06171d;background:linear-gradient(135deg,#48AFC7,#1F6B7E)}',
    '.who{flex:1;min-width:0}',
    '.nm{font-size:14px;font-weight:700;color:#F1EEE6;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.dp{font-size:11.5px;color:#A9B0BA;margin-top:1px;display:flex;align-items:center;gap:6px}',
    '.lv{display:inline-flex;align-items:center;gap:5px;color:#48AFC7}',
    '.lv i{width:6px;height:6px;border-radius:50%;background:#48AFC7;display:block;animation:pulse 1.8s infinite}',
    '@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}',
    '.x{width:32px;height:32px;border-radius:10px;border:1px solid #27303A;background:#161C23;color:#A9B0BA;cursor:pointer;',
    'display:grid;place-items:center;font-size:16px;line-height:1;flex:0 0 32px}',
    '.x:hover{color:#F1EEE6;border-color:#3a4652}',
    /* ---------- الرسائل ---------- */
    '.msgs{flex:1;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#0B0F13;scroll-behavior:smooth}',
    '.row{display:flex;flex-direction:column;max-width:100%}',
    '.row.staff{align-items:flex-start}',
    '.row.me{align-items:flex-end}',
    '.bub{max-width:86%;padding:9px 12px;border-radius:14px;font-size:13.5px;line-height:1.75;white-space:pre-wrap;word-break:break-word}',
    '.row.staff .bub{background:#161C23;border:1px solid #27303A;color:#F1EEE6;border-top-right-radius:5px}',
    '.row.me .bub{background:rgba(72,175,199,.15);border:1px solid rgba(72,175,199,.34);color:#F1EEE6;border-top-left-radius:5px}',
    '.by{font-size:10.5px;color:#7C8894;margin-bottom:4px;font-weight:600}',
    '.tm{font-size:10px;color:#66727e;margin-top:4px}',
    '.typing{display:flex;gap:4px;padding:11px 14px}',
    '.typing i{width:6px;height:6px;border-radius:50%;background:#48AFC7;display:block;animation:bounce 1.1s infinite}',
    '.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}',
    '@keyframes bounce{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}',
    /* ---------- اقتراحات ---------- */
    '.chips{display:flex;gap:6px;flex-wrap:wrap;padding:0 14px 10px}',
    '.chip{border:1px solid #27303A;background:#141A21;color:#A9B0BA;border-radius:999px;padding:6px 11px;font-size:11.5px;cursor:pointer;font-family:inherit}',
    '.chip:hover{border-color:#48AFC7;color:#F1EEE6}',
    /* ---------- الاسم والرقم ---------- */
    '.idc{border:1px solid #27303A;background:#141A21;border-radius:14px;padding:12px;margin-top:2px}',
    '.idc b{display:block;font-size:12.5px;color:#F1EEE6;margin-bottom:3px;font-weight:700}',
    '.idc p{margin:0 0 9px;font-size:11.5px;color:#A9B0BA;line-height:1.6}',
    '.idc input{width:100%;background:#0F1419;border:1px solid #27303A;border-radius:10px;padding:9px 11px;color:#F1EEE6;',
    'font-size:13px;margin-bottom:7px;font-family:inherit;outline:none}',
    '.idc input:focus{border-color:#48AFC7}',
    '.idc .iderr{color:#FF9A8A;font-size:11.5px;margin:-3px 0 7px;line-height:1.5}',
    '.idc .idpv{font-size:11px;color:#8E97A3;margin:8px 0 0;line-height:1.5}',
    '.idc .idpv a{color:#48AFC7;text-decoration:underline}',
    '.idc input[aria-invalid="true"]{border-color:#FF9A8A}',
    '.idc button{width:100%;border:0;border-radius:10px;background:#48AFC7;color:#06171d;font-weight:700;font-size:13px;padding:10px;cursor:pointer;font-family:inherit}',
    /* ---------- الكتابة ---------- */
    '.foot{display:flex;align-items:flex-end;gap:8px;padding:10px;background:#0F1419;border-top:1px solid #27303A}',
    '.inp{flex:1;resize:none;max-height:96px;min-height:40px;background:#161C23;border:1px solid #27303A;border-radius:12px;',
    'padding:10px 12px;color:#F1EEE6;font-size:13.5px;line-height:1.6;font-family:inherit;outline:none}',
    '.inp:focus{border-color:#48AFC7}',
    '.inp::placeholder{color:#6B7784}',
    '.send{width:40px;height:40px;flex:0 0 40px;border-radius:12px;border:0;background:#48AFC7;color:#06171d;cursor:pointer;display:grid;place-items:center}',
    '.send:disabled{opacity:.45;cursor:default}',
    '.send svg{width:18px;height:18px;transform:scaleX(-1)}',
    '.err{font-size:11.5px;color:#E2574C;padding:0 14px 8px;line-height:1.6}',
    '.wa{display:flex;align-items:center;justify-content:center;gap:6px;font-size:11.5px;color:#7C8894;padding:0 14px 10px}',
    '.wa a{color:#48AFC7;text-decoration:none}',
    // UI-183 (قرار 2026-12-23): الزرار العائم كان bottom:12px فوق شريط .lx-dock الثابت (≈٥٦px) فيغطي آخر عنصر فيه
    '@media (max-width:900px){.launch{bottom:72px}}',
    '@media (max-width:560px){.panel{left:8px;right:8px;bottom:8px;width:auto;height:min(88vh,720px)}.launch{left:12px;bottom:72px}}',
    '@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}'
  ].join('');

  var host = document.createElement('div');
  host.id = 'dzw-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;pointer-events:none';
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
  (document.body || document.documentElement).appendChild(host);
  var st = document.createElement('style'); st.textContent = CSS; root.appendChild(st);

  var wrap = document.createElement('div'); wrap.className = 'wrap'; root.appendChild(wrap);

  var launch = document.createElement('button');
  launch.className = 'launch'; launch.type = 'button';
  launch.setAttribute('aria-label', 'كلّمنا — محادثة مع فريق ديزل');
  launch.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-9 8.4 8.9 8.9 0 0 1-3.9-.9L3 21l1.9-4.6A8.4 8.4 0 0 1 12 3.1a8.4 8.4 0 0 1 9 8.4z"/></svg><span>كلّمنا</span><i class="dot"></i>';
  wrap.appendChild(launch);

  var panel = document.createElement('div');
  panel.className = 'panel'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'محادثة مع فريق ديزل');
  wrap.appendChild(panel);

  var head = document.createElement('div'); head.className = 'head'; panel.appendChild(head);
  var av = document.createElement('div'); av.className = 'av'; av.textContent = 'د'; head.appendChild(av);
  var whoBox = document.createElement('div'); whoBox.className = 'who'; head.appendChild(whoBox);
  var nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = 'فريق ديزل'; whoBox.appendChild(nm);
  var dp = document.createElement('div'); dp.className = 'dp'; whoBox.appendChild(dp);
  var closeBtn = document.createElement('button'); closeBtn.className = 'x'; closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'إغلاق'); closeBtn.textContent = '×'; head.appendChild(closeBtn);

  var msgs = document.createElement('div'); msgs.className = 'msgs'; msgs.setAttribute('aria-live', 'polite'); panel.appendChild(msgs);
  var chips = document.createElement('div'); chips.className = 'chips'; panel.appendChild(chips);
  var errBox = document.createElement('div'); errBox.className = 'err'; errBox.hidden = true; panel.appendChild(errBox);

  var foot = document.createElement('div'); foot.className = 'foot'; panel.appendChild(foot);
  var inp = document.createElement('textarea'); inp.className = 'inp'; inp.rows = 1;
  inp.setAttribute('placeholder', 'اكتب رسالتك…'); inp.setAttribute('aria-label', 'رسالتك');
  foot.appendChild(inp);
  var sendBtn = document.createElement('button'); sendBtn.className = 'send'; sendBtn.type = 'button';
  sendBtn.setAttribute('aria-label', 'إرسال');
  sendBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/></svg>';
  foot.appendChild(sendBtn);

  // NO-PUBLIC-PHONE (قرار محمد ١ يناير ٢٠٢٧ عبر main): مفيش رقم عام ⇒ مفيش سطر واتساب أصلًا (مش لينك بايظ).
  var waLine = null;
  if (WA) { waLine = document.createElement('div'); waLine.className = 'wa';
    waLine.innerHTML = '<a href="https://wa.me/' + WA + '" target="_blank" rel="noopener">كلّمنا على واتساب</a>'; }
  if (waLine) panel.appendChild(waLine);   // NO-PUBLIC-PHONE: مفيش رقم ⇒ مفيش سطر واتساب

  /* ------------------------------ الحالة ------------------------------ */
  var S = { open: false, token: '', host: null, thread: [], busy: false, needId: false, pending: '', timer: null, touched: false };
  var IDC_SEQ = 0;   // UI-330: معرّف فريد لكل كارت هوية عشان aria-describedby

  function store(v) { try { if (v) localStorage.setItem(LS, v); else localStorage.removeItem(LS); } catch (e) { /* التخزين مقفول */ } }
  function stored() { try { return localStorage.getItem(LS) || ''; } catch (e) { return ''; } }

  function post(path, body) {
    var ac = new AbortController(); var t = setTimeout(function () { ac.abort(); }, 20000);
    return fetch(API + path, {
      method: 'POST', signal: ac.signal, credentials: 'omit',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' },
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(dzErrOf(j) || 'حصل خطأ. جرّب تاني.');
        return j;
      });
    }).finally(function () { clearTimeout(t); });
  }

  function esc(s) { return String(s == null ? '' : s); }
  function clock(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    try { return d.toLocaleTimeString(dzLoc(), { hour: '2-digit', minute: '2-digit' }); }
    catch (e) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  }
  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'د';
    return (parts[0][0] || 'د') + (parts[1] ? parts[1][0] : '');
  }

  function paintHost() {
    nm.textContent = 'فريق ديزل';
    av.textContent = 'د';
    dp.textContent = '';
    dp.appendChild(document.createTextNode('المساعد الآلي · فريق المبيعات'));
  }

  function bubble(m) {
    var row = document.createElement('div');
    var isBot = m.who === 'bot';
    row.className = 'row ' + (m.who === 'visitor' ? 'me' : 'staff');
    if (m.who !== 'visitor') {
      var by = document.createElement('div'); by.className = 'by';
      if (isBot) by.textContent = 'المساعد الآلي · ديزل';
      else by.textContent = (m.name || (S.host && S.host.name) || 'فريق ديزل') + ((S.host && S.host.dept) ? ' · ' + S.host.dept : '') + ' · شخص من الفريق';
      row.appendChild(by);
    }
    var b = document.createElement('div'); b.className = 'bub'; b.textContent = esc(m.text); row.appendChild(b);
    if (m.at && !isBot) { var tm = document.createElement('div'); tm.className = 'tm'; tm.textContent = clock(m.at); row.appendChild(tm); }
    return row;
  }

  function identityCard() {
    var box = document.createElement('div'); box.className = 'idc';
    var b = document.createElement('b'); b.textContent = 'قبل المتابعة'; box.appendChild(b);
    var p = document.createElement('p');
    p.textContent = 'اكتب اسمك ورقمك، ونفس الموظف يتابع معاك بنفس المحادثة.';
    box.appendChild(p);
    // UI-330 (قرار 2026-12-23): الخانات كان معاها placeholder بس — مفيش اسم لقارئ الشاشة،
    // والخطأ كان بيطلع تحت المحادثة مش جنب الخانة. دلوقتي: aria-label + خطأ تحت كل خانة.
    var uid = 'idc' + (++IDC_SEQ);
    var n = document.createElement('input'); n.type = 'text'; n.placeholder = 'اسمك'; n.autocomplete = 'name';
    n.id = uid + '-name'; n.setAttribute('aria-label', 'اسمك');
    box.appendChild(n);
    var eN = document.createElement('div'); eN.className = 'iderr'; eN.id = uid + '-name-err'; eN.hidden = true; eN.setAttribute('role', 'alert');
    box.appendChild(eN); n.setAttribute('aria-describedby', eN.id);
    var ph = document.createElement('input'); ph.type = 'tel'; ph.placeholder = 'رقم الموبايل'; ph.autocomplete = 'tel'; ph.inputMode = 'tel';
    ph.id = uid + '-phone'; ph.setAttribute('aria-label', 'رقم الموبايل'); ph.dir = 'ltr';
    box.appendChild(ph);
    var eP = document.createElement('div'); eP.className = 'iderr'; eP.id = uid + '-phone-err'; eP.hidden = true; eP.setAttribute('role', 'alert');
    box.appendChild(eP); ph.setAttribute('aria-describedby', eP.id);
    var go = document.createElement('button'); go.type = 'button'; go.textContent = 'ابعت'; box.appendChild(go);
    // UI-205 (قرار 2026-12-23): الفورم بيجمع اسم ورقم من غير أي إشارة لسياسة الخصوصية
    var pv = document.createElement('p'); pv.className = 'idpv';
    var pva = document.createElement('a'); pva.href = '/privacy'; pva.target = '_blank'; pva.rel = 'noopener'; pva.textContent = 'سياسة الخصوصية';
    pv.appendChild(document.createTextNode('بإرسالك، أنت موافق على ')); pv.appendChild(pva);
    pv.appendChild(document.createTextNode('. بياناتك بتستخدم للرد عليك بس.'));
    box.appendChild(pv);
    function fieldErr(el, box2, msg) { box2.hidden = !msg; box2.textContent = msg || ''; el.setAttribute('aria-invalid', msg ? 'true' : 'false'); }
    n.addEventListener('input', function () { fieldErr(n, eN, ''); });
    ph.addEventListener('input', function () { fieldErr(ph, eP, ''); });
    function submit() {
      var name = n.value.trim(), phone = ph.value.trim();
      fieldErr(n, eN, ''); fieldErr(ph, eP, '');
      if (name.length < 2) { fieldErr(n, eN, 'اكتب اسمك'); n.focus(); return; }
      if (phone.replace(/\D/g, '').length < 8) { fieldErr(ph, eP, 'اكتب رقم موبايل صحيح'); ph.focus(); return; }
      showErr('');
      var text = S.pending; S.needId = false; S.pending = '';
      send(text, { name: name, phone: phone });
    }
    go.addEventListener('click', submit);
    ph.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    setTimeout(function () { try { n.focus(); } catch (e) { /* مش مهم */ } }, 60);
    return box;
  }

  function render() {
    paintHost();
    msgs.textContent = '';
    if (!S.thread.length) {
      var g = { who: 'bot', text: 'أهلاً بيك في ديزل.\nأنا المساعد الآلي لديزل، برد فورًا وبوصل سؤالك لفريق المبيعات. اسأل براحتك.\nولو محتاج حد من الفريق، سيب رقمك وأقرب وقت يناسبك.' };
      msgs.appendChild(bubble(g));
    }
    for (var i = 0; i < S.thread.length; i++) msgs.appendChild(bubble(S.thread[i]));
    if (S.busy) {
      var t = document.createElement('div'); t.className = 'row staff';
      var ty = document.createElement('div'); ty.className = 'bub typing';
      ty.innerHTML = '<i></i><i></i><i></i>'; t.appendChild(ty); msgs.appendChild(t);
    }
    if (S.needId) msgs.appendChild(identityCard());
    chips.style.display = S.thread.length ? 'none' : 'flex';
    sendBtn.disabled = S.busy;
    msgs.scrollTop = msgs.scrollHeight;
  }

  function showErr(m) { errBox.hidden = !m; errBox.textContent = m || ''; }

  var SUGGEST = ['عايز أعرف السعر', 'عندي شحنة', 'بتوصلوا فين؟', 'عايز أتكلم مع حد'];
  SUGGEST.forEach(function (t) {
    var c = document.createElement('button'); c.className = 'chip'; c.type = 'button'; c.textContent = t;
    c.addEventListener('click', function () { inp.value = t; inp.focus(); });
    chips.appendChild(c);
  });

  function hello() {
    return post('/api/public/visitor/hello', { t: S.token || stored() }).then(function (r) {
      if (r && r.token) { S.token = r.token; store(r.token); }
      S.host = r && r.host ? r.host : S.host;
      S.thread = (r && r.thread) || [];
      render();
    }).catch(function () { render(); });
  }

  function send(text, id) {
    text = String(text || '').trim();
    if (!text || S.busy) return;
    S.busy = true; showErr(''); inp.value = ''; render();
    var body = { t: S.token || stored(), text: text };
    if (id) { body.name = id.name; body.phone = id.phone; }
    post('/api/public/visitor/say', body).then(function (r) {
      if (r && r.token) { S.token = r.token; store(r.token); }
      if (r && r.host) S.host = r.host;
      S.thread = (r && r.thread) || S.thread;
      S.busy = false; render(); inp.focus();
    }).catch(function (e) {
      S.busy = false;
      showErr(e && e.message ? e.message : 'مقدرناش نبعت دلوقتي. جرّب تاني أو كلّمنا على واتساب.');
      inp.value = text; render();
    });
  }

  function submit() {
    var text = inp.value.trim();
    if (!text || S.busy) return;
    if (!S.token && !stored() && !S.needId) { S.needId = true; S.pending = text; inp.value = ''; render(); return; }
    send(text);
  }

  sendBtn.addEventListener('click', submit);
  inp.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  });
  inp.addEventListener('input', function () { inp.style.height = 'auto'; inp.style.height = Math.min(96, inp.scrollHeight) + 'px'; });

  function openPanel() {
    S.open = true; panel.classList.add('on'); launch.style.display = 'none';
    if (!S.touched) { S.touched = true; hello(); }
    try { inp.focus(); } catch (e) { /* مش مهم */ }
    if (!S.timer) S.timer = setInterval(function () { if (S.open && !S.busy) hello(); }, 15000);
  }
  function closePanel() {
    S.open = false; panel.classList.remove('on'); launch.style.display = '';
    if (S.timer) { clearInterval(S.timer); S.timer = null; }
  }
  launch.addEventListener('click', openPanel);
  closeBtn.addEventListener('click', closePanel);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.open) closePanel(); });

  window.DizielWidget = { open: openPanel, close: closePanel, openRFQ: openPanel };
  render();
})();
