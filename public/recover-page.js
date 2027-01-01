// UI-026: اتشال من recover.html لأن CSP (script-src 'self') بيمنع الـinline.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  function show(el, cls, text) { el.className = 'msg ' + cls; el.textContent = text; }
  function fmtWhen(iso) {
    try {
      var d = new Date(iso); if (isNaN(d.getTime())) return String(iso);
      return d.toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return String(iso); }
  }
  function post(url, body) {
    return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; }); });
  }
  $('btn1').addEventListener('click', function () {
    var code = ($('code1').value || '').trim(); var m = $('m1');
    if (!code) { show(m, 'err', 'اكتب كود الاسترجاع.'); return; }
    $('btn1').disabled = true;
    post('/api/owner-recovery/start', { code: code }).then(function (r) {
      $('btn1').disabled = false;
      if (r.body && r.body.ok) {
        show(m, 'ok', 'اتسجل طلب الاسترجاع رقم ' + r.body.request + '.\nهيتفعّل في: ' + fmtWhen(r.body.activate_at) + ' (بتوقيتك)' + '\nافتح الخطوة ٢ وقتها — محتاج كود تاني وكلمة سر جديدة.');
        $('step2').classList.remove('hidden'); $('req').value = r.body.request;
      } else { show(m, 'err', (r.body && (r.body.error || r.body.error_ar)) || 'الكود غير صحيح أو مستخدم قبل كده.'); }
    }).catch(function () { $('btn1').disabled = false; show($('m1'), 'err', 'مفيش اتصال بالسيرفر. جرّب تاني.'); });
  });
  $('btn2').addEventListener('click', function () {
    var m = $('m2'); var body = { request: Number($('req').value || 0), code: ($('code2').value || '').trim(), password: $('pw').value || '' };
    if (!(body.request > 0)) { show(m, 'err', 'اكتب رقم الطلب.'); return; }
    if (body.password.length < 16) { show(m, 'err', 'كلمة السر ١٦ حرف على الأقل.'); return; }
    $('btn2').disabled = true;
    post('/api/owner-recovery/finish', body).then(function (r) {
      $('btn2').disabled = false;
      if (r.body && r.body.ok) { show(m, 'ok', 'تم. كلمة سر حساب المالك اتغيرت وكل الجلسات اتقفلت. ادخل بكلمة السر الجديدة.'); $('pw').value = ''; }
      else { show(m, 'err', (r.body && (r.body.error || r.body.error_ar)) || 'مش قادر أفعّل الطلب ده.'); }
    }).catch(function () { $('btn2').disabled = false; show(m, 'err', 'مفيش اتصال بالسيرفر. جرّب تاني.'); });
  });
})();
