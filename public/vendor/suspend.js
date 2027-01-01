/* شاشة إيقاف المزود — VENDOR-SUSPEND-UI
   مسارات موجودة: GET /api/vendor-admin/suspensions/check?party= · GET /api/vendor-admin/suspensions
                  POST /api/vendor-admin/suspensions { party, reason } · POST /suspensions/lift { party, reason } */
(function () {
  'use strict';
  var list = document.getElementById('list'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function call(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { } return { status: r.status, ok: r.ok, body: j }; }); });
  }
  function val(id) { return String(document.getElementById(id).value || '').trim(); }

  function render(state) {
    list.textContent = '';
    var r = el('div', 'vrow'); r.setAttribute('data-state', state.suspended ? 'suspended' : 'active');
    r.appendChild(el('span', 'vstate ' + (state.suspended ? 'exp' : 'ok'), state.suspended ? 'موقوف' : 'شغال'));
    r.appendChild(el('span', null, state.party || ''));
    if (state.reason) r.appendChild(el('span', 'vmeta', state.reason));
    list.appendChild(r);
  }

  function check() {
    var p = val('party');
    if (!p) { say('اكتب كود المزود.', 'err'); return; }
    return call('GET', '/api/vendor-admin/suspensions/check?party=' + encodeURIComponent(p)).then(function (r) {
      if (!r.ok) { say(r.body.error || 'تعذر قراءة الحالة.', 'err'); return; }
      say(''); render(r.body);
    });
  }

  function suspend() {
    var p = val('party'), reason = val('reason');
    if (!p) { say('اكتب كود المزود.', 'err'); return; }
    if (reason.length < 5) { say('سبب الإيقاف إلزامي (٥ حروف على الأقل).', 'err'); return; }
    return call('POST', '/api/vendor-admin/suspensions', { party: p, reason: reason }).then(function (r) {
      if (r.status === 403) { say('الإيقاف للإدارة فقط.', 'err'); return; }
      if (!r.ok) { say(r.body.error || 'تعذر الإيقاف.', 'err'); return; }
      say('تم إيقاف ' + p + '.', 'ok'); check();
    });
  }

  function lift() {
    var p = val('party'), reason = val('reason');
    if (!p) { say('اكتب كود المزود.', 'err'); return; }
    return call('POST', '/api/vendor-admin/suspensions/lift', { party: p, reason: reason }).then(function (r) {
      if (r.status === 403) { say('إعادة التشغيل للإدارة فقط.', 'err'); return; }
      if (!r.ok) { say(r.body.error || 'تعذر إعادة التشغيل.', 'err'); return; }
      say('تمت إعادة تشغيل ' + p + '.', 'ok'); check();
    });
  }
  document.getElementById('check').addEventListener('click', check);
  document.getElementById('suspend').addEventListener('click', suspend);
  document.getElementById('lift').addEventListener('click', lift);
  window.__vendorSuspend = { check: check, suspend: suspend, lift: lift };
})();
