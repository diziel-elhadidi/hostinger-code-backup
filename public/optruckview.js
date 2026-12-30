/* ==========================================================================
   optruckview.js — شاشة «تغيير العربية / إلغاء النقلة» (#/optruck)
   UJ-TRUCK-16 — البيانات: /api/optruck/* (الموديول optruck.js).
   التركيب: <script> في index.html + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageOptruck) return;
  var CODE = '';
  function css() {
    if (document.getElementById('otk-css')) return;
    var s = document.createElement('style'); s.id = 'otk-css';
    s.textContent = [
      '.otk-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:10px 0}',
      '.otk-c{background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
      '.otk-c .l{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.otk-c .n{font-size:20px;font-weight:800}',
      '.otk-msg{color:#b3261e;font-size:12.5px;min-height:16px}',
      '.otk-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.otk-in{padding:8px 10px;border:1px solid var(--line);border-radius:8px;font-family:inherit;font-size:13.5px}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function fmtD(v) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(v || '')); return m ? (m[3] + '/' + m[2] + '/' + m[1]) : (v || '—'); }
  // UI-086 (قرار 2026-12-23): الرسوم كانت رقم من غير عملة
  var money = function (v) { return v == null ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 }) + ' ج.م'; };

  window.pageOptruck = async function (main) {
    css();
    var code = h('input', { class: 'otk-in', type: 'text', dir: 'ltr', placeholder: 'كود النقلة', value: CODE });
    var go = h('button', { class: 'btn', style: 'background:#B8892B;color:#fff;border:0;border-radius:9px;padding:8px 14px;font-weight:700;cursor:pointer' }, 'اعرض');
    var msg = h('div', { class: 'otk-msg' });
    var body = h('div', {});
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'تغيير العربية أو إلغاء النقلة'), h('span', { class: 'sp' })),
      h('div', { class: 'panel' }, h('div', { class: 'otk-row' }, code, go), msg), body);
    go.onclick = function () { CODE = code.value.trim(); if (CODE) window.pageOptruck(main); };
    code.onkeydown = function (e) { if (e.key === 'Enter') go.click(); };
    if (!CODE) { body.append(h('p', { class: 'muted' }, 'اكتب كود النقلة عشان تشوف العربية والرسوم المتوقعة للإلغاء قبل أي تعديل.')); return; }
    try { await draw(body, main); } catch (e) { msg.textContent = e.message; }
  };

  async function draw(body, main) {
    var d = await api('optruck/' + encodeURIComponent(CODE));
    var msg = h('div', { class: 'otk-msg' });
    body.replaceChildren();
    body.append(h('div', { class: 'otk-grid' },
      h('div', { class: 'otk-c' }, h('div', { class: 'l' }, 'الحالة'), h('div', { class: 'n', style: 'font-size:16px' }, d.status)),
      h('div', { class: 'otk-c' }, h('div', { class: 'l' }, 'العربية الحالية'), h('div', { class: 'n', style: 'font-size:16px', dir: 'ltr' }, d.truck || '—')),
      h('div', { class: 'otk-c' }, h('div', { class: 'l' }, 'رسوم الإلغاء المتوقعة'), h('div', { class: 'n' }, money(d.cancel_fee)), h('div', { class: 'l', style: 'font-weight:400' }, d.cancel_basis)),
      h('div', { class: 'otk-c ' + (d.settled ? 'bad' : 'ok') }, h('div', { class: 'l' }, 'التسوية المالية'), h('div', { class: 'n', style: 'font-size:16px' }, d.settled ? 'متسوّية — التعديل ممنوع' : 'لسه'))));
    if (d.settled) { body.append(h('div', { class: 'otk-msg' }, 'النقلة اتسوّت ماليًا — اعكس التسوية الأول من شاشة الحسابات.')); return; }

    var truck = h('input', { class: 'otk-in', type: 'text', dir: 'ltr', placeholder: 'كود العربية الجديدة' });
    var reason = h('input', { class: 'otk-in', type: 'text', placeholder: 'السبب (مطلوب لو النقلة بدأت)', style: 'min-width:260px' });
    var clr = h('input', { type: 'checkbox' });
    var save = h('button', { class: 'btn sm', style: 'background:#B8892B;color:#fff;border:0;border-radius:9px;padding:6px 14px;font-weight:700;cursor:pointer' }, 'تغيير العربية');
    save.onclick = async function () {
      // UI-086 (قرار 2026-12-23): تغيير عربية نقلة شغالة كان بيتنفذ بضغطة من غير تأكيد.
      // الإلغاء كان بيأكد، والتغيير لأ — وده تعديل على نقلة جارية.
      var nw = truck.value.trim();
      msg.textContent = '';
      if (!nw) { msg.textContent = 'اكتب كود العربية الجديدة الأول.'; truck.focus(); return; }
      if (nw === (d.truck || '')) { msg.textContent = 'دي نفس العربية الحالية (' + nw + ').'; return; }
      var ok = await askConfirm('تحوّل النقلة ' + CODE + ' من العربية «' + (d.truck || '—') + '» إلى «' + nw + '»؟'
        + (clr.checked ? ' والسواق هيتشال من النقلة.' : ' والسواق هيفضل زي ما هو.')
        + ' التغيير بيتسجل في سجل التدقيق.', 'غيّر العربية');
      if (!ok) return;
      save.disabled = true;
      try { var r = await api('optruck/' + encodeURIComponent(CODE) + '/truck', { method: 'POST', body: { truck: nw, reason: reason.value, clear_driver: clr.checked } }); toast('اتغيرت العربية من ' + (r.from || '—') + ' لـ ' + r.to); window.pageOptruck(main); }
      catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
    };
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'تغيير العربية'),
      h('div', { class: 'otk-row' }, truck, reason, h('label', { class: 'otk-row' }, clr, 'اشيل السواق'), save), msg));

    var creason = h('input', { class: 'otk-in', type: 'text', placeholder: 'سبب الإلغاء (إجباري)', style: 'min-width:300px' });
    var cbtn = h('button', { class: 'btn sm', style: 'background:#b3261e;color:#fff;border:0;border-radius:9px;padding:6px 14px;font-weight:700;cursor:pointer' }, 'إلغاء النقلة');
    var cmsg = h('div', { class: 'otk-msg' });
    cbtn.onclick = async function () {
      if (!await askConfirm('تلغي النقلة ' + CODE + '؟ الرسوم المتوقعة ' + money(d.cancel_fee) + ' (' + d.cancel_basis + ')', 'الغاء', true)) return;
      cmsg.textContent = ''; cbtn.disabled = true;
      try { var r = await api('optruck/' + encodeURIComponent(CODE) + '/cancel', { method: 'POST', body: { reason: creason.value } }); toast('اتلغت — رسوم ' + money(r.fee)); window.pageOptruck(main); }
      catch (e) { cmsg.textContent = e.message; } finally { cbtn.disabled = false; }
    };
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'إلغاء النقلة'),
      h('p', { class: 'muted', style: 'margin-top:0' }, 'الرسوم بتتحسب من الإعدادات على حسب مرحلة النقلة: قبل التحرك · بعد التحرك · بعد التحميل · بعد التسليم (أعلى شريحة).'),
      h('div', { class: 'otk-row' }, creason, cbtn), cmsg));
  }
})();
