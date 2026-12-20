/* social.js - توثيق صفحات التواصل الاجتماعي (تيست بس)
   - window.socialBox(): قسم «صفحاتي على السوشيال» (عميل/شريك/سواق/موظف). بيتحط في «حسابي» للبوابة.
   - window.pageSocial(main): صفحة #/social للموظفين: صفحاتي + قايمة المراجعة اليدوية.
   - window.dzVerifiedBadge(): شارة «موثّق» للعرض العام.
   API: /api/social/mine, /api/social/admin  (nodejs/social.js) */
(function () {
  'use strict';
  if (window.socialBox) return;

  var ICON = { facebook: 'f', instagram: 'ig', tiktok: 'tt', linkedin: 'in', whatsapp: 'wa', website: 'www' };
  var HINT = {
    facebook: 'https://facebook.com/اسم-صفحتك', instagram: 'https://instagram.com/اسم-حسابك',
    tiktok: 'https://tiktok.com/@اسم-حسابك', linkedin: 'https://linkedin.com/company/اسم-شركتك',
    whatsapp: 'https://wa.me/201000000000 أو رقمك', website: 'https://موقعك.com'
  };
  var CSS = [
    '.sc-box{display:flex;flex-direction:column;gap:10px}',
    '.sc-box h4{margin:0 0 2px}',
    '.sc-note{color:var(--mut,#96AFB8);font-size:12.5px;line-height:1.8;margin:0}',
    '.sc-row{display:flex;flex-direction:column;gap:8px;border:1px solid var(--line,#2a4350);border-radius:12px;padding:10px 12px;background:var(--card,transparent)}',
    '.sc-top{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
    '.sc-ic{min-width:30px;height:24px;padding:0 6px;border-radius:7px;background:rgba(0,194,203,.12);color:var(--accent-ink,#00C2CB);font-size:11px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;direction:ltr}',
    '.sc-name{font-weight:700;color:var(--ink,inherit);font-size:13.5px}',
    '.sc-st{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:2px 10px;font-size:11.5px;font-weight:700;border:1px solid var(--line,#2a4350)}',
    '.sc-st.ok{color:#1f9d63;border-color:#1f9d63;background:rgba(31,157,99,.10)}',
    '.sc-st.no{color:#b9851c;border-color:#b9851c;background:rgba(185,133,28,.10)}',
    '.sc-in{display:flex;gap:6px;flex-wrap:wrap}',
    '.sc-in input{flex:1;min-width:180px;direction:ltr;text-align:left}',
    '.sc-code{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:12.5px;color:var(--mut,#96AFB8);line-height:1.8}',
    '.sc-code code{direction:ltr;unicode-bidi:embed;background:rgba(127,127,127,.15);border-radius:6px;padding:2px 8px;font-size:12.5px;color:var(--ink,inherit);user-select:all}',
    '.sc-why{font-size:12.5px;color:#c0504a;line-height:1.7}',
    '.sc-acts{display:flex;gap:6px;flex-wrap:wrap}',
    '.sc-link{direction:ltr;text-align:left;font-size:12.5px;word-break:break-all}',
    '.sc-adm{display:flex;flex-direction:column;gap:8px}',
    '.sc-adm .sc-row{flex-direction:row;align-items:center;flex-wrap:wrap}',
    '.sc-vb{display:inline-flex;align-items:center;gap:4px;color:#1f9d63;font-size:11.5px;font-weight:700}',
    '.sc-nav{display:flex;align-items:center;gap:10px}',
    '@media(max-width:480px){.sc-in input{min-width:0;width:100%}.sc-adm .sc-row{flex-direction:column;align-items:stretch}}'
  ].join('');
  function css() {
    if (document.getElementById('sc-css')) return;
    var s = document.createElement('style'); s.id = 'sc-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  function stBadge(it) {
    return h('span', { class: 'sc-st ' + (it.status === 'verified' ? 'ok' : 'no') }, it.status === 'verified' ? '✓ موثّق' : 'غير موثّق');
  }
  function say(m, e) { if (typeof toast === 'function') toast(m, e); }
  function errMsg(e) { return (e && e.message) || 'حدث خطأ'; }

  function socialBox() {
    css();
    var box = h('div', { class: 'panel sc-box' });
    var state = { items: [], platforms: [] };

    function codeHelp(it) {
      if (it.platform === 'whatsapp') return h('div', { class: 'sc-code' }, 'واتساب بيتوثّق يدويًا من موظف ديزل. كود التحقق بتاعك: ', h('code', {}, it.code), ' أرسله لنا من نفس رقم الواتساب الذي سجّلته وسنوثّقه.');
      if (it.platform === 'website') return h('div', { class: 'sc-code' }, 'ضع هذا السطر داخل <head> في الصفحة الرئيسية: ', h('code', {}, '<meta name="diziel-site-verification" content="' + it.code + '">'), ' أو اعمل ملف /.well-known/diziel-verify.txt جواه الكود ', h('code', {}, it.code), ' بس.');
      return h('div', { class: 'sc-code' }, 'اكتب هذا الكود في وصف/بيو الصفحة (يمكنك مسحه بعد التوثيق): ', h('code', {}, it.code));
    }
    function rowFor(p) {
      var it = state.items.filter(function (x) { return x.platform === p.platform; })[0];
      var inp = h('input', { type: p.platform === 'whatsapp' ? 'text' : 'url', placeholder: HINT[p.platform], value: it ? it.url : '', dir: 'ltr', autocomplete: 'off', 'aria-label': p.label });
      var row = h('div', { class: 'sc-row' });
      var top = h('div', { class: 'sc-top' }, h('span', { class: 'sc-ic' }, ICON[p.platform]), h('span', { class: 'sc-name' }, p.label), it ? stBadge(it) : null);
      var save = h('button', { class: 'btn sm', type: 'button', onclick: async function () {
        try { await api('social/mine/' + p.platform, { method: 'PUT', body: { url: inp.value } }); say('تم الحفظ'); await load(); }
        catch (e) { say(errMsg(e), true); }
      } }, it ? 'تحديث الرابط' : 'حفظ');
      row.append(top, h('div', { class: 'sc-in' }, inp, save));
      if (it && it.status !== 'verified') {
        row.append(codeHelp(it));
        if (it.fail_reason) row.append(h('div', { class: 'sc-why' }, it.fail_reason));
        var acts = h('div', { class: 'sc-acts' });
        if (it.auto) acts.append(h('button', { class: 'btn gold sm', type: 'button', onclick: async function (ev) {
          var b = ev.currentTarget; b.disabled = true;
          try { var r = await api('social/mine/' + p.platform + '/verify', { method: 'POST' }); if (r.item.status === 'verified') say('تم التوثيق'); else say(r.item.fail_reason || 'ما اتوثقش', true); await load(); }
          catch (e) { say(errMsg(e), true); b.disabled = false; }
        } }, 'تحقق'));
        acts.append(h('button', { class: 'btn ghost sm', type: 'button', onclick: async function () {
          if (typeof askConfirm === 'function' && !await askConfirm('مسح الرابط؟')) return;
          try { await api('social/mine/' + p.platform, { method: 'DELETE' }); await load(); } catch (e) { say(errMsg(e), true); }
        } }, 'مسح'));
        row.append(acts);
      } else if (it) {
        row.append(h('div', { class: 'sc-acts' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: async function () {
          if (typeof askConfirm === 'function' && !await askConfirm('مسح الرابط الموثّق؟')) return;
          try { await api('social/mine/' + p.platform, { method: 'DELETE' }); await load(); } catch (e) { say(errMsg(e), true); }
        } }, 'مسح')));
      }
      return row;
    }
    function draw() {
      box.replaceChildren(h('h4', {}, 'صفحاتي على السوشيال'),
        h('p', { class: 'sc-note' }, 'أضف روابط صفحاتك ووثّقها. اللينكات الموثّقة فقط هي التي تظهر للناس بعلامة «موثّق». وغير الموثّق يبقى ظاهرًا لك أنت فقط.'),
        state.platforms.map(rowFor));
    }
    async function load() {
      try { var d = await api('social/mine'); state.items = d.items || []; state.platforms = d.platforms || []; draw(); }
      catch (e) { box.replaceChildren(h('h4', {}, 'صفحاتي على السوشيال'), h('div', { class: 'err' }, errMsg(e))); }
    }
    box.append(h('h4', {}, 'صفحاتي على السوشيال'), h('div', { class: 'muted' }, 'جارِ التحميل…'));
    load();
    return box;
  }

  function adminBox() {
    css();
    var box = h('div', { class: 'panel sc-box' });
    var filter = 'unverified';
    async function load() {
      var d; try { d = await api('social/admin?status=' + filter); } catch (e) { box.replaceChildren(h('div', { class: 'err' }, errMsg(e))); return; }
      var tabs = h('div', { class: 'sc-acts' }, [['unverified', 'غير موثّق'], ['verified', 'موثّق'], ['', 'الكل']].map(function (t) {
        return h('button', { class: 'btn sm ' + (filter === t[0] ? 'gold' : 'ghost'), type: 'button', onclick: function () { filter = t[0]; load(); } }, t[1]);
      }));
      box.replaceChildren(h('h4', {}, 'مراجعة توثيق الصفحات'),
        h('p', { class: 'sc-note' }, 'التوثيق اليدوي: افتح الرابط بنفسك وتأكد إن كود التحقق مكتوب في البيو، وبعدها وثّق. اسمك بيتسجل.'), tabs,
        h('div', { class: 'sc-adm' }, d.items.length ? d.items.map(function (it) {
          return h('div', { class: 'sc-row' }, h('span', { class: 'sc-ic' }, ICON[it.platform]), h('b', {}, it.label), stBadge(it),
            h('span', { class: 'muted' }, 'مستخدم #' + it.user_key),
            h('a', { class: 'sc-link', href: it.url, target: '_blank', rel: 'noopener noreferrer' }, it.url),
            h('code', { style: 'direction:ltr' }, it.code),
            it.status === 'verified' ? h('span', { class: 'muted' }, 'بواسطة ' + (it.verified_by || '')) : null,
            h('span', { style: 'flex:1' }),
            it.status === 'verified'
              ? h('button', { class: 'btn ghost sm', type: 'button', onclick: async function () { try { await api('social/admin/' + it.id + '/unverify', { method: 'POST' }); load(); } catch (e) { say(errMsg(e), true); } } }, 'إلغاء التوثيق')
              : h('button', { class: 'btn gold sm', type: 'button', onclick: async function () { if (typeof askConfirm === 'function' && !await askConfirm('أكدت بنفسك إن الكود موجود في الصفحة؟')) return; try { await api('social/admin/' + it.id + '/verify', { method: 'POST' }); load(); } catch (e) { say(errMsg(e), true); } } }, 'وثّق يدويًا'));
        }) : h('div', { class: 'muted' }, 'لا لينكات.')));
    }
    load();
    /* تحديث تلقائي للقايمة: أي تغيير من المستخدمين يظهر للموظف من غير ريفريش */
    try {
      var tick = function () { if (document.body.contains(box) && !document.hidden) load(); };
      setInterval(tick, 30000);
      document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
      window.addEventListener('focus', tick);
    } catch (e) { }
    return box;
  }

  async function pageSocial(main) {
    css();
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'صفحاتي على السوشيال')), socialBox(), adminBox());
  }

  /* شارة للعرض العام: dzVerifiedBadge() أو dzSocialLinks(links) من publicLinks */
  function dzVerifiedBadge() { css(); return h('span', { class: 'sc-vb', title: 'تم التحقق من ملكية الصفحة' }, '✓ موثّق'); }
  function dzSocialLinks(links) {
    css();
    var v = (links || []).filter(function (l) { return l && l.verified === true; });
    if (!v.length) return null;
    return h('div', { class: 'sc-acts' }, v.map(function (l) {
      return h('a', { class: 'sc-link', href: l.url, target: '_blank', rel: 'noopener noreferrer nofollow' }, l.label + ' ', dzVerifiedBadge());
    }));
  }

  /* لينك القايمة للموظفين (نفس نمط requests.js) */
  function ensureNav() {
    try {
      var M = (typeof S !== 'undefined' && S && S.meta) ? S.meta : null;
      if (!M || !M.user || M.portal) return;
      if (M.user.role === 'reviewer') return;   // reviewer: قراءة فقط
      var side = document.querySelector('.side'); if (!side) return;
      var cur = side.querySelector('a[href="#/social"]');
      if (cur) { cur.classList.toggle('on', (location.hash || '').indexOf('#/social') === 0); return; }
      var a = document.createElement('a'); a.href = '#/social'; a.className = 'sc-nav';
      a.title = 'صفحاتي على السوشيال'; a.setAttribute('aria-label', a.title); a.textContent = a.title;
      if ((location.hash || '').indexOf('#/social') === 0) a.classList.add('on');
      var host = document.createElement('div'); host.className = 'grp'; host.append(a);
      var rq = side.querySelector('a[href="#/requests"]');
      var anchor = (rq && rq.parentNode && rq.parentNode.nextSibling) || side.querySelector('.grp.acc') || side.querySelector('.user');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(host, anchor); else side.append(host);
    } catch (e) { }
  }
  var raf = 0;
  function soon() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; ensureNav(); }); }
  try { new MutationObserver(soon).observe(document.body || document.documentElement, { childList: true, subtree: true }); } catch (e) { }
  window.addEventListener('hashchange', soon);

  window.socialBox = socialBox;
  window.pageSocial = pageSocial;
  window.dzVerifiedBadge = dzVerifiedBadge;
  window.dzSocialLinks = dzSocialLinks;
})();
