
/* بند «النهاردة» (١٨ ديسمبر ٢٠٢٦): يوم القاهرة في الواجهة بدل UTC */
if (typeof window !== 'undefined' && !window.dzToday) window.dzToday = function (when) { var d = when ? new Date(when) : new Date(); try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10); } };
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
   twofa.js — شاشة التحقق بخطوتين (عربي RTL، نفس نظام التصميم)
   تبويبين: «التحقق بتاعي» لكل مستخدم، و«إدارة التحقق» لمدير النظام.
   بدون أي مكتبات خارجية. بيستخدم /api/twofa/me و /api/2fa (الإعداد) و /api/twofa-admin/*.
   ========================================================================== */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var el = function (tag, attrs, html) { var n = document.createElement(tag); if (attrs) for (var k in attrs) { if (k === 'class') n.className = attrs[k]; else if (k === 'html') n.innerHTML = attrs[k]; else n.setAttribute(k, attrs[k]); } if (html != null) n.innerHTML = html; return n; };
  // UI-278: dd/mm/yyyy بأرقام لاتينية باصفار — ممنوع MM/DD/YYYY (قرار ٢٠ ديسمبر ٢٠٢٦)
  var dmy = function (v) { var d = v instanceof Date ? v : new Date(String(v).replace(' ', 'T')); if (isNaN(d.getTime())) return String(v == null ? '' : v); var p = function (n) { return (n < 10 ? '0' : '') + n; }; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var S = { me: null, admin: null, setup: null, filter: 'all', tab: 'me' };

  function toast(msg, bad) {
    var t = $('#toast div'); t.textContent = msg; t.style.background = bad ? '#b3261e' : ''; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }

  function api(path, opt) {
    opt = opt || {};
    var o = { method: opt.method || 'GET', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'x-requested-with': 'app' } };
    if (opt.body) o.body = JSON.stringify(opt.body);
    return fetch('/api/' + path, o).then(function (r) {
      if (r.status === 401) { location.href = '/staff/'; throw new Error('انتهت الجلسة'); }
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(dzErrOf(j) || ('خطأ ' + r.status)); e.data = j; e.status = r.status; throw e; }
        return j;
      });
    });
  }

  // ---------- نافذة تأكيد (كلمة المرور / السبب / الكود) ----------
  function ask(o) {
    return new Promise(function (resolve) {
      $('#mTitle').textContent = o.title || 'تأكيد الإجراء';
      $('#mDesc').innerHTML = o.desc || '';
      $('#mPwWrap').hidden = !o.password;
      $('#mReasonWrap').hidden = !o.reason;
      $('#mCodeWrap').hidden = !o.code;
      $('#mNewCodeWrap').hidden = !o.newcode;
      $('#mPw').value = ''; $('#mReason').value = ''; $('#mCode').value = ''; if ($('#mNewCode')) $('#mNewCode').value = '';
      $('#mErr').textContent = '';
      $('#mOk').textContent = o.ok || 'تأكيد';
      $('#mOk').className = 'btn' + (o.danger ? ' danger' : '');
      $('#modalBg').classList.add('on');
      var done = function (v) { $('#modalBg').classList.remove('on'); $('#mOk').onclick = null; $('#mCancel').onclick = null; resolve(v); };
      $('#mCancel').onclick = function () { done(null); };
      $('#mOk').onclick = function () {
        var v = { account_password: $('#mPw').value, reason: $('#mReason').value.trim(), code: $('#mCode').value.trim(), newcode: ($('#mNewCode') || {}).value || '' };
        if (o.password && !v.account_password) { $('#mErr').textContent = 'اكتب كلمة مرورك'; return; }
        if (o.reason && !v.reason) { $('#mErr').textContent = 'اكتب سبب الإجراء'; return; }
        done(v);
      };
      setTimeout(function () { ($('#mPwWrap').hidden ? ($('#mReasonWrap').hidden ? ($('#mCodeWrap').hidden ? $('#mNewCode') : $('#mCode')) : $('#mReason')) : $('#mPw')).focus(); }, 50);
    });
  }

  function codesBox(codes, title) {
    var wrap = el('div', { class: 'tf-card' });
    wrap.appendChild(el('h2', {}, esc(title || 'أكواد الطوارئ — تظهر مرة واحدة بس')));
    wrap.appendChild(el('div', { class: 'tf-warn', html: 'هذه الأكواد بديل إن لم يكن الموبايل معك. <b>لن تظهر مرة أخرى</b> — نزّلها أو انسخها وضعها في مكان آمن (الخزنة). كل كود يعمل مرة واحدة.' }));
    var g = el('div', { class: 'tf-codes' });
    codes.forEach(function (c) { g.appendChild(el('code', {}, esc(c))); });
    wrap.appendChild(g);
    var row = el('div', { class: 'tf-row' });
    var bCopy = el('button', { class: 'btn ghost sm' }, 'نسخ الكل');
    bCopy.onclick = function () { navigator.clipboard.writeText(codes.join('\n')).then(function () { toast('اتنسخت'); }, function () { toast('النسخ غير متاح — انسخها يدويًا', true); }); };
    var bDl = el('button', { class: 'btn ghost sm' }, 'تنزيل ملف');
    bDl.onclick = function () {
      var name = (S.me && S.me.username ? S.me.username : 'user') + '-2fa-recovery.txt';
      var txt = 'أكواد الطوارئ للتحقق بخطوتين — ' + name + '\nكل كود بيشتغل مرة واحدة. التاريخ: ' + dzToday() + '\n\n' + codes.join('\n') + '\n';
      var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' })); a.download = name; a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
    };
    row.appendChild(bCopy); row.appendChild(bDl);
    wrap.appendChild(row);
    return wrap;
  }

  // ================= تبويب: التحقق بتاعي =================
  function badge(me) {
    if (me.review) return '<span class="tf-badge tf-rev">حساب تجريبي — كود ثابت</span>';
    if (me.enabled) return '<span class="tf-badge tf-on">مفعّل</span>';
    if (me.enforced) return '<span class="tf-badge tf-off">إجباري — يجب تفعيله الآن</span>';
    if (me.class === 'mandatory') return '<span class="tf-badge tf-wait">إجباري' + (me.grace_until ? ' — لحد ' + esc(me.grace_until) : '') + '</span>';
    if (me.class === 'optional') return '<span class="tf-badge tf-opt">اختياري</span>';
    return '<span class="tf-badge tf-opt">معفي</span>';
  }

  function renderMe() {
    var me = S.me, box = $('#viewMe'); box.innerHTML = '';
    var card = el('div', { class: 'tf-card' });
    card.appendChild(el('h2', {}, 'حالة حسابك'));
    var line = el('div', { class: 'tf-row' });
    line.innerHTML = badge(me) + ' <span class="tf-muted">' + esc(me.name || me.username) + ' — ' + esc(me.role_name || me.role) + '</span>';
    card.appendChild(line);
    if (me.class === 'mandatory' && !me.enabled && !me.review) {
      card.appendChild(el('div', { class: 'tf-warn', html: 'التحقق بخطوتين <b>إجباري</b> على حسابات الموظفين والإدارة. ' + (me.enforced ? 'لازم تفعّله قبل ما تقدر تستخدم النظام.' : 'فعّله قبل ' + esc(me.grace_until || 'الميعاد المحدد') + ' وإلا هيتقفل عليك النظام لحد ما تفعّله.') }));
    }
    if (me.class === 'optional' && !me.enabled) {
      card.appendChild(el('div', { class: 'tf-muted', html: 'التحقق بخطوتين <b>اختياري</b> لحسابك. لو فعّلته بيأمّن حسابك أكتر — وممكن تقفله في أي وقت.' }));
    }
    if (me.enabled) {
      var info = el('div', { class: 'tf-muted', style: 'margin-top:8px' });
      info.innerHTML = 'آخر استخدام: ' + esc(me.last_used_at ? new Date(me.last_used_at).toLocaleString(dzLoc()) : '—')
        + ' &nbsp;·&nbsp; أكواد طوارئ متبقية: <b>' + (me.recovery_left || 0) + '</b> من 10';
      card.appendChild(info);
      // 2026-12-22: تنبيه (مش إجبار) للأكواد القديمة — يختفي لما العدد يبقى صفر
      if ((me.recovery_legacy || 0) > 0) {
        var lg = el('div', { class: 'tf-warn', style: 'margin-top:8px' });
        lg.innerHTML = 'عندك <b>' + me.recovery_legacy + '</b> كود بصيغة قديمة' + (me.recovery_legacy_deadline ? ' (صلاحيتها لحد ' + esc(String(me.recovery_legacy_deadline).slice(0, 10)) + ')' : '') + '. ولّد مجموعة جديدة من «تجديد أكواد الطوارئ» عشان يفضل معاك أكواد صالحة — القديم بيتشال أول ما تستخدمه.';
        card.appendChild(lg);
      }
    }
    var acts = el('div', { class: 'tf-row', style: 'margin-top:12px' });
    if (!me.enabled) {
      var b1 = el('button', { class: 'btn' }, 'ابدأ التفعيل');
      b1.onclick = startSetup;
      acts.appendChild(b1);
    } else {
      var b2 = el('button', { class: 'btn ghost' }, 'تجديد أكواد الطوارئ');
      b2.onclick = regenSelf;
      acts.appendChild(b2);
      var b4 = el('button', { class: 'btn' }, 'أكواد الاسترجاع (١٠)');
      b4.onclick = genRecovery;
      acts.appendChild(b4);
      if (S.me.can_self_disable) {
        var b3 = el('button', { class: 'btn danger' }, 'إيقاف التحقق');
        b3.onclick = disableSelf;
        acts.appendChild(b3);
      } else {
        acts.appendChild(el('span', { class: 'tf-muted' }, 'الإيقاف غير متاح لحسابك (إجباري) — مدير النظام فقط يستطيع إعادة الضبط.'));
      }
    }
    card.appendChild(acts);
    box.appendChild(card);
    if (S.setup) box.appendChild(S.setup);
  }

  function startSetup() {
    api('2fa/setup', { method: 'POST' }).then(function (r) {
      var card = el('div', { class: 'tf-card' });
      card.appendChild(el('h2', {}, '١) امسح الكود بتطبيق المصادقة'));
      var qr = el('div', { class: 'tf-qr' });
      var box = el('div', { class: 'box' });
      // رابط مختصر للتطبيق: اسم الشركة العربي بيطوّل الـURI لدرجة إن الـQR يحتاج إصدار أكبر، فبنستخدم اسم قصير.
      var uri = r.uri;
      try { uri = 'otpauth://totp/' + encodeURIComponent('Diziel') + ':' + encodeURIComponent((S.me && S.me.username) || '') + '?secret=' + r.secret + '&issuer=' + encodeURIComponent('Diziel'); } catch (e) {}
      try { box.innerHTML = window.DZQR ? DZQR.svg(uri, { size: 210, quiet: 3 }) : ''; }
      catch (e) { box.innerHTML = '<div style="padding:10px;font-size:12px;color:#8E241B;max-width:210px">تعذّر رسم الـQR — استخدم المفتاح اليدوي الذي بجانبه.</div>'; }
      qr.appendChild(box);
      var side = el('div', { style: 'flex:1;min-width:220px' });
      side.appendChild(el('div', { class: 'tf-muted', html: 'إن لم يعمل الماسح، فاكتب هذا المفتاح يدويًا في التطبيق (اختيار «إدخال مفتاح يدوي»):' }));
      side.appendChild(el('div', { class: 'tf-secret', style: 'margin:8px 0' }, esc(r.secret)));
      side.appendChild(el('div', { class: 'tf-muted', html: 'النوع: وقت مبني على TOTP · 6 أرقام · كل 30 ثانية' }));
      qr.appendChild(side);
      card.appendChild(qr);
      card.appendChild(el('h2', { style: 'margin-top:6px' }, '٢) اكتب الكود الذي ظهر في التطبيق'));
      var row = el('div', { class: 'tf-row' });
      var inp = el('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '123456', style: 'max-width:160px;direction:ltr;text-align:center;font-size:18px;letter-spacing:4px' });
      var btn = el('button', { class: 'btn' }, 'تفعيل');
      var err = el('div', { class: 'tf-err' });
      btn.onclick = function () {
        err.textContent = '';
        if (!/^\d{6}$/.test(inp.value.trim())) { err.textContent = 'اكتب الـ6 أرقام'; return; }
        btn.disabled = true;
        api('2fa/enable', { method: 'POST', body: { code: inp.value.trim() } }).then(function (res) {
          S.setup = null;
          showCodesOnce(res.recovery, 'أكواد الطوارئ بتاعتك');
          toast('تم تفعيل التحقق بخطوتين');
          loadMe();
        }).catch(function (e) { err.textContent = e.message; btn.disabled = false; });
      };
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') btn.click(); });
      row.appendChild(inp); row.appendChild(btn);
      card.appendChild(row); card.appendChild(err);
      S.setup = card; renderMe(); inp.focus();
    }).catch(function (e) { toast(e.message, true); });
  }

  // أكواد الاسترجاع الجديدة (١٠) — توليد بكود التطبيق الحالي، وتنزيل الملف (قرار محمد عبر Main 2026-12-11)
  function genRecovery() {
    ask({ title: 'توليد أكواد الاسترجاع', desc: 'اكتب كود التطبيق الحالي. هيتولّد ١٠ أكواد لمرة واحدة، وأي أكواد قديمة غير مستخدمة هتبطل.', code: true }, async function (v) {
      try {
        var r = await fetch('/api/recovery/generate', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, credentials: 'same-origin', body: JSON.stringify({ code: String((v && v.code) || '').trim() }) });
        if (!r.ok) { var j = {}; try { j = await r.json(); } catch (e) {} toast(dzErrOf(j) || 'تعذر التوليد', true); return; }
        var txt = await r.text();
        var codes = txt.split(/\r?\n/).filter(function (x) { return /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(x.trim()); });
        if (!codes.length) { toast('الملف رجع فاضي — جرّب تاني', true); return; }
        var box = codesBox(codes, 'أكواد الاسترجاع — تظهر مرة واحدة بس');
        var host = $('#viewMe'); if (host) host.insertBefore(box, host.firstChild);
        toast('اتولّدت ' + codes.length + ' أكواد — نزّل الملف');
      } catch (e) { toast('تعذر الاتصال بالسيرفر', true); }
    });
  }

  function showCodesOnce(codes, title) {
    S.setup = codesBox(codes, title);
    renderMe();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function regenSelf() {
    ask({ title: 'تجديد أكواد الطوارئ', desc: 'الأكواد القديمة هتبطل كلها. اكتب كود من التطبيق أو كلمة مرورك.', code: true, password: false, ok: 'جدّد' })
      .then(function (v) {
        if (!v) return;
        api('twofa/me/recovery', { method: 'POST', body: { code: v.code, password: v.account_password } })
          .then(function (r) { showCodesOnce(r.recovery, 'أكواد الطوارئ الجديدة'); toast('اتجددت'); loadMe(); })
          .catch(function (e) { toast(e.message, true); });
      });
  }

  function disableSelf() {
    ask({ title: 'إيقاف التحقق بخطوتين', desc: 'اكتب كلمة مرورك وكود من التطبيق (أو كود طوارئ).', password: true, code: true, ok: 'إيقاف', danger: true })
      .then(function (v) {
        if (!v) return;
        api('2fa/disable', { method: 'POST', body: { password: v.account_password, code: v.code } })
          .then(function () { toast('اتوقف التحقق على حسابك'); loadMe(); })
          .catch(function (e) { toast(e.message, true); });
      });
  }

  function loadMe() {
    return api('twofa/me').then(function (r) {
      S.me = r.me; S.me.can_self_disable = r.can_self_disable;
      $('#tabAdmin').hidden = !(S.me.role === 'admin' || S.me.is_owner);
      renderMe();
      return S.me;
    }).catch(function (e) {
      $('#viewMe').innerHTML = '<div class="tf-card"><div class="tf-err">' + esc(e.message) + '</div></div>';
    });
  }

  // ================= تبويب: إدارة التحقق =================
  var STATE_AR = { on: ['مفعّل', 'tf-on'], off: ['مقفول', 'tf-off'], overdue: ['متأخر — إجباري', 'tf-off'], waiting: ['مستني المهلة', 'tf-wait'], review: ['حساب تجريبي', 'tf-rev'], optional_off: ['اختياري — مفعّلش', 'tf-opt'], exempt: ['معفي', 'tf-opt'] };

  function renderAdmin() {
    var d = S.admin, box = $('#viewAdmin'); box.innerHTML = '';
    var s = d.summary;

    var k = el('div', { class: 'tf-kpi' });
    [['إجمالي الحسابات', s.total], ['مفعّل', s.enabled], ['إجباري عليهم', s.mandatory], ['ناقص (إجباري)', s.mandatory_missing], ['متأخر', s.overdue], ['اختياري', s.optional], ['حسابات تجريبية', s.review]].forEach(function (p) {
      var c = el('div', { class: 'card' });
      c.appendChild(el('div', { class: 'n' }, String(p[1])));
      c.appendChild(el('div', { class: 'l' }, p[0]));
      k.appendChild(c);
    });
    box.appendChild(k);

    // --- بطاقة القاعدة ---
    var pc = el('div', { class: 'tf-card' });
    pc.appendChild(el('h2', {}, 'القاعدة: مين التحقق إجباري عليه'));
    pc.appendChild(el('div', { class: 'tf-note', html: 'الموظفين والإدارة: <b>إجباري</b>. السواقين ومؤدي الخدمات والمناديب: <b>اختياري</b> (يقدروا يفعّلوه لو حبوا). المتقدمين: معفيين. تقدر تغيّر تصنيف أي دور من هنا والقاعدة بتتطبق فورًا على كل الحسابات.' }));
    var roles = el('div', { class: 'tf-rolelist' });
    var allRoles = d.all_roles.filter(function (r) { return r !== 'applicant'; });
    allRoles.forEach(function (r) {
      var on = d.policy.mandatory.indexOf(r) >= 0, opt = d.policy.optional.indexOf(r) >= 0;
      var b = el('button', { class: 'tf-role' + (on ? ' on' : opt ? ' on opt' : '') }, (d.roles[r] || r) + (on ? ' — إجباري' : opt ? ' — اختياري' : ' — معفي'));
      b.title = r;
      b.onclick = function () {
        // دورة: إجباري ← اختياري ← معفي ← إجباري
        var mand = d.policy.mandatory.slice(), op = d.policy.optional.slice();
        if (on) { mand = mand.filter(function (x) { return x !== r; }); op.push(r); }
        else if (opt) { op = op.filter(function (x) { return x !== r; }); }
        else { mand.push(r); op = op.filter(function (x) { return x !== r; }); }
        savePolicy({ mandatory_roles: mand, optional_roles: op });
      };
      roles.appendChild(b);
    });
    pc.appendChild(roles);

    var row = el('div', { class: 'tf-row' });
    var mSel = el('select', { style: 'max-width:260px' });
    [['now', 'إجباري من أول دخول'], ['grace', 'بعد مهلة أيام من أول فتح'], ['deadline', 'من تاريخ محدد']].forEach(function (o) { var op = el('option', { value: o[0] }, o[1]); if (d.policy.mode === o[0]) op.selected = true; mSel.appendChild(op); });
    var gInp = el('input', { type: 'number', min: '0', max: '90', value: String(d.policy.grace_days), style: 'max-width:90px' });
    var dInp = el('input', { type: 'date', value: d.policy.deadline, style: 'max-width:170px' });
    row.appendChild(el('span', { class: 'tf-muted' }, 'وضع الإجبار:')); row.appendChild(mSel);
    row.appendChild(el('span', { class: 'tf-muted' }, 'مهلة (أيام):')); row.appendChild(gInp);
    row.appendChild(el('span', { class: 'tf-muted' }, 'التاريخ:')); row.appendChild(dInp);
    pc.appendChild(row);
    var row2 = el('div', { class: 'tf-row', style: 'margin-top:10px' });
    var bSave = el('button', { class: 'btn' }, 'حفظ القاعدة');
    bSave.onclick = function () { savePolicy({ mode: mSel.value, grace_days: +gInp.value, deadline: dInp.value }); };
    row2.appendChild(bSave);
    if (s.admins_without && s.admins_without.length) row2.appendChild(el('span', { class: 'tf-badge tf-off' }, 'مديرين من غير تحقق: ' + s.admins_without.join('، ')));
    pc.appendChild(row2);
    box.appendChild(pc);

    // --- كود المراجعة الثابت ---
    var rc = el('div', { class: 'tf-card' });
    rc.appendChild(el('h2', {}, 'كود المراجعة الثابت (الحسابات التجريبية)'));
    rc.appendChild(el('div', { class: 'tf-note', html: d.policy.review_code
      ? 'متسجل حاليًا — الحسابات التجريبية بتدخل بكود ثابت واحد بدل تطبيق المصادقة.'
      : 'غير مسجل — الحسابات التجريبية تدخل بكلمة المرور فقط. وإن أردت كودًا ثابتًا للمراجعة، فسجّله هنا.' }));
    var rr = el('div', { class: 'tf-row', style: 'margin-top:8px' });
    var bSet = el('button', { class: 'btn ghost' }, d.policy.review_code ? 'تغيير الكود الثابت' : 'تعيين كود ثابت');
    bSet.onclick = function () {
      ask({ title: 'كود المراجعة الثابت', desc: 'من 6 لـ32 حرف/رقم إنجليزي. بيتحفظ مشفّر ومش بيظهر تاني في أي شاشة.', password: true, newcode: true, ok: 'حفظ' })
        .then(function (v) { if (!v) return; api('twofa-admin/review-code', { method: 'POST', body: { account_password: v.account_password, code: v.newcode } }).then(function () { toast('اتحفظ'); loadAdmin(); }).catch(function (e) { toast(e.message, true); }); });
    };
    rr.appendChild(bSet);
    if (d.policy.review_code) {
      var bClr = el('button', { class: 'btn danger sm' }, 'مسح الكود');
      bClr.onclick = function () {
        ask({ title: 'مسح كود المراجعة', desc: 'بعد المسح الحسابات التجريبية بتدخل بكلمة المرور بس.', password: true, ok: 'امسح', danger: true })
          .then(function (v) { if (!v) return; api('twofa-admin/review-code', { method: 'POST', body: { account_password: v.account_password, code: '' } }).then(function () { toast('اتمسح'); loadAdmin(); }).catch(function (e) { toast(e.message, true); }); });
      };
      rr.appendChild(bClr);
    }
    rc.appendChild(rr);
    box.appendChild(rc);

    // --- جدول المستخدمين ---
    var tc = el('div', { class: 'tf-card' });
    tc.appendChild(el('h2', {}, 'حسابات المستخدمين'));
    var f = el('div', { class: 'tf-filter' });
    [['all', 'الكل'], ['missing', 'ناقص إجباري'], ['on', 'مفعّل'], ['review', 'حسابات تجريبية'], ['optional', 'سواقين ومؤدي خدمة']].forEach(function (x) {
      var b = el('button', { class: 'chip' + (S.filter === x[0] ? ' on' : '') }, x[1]);
      b.onclick = function () { S.filter = x[0]; renderAdmin(); };
      f.appendChild(b);
    });
    tc.appendChild(f);

    var list = d.users.filter(function (u) {
      if (S.filter === 'missing') return u.class === 'mandatory' && !u.enabled && !u.review;
      if (S.filter === 'on') return u.enabled;
      if (S.filter === 'review') return u.review;
      if (S.filter === 'optional') return u.class === 'optional';
      return true;
    });
    var tbl = el('div', { class: 'tbl' });
    var html = '<table class="tf-tbl"><thead><tr><th>المستخدم</th><th>الاسم</th><th>الدور</th><th>النوع</th><th>الحالة</th><th>آخر استخدام</th><th>طوارئ</th><th>إجراءات</th></tr></thead><tbody>';
    list.forEach(function (u) {
      var st = STATE_AR[u.state] || ['—', 'tf-opt'];
      html += '<tr><td dir="ltr" style="text-align:right">' + esc(u.username) + (u.is_owner ? ' <span class="tf-badge tf-rev">مالك</span>' : '') + '</td>'
        + '<td>' + esc(u.name) + '</td><td>' + esc(u.role_name) + '</td>'
        + '<td><span class="tf-badge ' + (u.class === 'mandatory' ? 'tf-off' : 'tf-opt') + '">' + esc(u.class_name) + '</span></td>'
        + '<td><span class="tf-badge ' + st[1] + '">' + st[0] + '</span>' + (!u.enabled && u.grace_until ? '<div class="tf-muted" style="font-size:12px">لحد ' + esc(u.grace_until) + '</div>' : '') + (u.login_code_exempt ? '<div class="tf-badge tf-opt" style="margin-top:4px">معفي من كود الدخول</div><div class="tf-muted" style="font-size:12px">' + esc(u.login_code_exempt_reason || 'بدون سبب مسجل') + (u.login_code_exempt_at ? ' — ' + esc(String(u.login_code_exempt_at).slice(0, 10)) : '') + '</div>' : '') + '</td>'
        + '<td class="tf-muted">' + esc(u.last_used_at ? dmy(u.last_used_at) : '—') + '</td>'
        + '<td>' + (u.enabled ? (u.recovery_left + '/8') : '—') + '</td><td class="acts" data-id="' + u.id + '"></td></tr>';
    });
    html += '</tbody></table>';
    tbl.innerHTML = html;
    // الأزرار تُضاف بالـDOM (لا في النص) حتى لا يكون هناك أي حقن
    list.forEach(function (u) {
      var cell = tbl.querySelector('td.acts[data-id="' + u.id + '"]'); if (!cell) return;
      if (u.enabled) {
        cell.appendChild(btnSm('تجديد الأكواد', function () {
          ask({ title: 'تجديد أكواد الطوارئ لـ ' + u.username, desc: 'الأكواد القديمة هتبطل. السبب اختياري.', password: true, reason: true, ok: 'جدّد' })
            .then(function (v) { if (!v) return; post('twofa-admin/' + u.id + '/recovery', v).then(function (r) { showAdminCodes(r.recovery, u.username); loadAdmin(); }); });
        }));
        cell.appendChild(btnSm('إيقاف', function () {
          ask({ title: 'إيقاف التحقق لـ ' + u.username, desc: 'هيتقفل التحقق على الحساب ويترجع للمهلة تاني. السبب إجباري وبيتسجل.', password: true, reason: true, ok: 'إيقاف', danger: true })
            .then(function (v) { if (!v) return; post('twofa-admin/' + u.id + '/disable', v).then(function () { toast('اتوقف'); loadAdmin(); }); });
        }, 'danger'));
      }
      if (!u.enabled && !u.is_owner && !u.review) {
        cell.appendChild(btnSm('+٧ أيام', function () {
          ask({ title: 'تمديد مهلة ' + u.username, desc: 'المهلة هتتمدد ٧ أيام' + (u.grace_until ? ' من ' + esc(u.grace_until) : ' من النهارده') + '.', password: true, ok: 'مدّد' })
            .then(function (v) { if (!v) return; post('twofa-admin/' + u.id + '/grace', v).then(function (r) { toast('المهلة بقت لحد ' + (r.grace_until || '')); loadAdmin(); }).catch(function (e) { toast(e.message, true); }); });
        }));
        cell.appendChild(btnSm('تفعيل التحقق', function () {
          ask({ title: 'تفعيل التحقق لـ ' + u.username, desc: 'السر هيظهر مرة واحدة هنا — انسخه للخزنة على طول. السبب اختياري.', password: true, reason: true, ok: 'فعّل' })
            .then(function (v) { if (!v) return; post('twofa-admin/' + u.id + '/enroll', v).then(function (r) { showEnroll(r); loadAdmin(); }).catch(function (e) { toast(e.message, true); }); });
        }, 'ghost'));
      }
      cell.appendChild(btnSm('إعادة ضبط', function () {
        ask({ title: 'إعادة ضبط تحقق ' + u.username, desc: 'للمستخدم الذي فقد الموبايل والأكواد: يُزال التحقق ويبدأ من جديد بكلمة المرور. السبب إجباري.', password: true, reason: true, ok: 'إعادة ضبط', danger: true })
          .then(function (v) { if (!v) return; post('twofa-admin/' + u.id + '/reset', v).then(function () { toast('اتعملت إعادة الضبط'); loadAdmin(); }); });
      }, 'ghost'));
      cell.appendChild(btnSm(u.review ? 'إلغاء المراجعة' : 'تعليم كتجريبي', function () {
        ask({ title: (u.review ? 'إلغاء' : 'تعليم') + ' الحساب التجريبي: ' + u.username, desc: u.review ? 'هيرجع حساب عادي ويدخل في قاعدة الإجبار.' : 'هيتعفى من الإجبار ويدخل بالكود الثابت. ممنوع ياخد دور مدير النظام.', password: true, ok: 'تأكيد' })
          .then(function (v) { if (!v) return; post('twofa-admin/' + u.id + '/review', { account_password: v.account_password, review_account: !u.review }).then(function () { toast('تم'); loadAdmin(); }); });
      }, 'ghost'));
    });
    tc.appendChild(tbl);
    box.appendChild(tc);

    // --- التدقيق ---
    var ac = el('div', { class: 'tf-card' });
    ac.appendChild(el('h2', {}, 'سجل التدقيق (عمليات التحقق)'));
    var at = el('div', { class: 'tbl', id: 'auditTbl' }, '<div class="tf-muted" style="padding:12px">جاري التحميل…</div>');
    ac.appendChild(at);
    box.appendChild(ac);
    api('twofa-admin/audit?limit=60').then(function (r) {
      if (!r.rows || !r.rows.length) { at.innerHTML = '<div class="tf-muted" style="padding:12px">لا عمليات مسجلة بعد.</div>'; return; }
      var h = '<table><thead><tr><th>الوقت</th><th>المنفّذ</th><th>العملية</th><th>الحساب</th><th>تفاصيل</th></tr></thead><tbody>';
      r.rows.forEach(function (x) { h += '<tr><td class="tf-muted">' + esc(String(x.at || '').replace('T', ' ').slice(0, 16)) + '</td><td dir="ltr">' + esc(x.user) + '</td><td>' + esc(x.action) + '</td><td dir="ltr">' + esc(x.code || '') + '</td><td class="tf-muted" style="white-space:normal">' + esc(x.detail || '') + '</td></tr>'; });
      at.innerHTML = h + '</tbody></table>';
    }).catch(function (e) { at.innerHTML = '<div class="tf-err" style="padding:12px">' + esc(e.message) + '</div>'; });
  }

  function btnSm(txt, fn, cls) { var b = el('button', { class: 'btn sm ' + (cls || '') }, txt); b.onclick = fn; return b; }

  function post(path, v) {
    return api(path, { method: 'POST', body: v }).catch(function (e) { toast(e.message, true); throw e; });
  }

  function showAdminCodes(codes, username) {
    var card = codesBox(codes, 'أكواد طوارئ ' + username + ' — سلّمها للمستخدم مرة واحدة');
    $('#viewAdmin').prepend(card);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function showEnroll(r) {
    var wrap = el('div', { class: 'tf-card' });
    wrap.appendChild(el('h2', {}, 'مفتاح التحقق لـ ' + (r.username || '') + ' — يظهر مرة واحدة'));
    wrap.appendChild(el('div', { class: 'tf-warn', html: 'أضف هذا المفتاح في تطبيق الأكواد (أو خزّنه في الخزنة) <b>قبل</b> إغلاق الشاشة. وإن ضاع، فإعادة الضبط لازمة.' }));
    var box = el('div', { class: 'tf-codes' });
    box.appendChild(el('code', {}, esc(r.secret || '')));
    wrap.appendChild(box);
    var row = el('div', { class: 'tf-row' });
    var bCopy = el('button', { class: 'btn ghost sm' }, 'نسخ المفتاح');
    bCopy.onclick = function () { navigator.clipboard.writeText(r.secret || '').then(function () { toast('اتنسخ'); }, function () { toast('النسخ غير متاح', false); }); };
    var bUri = el('button', { class: 'btn ghost sm' }, 'نسخ رابط الإضافة');
    bUri.onclick = function () { navigator.clipboard.writeText(r.uri || '').then(function () { toast('اتنسخ'); }, function () { toast('النسخ غير متاح', false); }); };
    row.appendChild(bCopy); row.appendChild(bUri);
    wrap.appendChild(row);
    $('#viewAdmin').prepend(codesBox(r.recovery || [], 'أكواد طوارئ ' + (r.username || '') + ' — سلّمها للمستخدم مرة واحدة'));
    $('#viewAdmin').prepend(wrap);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function savePolicy(patch) {
    var body = Object.assign({ mode: S.admin.policy.mode, grace_days: S.admin.policy.grace_days, deadline: S.admin.policy.deadline, mandatory_roles: S.admin.policy.mandatory, optional_roles: S.admin.policy.optional }, patch);
    ask({ title: 'حفظ قاعدة التحقق', desc: 'القاعدة بتتطبق على كل الحسابات فورًا. اكتب كلمة مرورك للتأكيد.', password: true, ok: 'حفظ' })
      .then(function (v) {
        if (!v) return;
        api('twofa-admin/policy', { method: 'PUT', body: Object.assign({ account_password: v.account_password }, body) })
          .then(function (r) { S.admin = r; renderAdmin(); toast('اتحفظت القاعدة'); })
          .catch(function (e) { toast(e.message, true); });
      });
  }

  function loadAdmin() {
    return api('twofa-admin/overview').then(function (r) { S.admin = r; renderAdmin(); })
      .catch(function (e) { $('#viewAdmin').innerHTML = '<div class="tf-card"><div class="tf-err">' + esc(e.message) + '</div></div>'; });
  }

  // ================= التبويبات والبداية =================
  $('#tabs').addEventListener('click', function (e) {
    var b = e.target.closest('.tf-tab'); if (!b) return;
    S.tab = b.getAttribute('data-tab');
    [].forEach.call(document.querySelectorAll('.tf-tab'), function (x) { x.classList.toggle('on', x === b); });
    $('#viewMe').hidden = S.tab !== 'me';
    $('#viewAdmin').hidden = S.tab !== 'admin';
    if (S.tab === 'admin' && !S.admin) loadAdmin();
  });

  loadMe().then(function (me) {
    if (me && me.enforced && !me.enabled) { toast('فعّل التحقق بخطوتين أولًا لإكمال استخدام النظام'); }
  });
})();
