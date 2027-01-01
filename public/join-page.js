// UI-026: اتشال من join.html لأن CSP (script-src 'self') بيمنع الـinline.
(function () {
  var q = new URLSearchParams(location.search);
  var code = (q.get('c') || '').trim();
  var kind = '', kindAr = '';
  var $ = function (id) { return document.getElementById(id); };
  // UI-311: أي نص جاي من السيرفر (اسم الشركة، الحملة، رسائل الخطأ، الإيميل) بيتعمله escape قبل innerHTML
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function show(el, on) { el.classList.toggle('hide', !on); }
  // UI-206 (قرار 2026-12-23): كل نص جاي من السيرفر بيتحط بـtextContent مش innerHTML —
  // الحملة واسم الشركة بييجوا من لينك الدعوة، فكان أي حد يقدر يبعت لينك بحملة فيها سكربت.
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function txt(el, s) { el.textContent = String(s == null ? '' : s); return el; }
  if (!code) { $('top').textContent = 'الرابط ناقص كود الدعوة. اطلب اللينك من اللي بعتلك.'; return; }
  fetch('/api/public/join/' + encodeURIComponent(code), { headers: { 'X-Requested-With': 'app' } })
    .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
    .then(function (x) {
      if (!x.ok) { $('top').textContent = x.j.error || 'الرابط مش صالح.'; return; }
      kind = x.j.kind; kindAr = x.j.kind_ar || '';
      $('top').classList.add('hide');
      show($('h1'), true); show($('sub'), true); show($('f'), true);
      var sub = $('sub'); sub.textContent = '';
      var co = document.createElement('b'); txt(co, x.j.company || 'ديزل');
      sub.appendChild(document.createTextNode('دعوة من '));
      sub.appendChild(co);
      if (x.j.campaign) sub.appendChild(document.createTextNode(' — ' + x.j.campaign));
      var kl = document.createElement('div');
      kl.style.marginTop = '8px';
      kl.appendChild(document.createTextNode('نوع الحساب: '));
      var kp = document.createElement('span'); kp.className = 'pill'; txt(kp, kindAr); kl.appendChild(kp);
      kl.appendChild(document.createTextNode(' '));
      var km = document.createElement('span'); km.className = 'muted'; txt(km, '(محدد من اللينك ومش بيتغير)'); kl.appendChild(km);
      sub.appendChild(kl);
      // ٢٩ ديسمبر ٢٠٢٦: كل تحقق في السيرفر لازم يقابله حقل ظاهر — وكل حقل ظاهر بيتحقق منه.
      // العميل: نوع العميل (فرد/شركة) · الوكيل: محافظة + منطقة + مجال · عدد العربيات للمورد بس.
      if (kind === 'supplier') { show($('pwbox'), false); show($('sclsbox'), true); show($('trucksbox'), true); }
      if (kind === 'client') { show($('cclsbox'), true); }
      if (kind === 'agent') { show($('agentbox'), true); }
    })
    .catch(function () { $('top').textContent = 'مش قادر أفتح الصفحة. جرّب تاني.'; });

  $('f').addEventListener('submit', function (e) {
    e.preventDefault();
    var utm = {}; ['source', 'medium', 'campaign', 'term', 'content'].forEach(function (k) { var v = (q.get('utm_' + k) || '').trim(); if (v) utm[k] = v.slice(0, 60); });
    var body = { kind: kind, invite: code, name: $('name').value.trim(), phone: $('phone').value.trim(), email: $('email').value.trim(), marketing: $('marketing').checked, accept_terms: $('terms').checked };
    if (Object.keys(utm).length) body.utm = utm;   // UJ-ADS-4: كود الحملة يوصل للتسجيل من رابط الإعلان
    if (kind !== 'supplier') body.password = $('password').value;
    else body.supplier_class = $('supplier_class').value;
    if (kind === 'client') {
      body.client_class = $('client_class').value;
      if (!body.client_class) { $('msg').innerHTML = '<div class="err">اختار نوع العميل: فرد أو شركة.</div>'; $('go').disabled = false; return; }
    }
    if (kind === 'agent') {
      var gov = $('agent_gov').value.trim(), area = $('agent_area').value.trim();
      if (!gov || !area) { $('msg').innerHTML = '<div class="err">اكتب المحافظة والمنطقة التي ستعمل فيها.</div>'; $('go').disabled = false; return; }
      body.address = gov + ' — ' + area;   // السيرفر بيقرا address للوكيل (onboard.js)
      if (!$('agent_field').value) { $('msg').innerHTML = '<div class="err">اختار مجال الوكالة.</div>'; $('go').disabled = false; return; }
      body.contact = $('agent_field').value;   // السيرفر بيقبل ٣ قيم ثابتة بس (AG.TRACKS)
    }
    if (kind === 'supplier') { var tc = parseInt($('trucks_count').value, 10); if (tc > 0) body.trucks_count = tc; }
    $('go').disabled = true; $('msg').innerHTML = '<div class="muted">جاري الإرسال…</div>';
    fetch('/api/signup', { method: 'POST', headers: { 'X-Requested-With': 'app', 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        $('go').disabled = false;
        if (!x.ok) { $('msg').innerHTML = '<div class="err">' + esc(x.j.error || 'حصلت مشكلة.') + '</div>'; return; }
        if (x.j.pending) { show($('f'), false); $('msg').innerHTML = '<div class="ok">تم استلام طلبك ✓<br>طلبك بانتظار مراجعة الإدارة. لما يتوافق عليه هيتعمل لك حساب، وهنبلّغك على إيميلك إزاي تدخل.</div>'; return; }
        if (x.j.need_email_otp || x.j.email) {
          // UI-023: خطوة كود حقيقية — من غيرها المسجّل كان بيقف هنا
          show($('f'), false);
          $('msg').innerHTML = '<div class="ok">تم إنشاء الحساب ✓<br>بعتنالك كود تحقق على ' + esc(x.j.email || 'إيميلك') + '.</div>';
          show($('otp'), true);
          try { $('otpcode').focus(); } catch (e) {}
          var uname = body.username || body.phone || '', pw = body.password || '', em = x.j.email || body.email || '';
          $('otpgo').onclick = function () {
            var v = String($('otpcode').value || '').replace(/\D/g, '');
            if (v.length !== 6) { $('otpmsg').innerHTML = '<div class="err">الكود ٦ أرقام.</div>'; return; }
            $('otpgo').disabled = true;
            fetch('/api/login', { method: 'POST', headers: { 'X-Requested-With': 'app', 'Content-Type': 'application/json' }, body: JSON.stringify({ username: uname, password: pw, otp: v, remember: 1 }) })
              .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
              .then(function (y) {
                $('otpgo').disabled = false;
                if (!y.ok) { $('otpmsg').innerHTML = '<div class="err">' + esc(y.j.error || 'الكود مش صح.') + '</div>'; return; }
                show($('otp'), false);
                $('msg').innerHTML = '<div class="ok">تم تأكيد حسابك ✓<br>تقدر تدخل دلوقتي من <a href="/staff/">صفحة الدخول</a>.</div>';
              })
              .catch(function () { $('otpgo').disabled = false; $('otpmsg').innerHTML = '<div class="err">مش قادر أوصل للسيرفر. جرّب تاني.</div>'; });
          };
          $('otpresend').onclick = function () {
            fetch('/api/signup/resend', { method: 'POST', headers: { 'X-Requested-With': 'app', 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: uname, email: em }) })
              .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
              .then(function (z) { $('otpmsg').innerHTML = z.ok ? '<div class="ok">أُرسل كود جديد.</div>' : '<div class="err">' + esc(z.j.error || 'تعذّر الإرسال.') + '</div>'; })
              .catch(function () { $('otpmsg').innerHTML = '<div class="err">مش قادر أوصل للسيرفر.</div>'; });
          };
          return;
        }
        show($('f'), false);
        $('msg').innerHTML = '<div class="ok">تم إنشاء الحساب ✓</div>';
      })
      .catch(function () { $('go').disabled = false; $('msg').innerHTML = '<div class="err">مش قادر أوصل للسيرفر. جرّب تاني.</div>'; });
  });
})();
