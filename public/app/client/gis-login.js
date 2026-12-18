/* Google login — implicit id_token, TEST ONLY (2026-12-18).
   مفيش GIS ولا popup: زرار عادي بينقل الصفحة لجوجل، وجوجل بترجّع
   #id_token=… على نفس الصفحة، والكود هنا يبعته POST /api/login/google. */
(function () {
  var CLIENT_ID = '422196958857-b2s788nso89n5fmku6nf15gthrkn4eop.apps.googleusercontent.com';
  var REDIRECT = 'https://test.diziel.app/app/client/';

  function stripHash() {
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  }

  // 1) رجوع من جوجل؟ #id_token=…
  var h = location.hash || '';
  if (h.indexOf('id_token=') >= 0) {
    var m = h.match(/[#&]id_token=([^&]+)/);
    if (m) {
      var tok = decodeURIComponent(m[1]);
      stripHash();
      var box0 = document.createElement('div');
      box0.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;background:#fff;border:1px solid #d0d7de;border-radius:10px;padding:8px 10px;font:13px system-ui;direction:rtl';
      box0.textContent = 'بسجّل الدخول…';
      (document.body || document.documentElement).appendChild(box0);
      fetch('/api/login/google', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'x-requested-with': 'app' },
        body: JSON.stringify({ credential: tok, remember: true })
      }).then(function (r) { return r.text().then(function (t) { return { s: r.status, b: t }; }); })
        .then(function (o) {
          if (o.s === 200) { box0.textContent = 'تم الدخول ✔'; setTimeout(function () { location.reload(); }, 500); }
          else { box0.textContent = 'السيرفر رد ' + o.s + ': ' + o.b.slice(0, 200); box0.style.color = '#b00'; }
        }).catch(function (e) { box0.textContent = 'فشل: ' + e.message; });
      return;
    }
  }

  // 2) الزرار
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;background:#fff;border:1px solid #d0d7de;border-radius:10px;padding:8px 10px;font:13px system-ui,sans-serif;direction:rtl;box-shadow:0 2px 10px rgba(0,0,0,.15)';
  var a = document.createElement('a');
  a.href = 'https://accounts.google.com/o/oauth2/v2/auth'
    + '?client_id=' + encodeURIComponent(CLIENT_ID)
    + '&redirect_uri=' + encodeURIComponent(REDIRECT)
    + '&response_type=id_token'
    + '&scope=' + encodeURIComponent('openid email profile')
    + '&nonce=' + Math.random().toString(36).slice(2)
    + '&prompt=select_account';
  a.textContent = 'الدخول بحساب جوجل (تيست)';
  a.style.cssText = 'display:inline-block;padding:8px 14px;border:1px solid #dadce0;border-radius:6px;color:#3c4043;text-decoration:none;font-weight:600';
  box.appendChild(a);
  function mount() { document.body.appendChild(box); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  fetch('/api/me', { credentials: 'same-origin' }).then(function (r) { if (r.ok) box.style.display = 'none'; }).catch(function () {});
})();
