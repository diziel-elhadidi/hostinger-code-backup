/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

/* passkey.js v2 — البصمة على التيست (2026-12-12).
   v1 كان بيحط زرار «دخول بالبصمة» عايم على كل الصفحات، فبقى يظهر جوه حساب مسجّل دخول،
   والضغط عليه كان بينادي login-begin من غير أي بصمة مسجّلة → NotAllowedError.
   v2: الدخول على شاشة الدخول بس · التفعيل جوه قائمة الحساب · الخيارات بتتجهّز قبل الضغطة
   (عشان لفتة المستخدم ماتضيعش) · أي خطأ بيتبعت للسيرفر بدليل. */
(function () {
  'use strict';
  if (!window.PublicKeyCredential || !window.isSecureContext) return;

  var H = { 'Content-Type': 'application/json', 'X-Requested-With': 'app' };
  var b64u = function (buf) {
    var b = new Uint8Array(buf), s = '';
    for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };
  var unb64u = function (str) {
    var s = String(str).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var raw = atob(s), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  };
  var post = function (path, body) {
    return fetch(path, { method: 'POST', headers: H, credentials: 'same-origin', body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(dzErrOf(j) || ('HTTP ' + r.status)); return j; }); });
  };
  function toast(msg) {
    try {
      var t = document.getElementById('toast');
      if (t) { t.textContent = msg; t.className = 'show'; setTimeout(function () { t.className = ''; }, 6000); return; }
    } catch (e) {}
    console.log('[passkey]', msg);
  }
  function report(stage, err, username) {
    var nm = (err && err.name) || '', msg = (err && err.message) || String(err || '');
    try { post('/api/webauthn/client-error', { stage: stage, name: nm, message: msg, username: username || '' }).catch(function () {}); } catch (e) {}
  }
  function isStandalone() {
    try { return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch (e) { return false; }
  }
  function friendly(err) {
    var n = (err && err.name) || '';
    if (n === 'NotAllowedError') return 'البصمة لم تعمل: النافذة اتقفلت أو لا يوجد قفل شاشة على الموبايل. تأكد من تفعيل قفل شاشة/بصمة، وجرّب مرة أخرى.';
    if (n === 'InvalidStateError') return 'هذا الجهاز مسجل من قبل على الحساب.';
    if (n === 'SecurityError') return 'المتصفح رافض للبصمة على هذا العنوان.';
    if (n === 'NotSupportedError') return 'الجهاز أو المتصفح لا يدعم البصمة.';
    return String((err && err.message) || err || 'خطأ غير معروف');
  }

  var regOpts = null, regAt = 0, logOpts = null, logAt = 0, logUser = '';
  /* مفيش probe لـ/api/me: المسار ده بيرجّع 403 للستاف، فكان بيخلّي الزرار الغلط يظهر جوه حساب مسجّل.
     المكان بقى بيتحدد من الصفحة نفسها: كارت الدخول = زرار دخول · شل التطبيق = زرار تفعيل. */
  /* v4 (2026-12-12): نداء واحد بس فى المرة، وأرضية ١٠ دقايق بين النداءات التلقائية.
     v3 كان بينادي register-begin مع كل تغيير في الصفحة → 279 نداء في 4 دقايق (حمل على السيرفر). */
  var regBusy = false, regFloor = 0, logBusy = false;
  function fetchReg(force) {
    if (regBusy) return Promise.reject(new Error('inflight'));
    if (!force && Date.now() - regFloor < 600000) return Promise.reject(new Error('throttled'));
    regBusy = true; regFloor = Date.now();
    return post('/api/webauthn/register-begin', {}).then(function (j) { regOpts = j.options; regAt = Date.now(); regBusy = false; return regOpts; }, function (e) { regBusy = false; throw e; });
  }
  function fetchLog(un) {
    if (logBusy) return Promise.reject(new Error('inflight'));
    logBusy = true;
    return post('/api/webauthn/login-begin', { username: un }).then(function (j) { logOpts = j.options; logAt = Date.now(); logUser = un; logBusy = false; return logOpts; }, function (e) { logBusy = false; throw e; });
  }
  function freshReg() { return regOpts && (Date.now() - regAt) < 240000; }
  function freshLog(un) { return logOpts && logUser === un && (Date.now() - logAt) < 240000; }

  function prep(o) {
    var p = JSON.parse(JSON.stringify(o));
    p.challenge = unb64u(p.challenge);
    if (!p.timeout) p.timeout = 60000;
    if (p.user && p.user.id) p.user.id = unb64u(p.user.id);
    (p.excludeCredentials || []).forEach(function (c) { c.id = unb64u(c.id); });
    (p.allowCredentials || []).forEach(function (c) { c.id = unb64u(c.id); });
    return p;
  }

  /* ---------- الشاشة: مش مسجل دخول → دخول بالبصمة ---------- */
  function usernameValue() {
    var box = document.querySelector('.login') || document.body;
    var ins = box.querySelectorAll('input');
    for (var i = 0; i < ins.length; i++) {
      var t = String(ins[i].type || 'text').toLowerCase();
      if (t === 'text' || t === 'tel' || t === 'email') { var v = String(ins[i].value || '').trim(); if (v) return v; }
    }
    return '';
  }
  function doLoginClick(btn) {
    var un = usernameValue();
    if (!un) { toast('اكتب اسم المستخدم أو رقم الموبايل أولًا.'); return; }
    localStorage.setItem('pk_user', un);
    if (isStandalone()) {
      report('login-standalone', { name: 'PWAMode', message: 'display-mode standalone' }, un);
      toast('البصمة محجوبة جوه التطبيق المثبّت. افتح test.diziel.app من كروم نفسه وجرّب.');
      return;
    }
    btn.disabled = true;
    var go;
    try {
      if (freshLog(un)) {
        go = navigator.credentials.get({ publicKey: prep(logOpts) });   // جوّه الضغطة مباشرة — اللفتة محفوظة
      } else {
        go = fetchLog(un).then(function (o) { return navigator.credentials.get({ publicKey: prep(o) }); });
      }
    } catch (e) { report('login-get-throw', e, un); toast(friendly(e)); btn.disabled = false; return; }
    go.then(function (cred) {
      return post('/api/webauthn/login-finish', { credential: {
        id: cred.id, rawId: b64u(cred.rawId), type: cred.type,
        response: { clientDataJSON: b64u(cred.response.clientDataJSON), authenticatorData: b64u(cred.response.authenticatorData), signature: b64u(cred.response.signature), userHandle: cred.response.userHandle ? b64u(cred.response.userHandle) : undefined },
        clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}
      } });
    }).then(function () { location.reload(); })
      .catch(function (e) { report('login', e, un); toast(friendly(e)); btn.disabled = false; });
  }

  /* ---------- مسجل دخول → تفعيل البصمة في قائمة الحساب ---------- */
  function doRegisterClick(btn) {
    if (isStandalone()) {
      report('register-standalone', { name: 'PWAMode', message: 'display-mode standalone' }, '');
      toast('التفعيل محجوب جوه التطبيق المثبّت. افتح test.diziel.app من كروم نفسه وجرّب.');
      return;
    }
    btn.disabled = true;
    var go;
    try {
      if (freshReg()) {
        go = navigator.credentials.create({ publicKey: prep(regOpts) });
      } else {
        go = fetchReg(true).then(function (o) { return navigator.credentials.create({ publicKey: prep(o) }); });
      }
    } catch (e) { report('register-create-throw', e, ''); toast(friendly(e)); btn.disabled = false; return; }
    go.then(function (cred) {
      return post('/api/webauthn/register-finish', {
        label: (navigator.userAgent || '').slice(0, 60),
        credential: {
          id: cred.id, rawId: b64u(cred.rawId), type: cred.type,
          response: { clientDataJSON: b64u(cred.response.clientDataJSON), attestationObject: b64u(cred.response.attestationObject) },
          clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}
        }
      });
    }).then(function () { try { localStorage.setItem('dz_pk_on', '1'); } catch (e) { } toast('تم تفعيل البصمة على هذا الجهاز ✓'); btn.disabled = false; btn.textContent = '🔐 البصمة مفعّلة'; })
      .catch(function (e) { report('register', e, ''); toast(friendly(e)); btn.disabled = false; });
  }

  /* ---------- التركيب في الصفحة ---------- */
  function mkBtn(label, cls) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.className = cls || 'btn ghost';
    b.style.cssText = 'margin-top:10px;width:100%;padding:10px 12px;border-radius:10px;border:1px solid #2b6cb0;background:transparent;color:#7cc4ff;font:15px system-ui;cursor:pointer';
    return b;
  }
  // PASSKEY-OPTIN (٢٩ ديسمبر ٢٠٢٦، قرار محمد): «دخول بالبصمة» ما يظهرش في شاشة الدخول غير لو صاحب الجهاز
  //   فعّلها من بياناتي/الأمان. مفيش عرض تلقائي، والإلغاء بيشيلها فورًا.
  function pkOn() { try { return localStorage.getItem('dz_pk_on') === '1'; } catch (e) { return false; } }
  function placeLogin() {
    if (!pkOn()) return false;
    var box = document.querySelector('.login');
    if (!box || document.getElementById('pk-login')) return false;
    var b = mkBtn('🔐 دخول بالبصمة');
    b.id = 'pk-login';
    b.onclick = function () { doLoginClick(b); };
    box.appendChild(b);
    var ins = box.querySelectorAll('input');
    for (var i = 0; i < ins.length; i++) {
      ins[i].addEventListener('change', function () { var un = usernameValue(); if (un && !freshLog(un)) fetchLog(un).catch(function () {}); });
      ins[i].addEventListener('blur', function () { var un = usernameValue(); if (un && !freshLog(un)) fetchLog(un).catch(function () {}); });
    }
    return true;
  }
  function placeMenu() {
    if (document.getElementById('pk-reg')) return true;
    // PASSKEY-IN-ACCOUNT (٢٩ ديسمبر ٢٠٢٦، قرار محمد): المفتاح في «بياناتي/الأمان» بس — يظهر بعد الدخول.
    if (!/^#\/account/.test(String(location.hash || ''))) return false;
    var anchor = findLogout();
    var b = mkBtn(pkOn() ? '🔐 البصمة مفعّلة — إلغاء' : '🔐 تفعيل البصمة');
    b.id = 'pk-reg';
    b.onclick = function () {
      if (!pkOn()) { doRegisterClick(b); return; }
      try { localStorage.removeItem('dz_pk_on'); } catch (e) { }
      var bl = document.getElementById('pk-login'); if (bl) bl.remove();
      b.textContent = '🔐 تفعيل البصمة'; toast('اتلغت البصمة على هذا الجهاز');
    };
    if (anchor && anchor.parentNode) {
      b.style.cssText += ';margin:6px 0;font-size:14px;';
      anchor.parentNode.insertBefore(b, anchor);
    } else {
      b.style.cssText = 'position:fixed;bottom:76px;left:12px;z-index:99998;width:auto;padding:8px 12px;border-radius:10px;border:1px solid #2b6cb0;background:#0d1b2a;color:#7cc4ff;font:13px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.3)';
      document.body.appendChild(b);
    }
    return true;
  }
  function findLogout() {
    var nodes = document.querySelectorAll('button,a,div[role="button"]');
    for (var i = 0; i < nodes.length; i++) {
      var t = String(nodes[i].textContent || '').trim();
      if (t && t.length < 12 && /خروج/.test(t) && !nodes[i].closest('.login')) return nodes[i];
    }
    return null;
  }
  function tick() {
    var login = document.querySelector('.login');
    if (login) {
      var stale = document.getElementById('pk-reg');
      if (stale) stale.remove();
      placeLogin();
      return;
    }
    var stale2 = document.getElementById('pk-login');
    if (stale2) stale2.remove();
    if (findLogout()) { placeMenu(); }
  }
  function start() {
    tick();
    // PASSKEY-AUTOBEGIN-ON-PAGELOAD (قرار 2026-12-23): كان هنا setTimeout بينادي fetchReg() تلقائيًا
    // بعد ١.٥ ثانية من كل تحميل صفحة ⇒ POST /webauthn/register-begin لكل زائر/موظف من غير ما يطلب.
    // النتيجة: ٥ نداءات في ٦ دقايق من جلسة قراءة واحدة، وضجيج في الـaudit اتقرا غلط كأنه كتابة غير مصرّح بها،
    // وwebauthn_creds = ٠ صف على برود (يعني مفيش فايدة أصلًا). النداء بقى بس من زرار «سجّل بصمة» (fetchReg(true)).
    try {
      var mo = new MutationObserver(function () { tick(); });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {}
    setInterval(tick, 3000);   // الشاشة بتتبدل جوه الـSPA
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else setTimeout(start, 600);
})();
