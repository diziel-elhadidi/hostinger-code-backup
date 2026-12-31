'use strict';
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

/* secretsview.js — صفحة الخزنة للمالك (أسماء وحالة وسجل فقط، لا أي قيمة سر).
   مقفولة بتطبيق مصادقة (TOTP): تسجيل مرة واحدة بكود QR، وتحدي كود كل ١٥ دقيقة.
   مستقلة عن app.js: fetch مباشرة ومساعدات DOM محلية. */
(function () {
  function el(tag, attrs) {
    var n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'style') n.setAttribute('style', attrs[k]);
      else if (k === 'class') n.className = attrs[k];
      else if (k === 'html') n.innerHTML = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null) continue;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
  }

  function req(path, opts) {
    var o = opts || {};
    return fetch(path, {
      method: o.body ? 'POST' : 'GET',
      credentials: 'same-origin',
      headers: o.body ? { 'content-type': 'application/json', 'x-requested-with': 'app' } : { 'x-requested-with': 'app' },
      body: o.body ? JSON.stringify(o.body) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(dzErrOf(j) || ('HTTP ' + r.status)); e.status = r.status; e.data = j; throw e; }
        return j;
      });
    });
  }

  function pill(text, tone) {
    var bg = tone === 'ok' ? 'rgba(34,197,94,.15)' : tone === 'bad' ? 'rgba(239,68,68,.15)' : 'rgba(148,163,184,.18)';
    var fg = tone === 'ok' ? '#16a34a' : tone === 'bad' ? '#dc2626' : 'inherit';
    return el('span', { text: text, style: 'display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;background:' + bg + ';color:' + fg });
  }
  function btn(label, onclick, primary) {
    var b = el('button', {
      text: label,
      style: 'cursor:pointer;padding:9px 16px;border-radius:9px;font:inherit;border:1px solid ' + (primary ? '#5B4BF5' : 'rgba(148,163,184,.5)') + ';' +
        (primary ? 'background:#5B4BF5;color:#fff' : 'background:transparent')
    });
    b.onclick = onclick;
    return b;
  }
  function codeInput() {
    return el('input', {
      type: 'text', inputmode: 'numeric', maxlength: '6', autocomplete: 'one-time-code',
      placeholder: '١٢٣٤٥٦',
      style: 'font-size:26px;letter-spacing:8px;text-align:center;padding:10px;width:200px;border-radius:10px;border:1px solid rgba(148,163,184,.5);background:transparent;color:inherit'
    });
  }
  function table(cols, rows, empty) {
    if (!rows.length) return el('p', { class: 'muted', text: empty });
    var thead = el('thead', null, el('tr', null, cols.map(function (c) { return el('th', { text: c, style: 'text-align:right;white-space:nowrap' }); })));
    var tbody = el('tbody', null, rows.map(function (r) {
      return el('tr', null, r.map(function (cell) { return el('td', { style: 'text-align:right;vertical-align:top' }, cell); }));
    }));
    return el('div', { style: 'overflow:auto;max-height:60vh;border:1px solid rgba(148,163,184,.25);border-radius:10px' },
      el('table', { style: 'width:100%;border-collapse:collapse;font-size:13px' }, thead, tbody));
  }
  function when(v) {
    if (!v) return '—';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    try { return d.toLocaleString(dzLoc(), { dateStyle: 'short', timeStyle: 'short' }); } catch (e) { return String(v); }
  }

  /* ---------- شاشة القفل قبل التسجيل ---------- */
  function closedScreen(main, reload) {
    main.textContent = '';
    main.appendChild(el('div', { class: 'card', style: 'padding:18px' },
      el('h2', { text: 'التسجيل مقفول', style: 'margin:0 0 6px' }),
      el('p', { class: 'muted', text: 'التسجيل مقفول حاليًا. افتحه من السيرفر (SSH) بأمر:' }),
      el('div', {
        text: 'node reset-vault-gate.js --open-enroll', dir: 'ltr',
        style: 'font-family:monospace;font-size:13px;padding:10px;border:1px dashed rgba(148,163,184,.6);border-radius:9px;background:rgba(148,163,184,.08)'
      }),
      el('p', { class: 'muted', text: 'بعدها ارجع إلى هذه الصفحة خلال ١٥ دقيقة.' }),
      el('div', { style: 'margin-top:10px' }, btn('تحديث', function () { reload(); }))));
  }

  /* ---------- شاشة التسجيل ---------- */
  function enrollScreen(main, st, reload) {
    main.textContent = '';
    var body = el('div', null, el('p', { class: 'muted', text: 'بيتحمّل…' }));
    main.appendChild(el('div', { class: 'card', style: 'padding:18px' },
      el('h2', { text: 'تسجيل تطبيق المصادقة', style: 'margin:0 0 6px' }),
      el('p', { class: 'muted', text: 'مرة واحدة بس. بعد التأكيد الباب يتقفل نهائي، وإعادة الفتح تحتاج إعادة تعيين من السيرفر.' }),
      body));

    req('/api/secrets/gate/enroll', { body: {} }).then(function (r) {
      body.textContent = '';
      // ٣١ ديسمبر ٢٠٢٦ (XSS): كود QR جاي من السيرفر — بيتطهر بقايمة سماح للـSVG قبل الحقن.
      // مفيش مطهِّر متحمّل ⇒ مفيش رسم (أحسن من حقن أعمى)، والمفتاح النصي تحت بيفضل يشتغل.
      var _qrHtml = '';
      try {
        if (window.dzSafe && window.dzSafe.sanitize) _qrHtml = window.dzSafe.sanitize(r.qr, { allow: ['svg', 'g', 'path', 'rect', 'circle', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'use', 'title', 'br', 'div', 'span'] });
      } catch (e) { _qrHtml = ''; }
      var qrBox = el('div', { style: 'background:#fff;padding:8px;border-radius:12px' }, el('div', { html: _qrHtml }));
      var right = el('div', { style: 'flex:1;min-width:260px' });
      right.appendChild(el('p', null, el('b', { text: '1) امسح الكود بتطبيق Google Authenticator أو Authy.' })));
      right.appendChild(el('p', { class: 'muted', text: 'إن لم تكن الكاميرا متاحة، فاكتب هذا المفتاح يدويًا في التطبيق:' }));
      right.appendChild(el('div', {
        text: r.secret, dir: 'ltr',
        style: 'font-family:monospace;font-size:15px;letter-spacing:2px;padding:10px;border:1px dashed rgba(148,163,184,.6);border-radius:9px;word-break:break-all;background:rgba(148,163,184,.08)'
      }));
      right.appendChild(el('p', { style: 'margin-top:14px' }, el('b', { text: '2) اكتب الكود الذي ظهر في التطبيق:' })));
      body.appendChild(el('div', { style: 'display:flex;gap:22px;flex-wrap:wrap;align-items:flex-start' }, qrBox, right));
      var inp = codeInput();
      var msg = el('p', { class: 'muted' });
      body.appendChild(el('div', { style: 'display:flex;gap:10px;align-items:center;margin-top:10px;flex-wrap:wrap' },
        inp,
        btn('تأكيد وتفعيل', function () {
          msg.textContent = 'بيتحقق…';
          req('/api/secrets/gate/confirm', { body: { code: inp.value } }).then(function (r2) {
            showRecoveryCodes(main, r2.codes, reload, 'تم تفعيل القفل.');
          }).catch(function (e) { msg.textContent = e.message; });
        }, true)));
      body.appendChild(msg);
    }).catch(function (e) {
      body.textContent = '';
      body.appendChild(el('div', { class: 'panel', style: 'padding:14px' },
        el('b', { text: e.status === 403 ? 'التسجيل مقفول حاليًا. لازم نافذة من السيرفر.' : 'تعذّر بدء التسجيل: ' + e.message })));
    });
  }

  /* ---------- شاشة أكواد الاسترجاع ---------- */
  function showRecoveryCodes(main, codes, reload, note) {
    main.textContent = '';
    var pre = el('div', {
      dir: 'ltr',
      style: 'font-family:monospace;font-size:15px;line-height:1.9;padding:14px;border:1px solid rgba(148,163,184,.4);border-radius:10px;background:rgba(148,163,184,.08);display:grid;grid-template-columns:1fr 1fr;gap:4px 18px'
    });
    (codes || []).forEach(function (c) { pre.appendChild(el('span', { text: c })); });
    main.appendChild(el('div', { class: 'card', style: 'padding:18px' },
      el('h2', { text: 'أكواد الاسترجاع', style: 'margin:0 0 6px' }),
      el('p', { style: 'margin:0 0 10px' }, el('b', { text: 'هذه المرة الوحيدة التي ستظهر فيها. انسخها وخزّنها في مكان آمن.' })),
      el('p', { class: 'muted', text: (note || '') + ' كل كود يشتغل مرة واحدة بس.' }),
      pre,
      el('div', { style: 'display:flex;gap:10px;margin-top:14px;flex-wrap:wrap' },
        btn('نسخ الكل', function () {
          try { navigator.clipboard.writeText((codes || []).join('\n')); this.textContent = 'نُسخ ✓'; } catch (e) {}
        }),
        btn('دخلت الخزنة', function () { reload(); }, true))));
  }

  /* ---------- شاشة التحدي ---------- */
  function gateScreen(main, st, reload) {
    main.textContent = '';
    var inp = codeInput();
    var msg = el('p', { class: 'muted' });
    var recMode = false;
    var recInp = el('input', {
      type: 'text', dir: 'ltr', placeholder: 'XXXXX-XXXXX', autocomplete: 'off',
      style: 'font-family:monospace;font-size:17px;padding:10px;width:220px;border-radius:10px;border:1px solid rgba(148,163,184,.5);background:transparent;color:inherit;display:none'
    });
    var locked = st && st.locked_until ? new Date(st.locked_until) : null;

    var box = el('div', { class: 'card', style: 'padding:18px;max-width:560px' },
      el('h2', { text: 'الخزنة مقفولة', style: 'margin:0 0 6px' }),
      el('p', { class: 'muted', text: 'أدخل الكود الموجود في تطبيق المصادقة. الكود يفتح الجلسة ١٥ دقيقة.' }),
      inp, el('div', { style: 'height:10px' }),
      recInp,
      el('div', { style: 'display:flex;gap:10px;margin-top:12px;flex-wrap:wrap' },
        btn('فتح', function () {
          msg.textContent = 'بيتحقق…';
          var call = recMode ? req('/api/secrets/gate/recovery', { body: { code: recInp.value } })
                             : req('/api/secrets/gate/verify', { body: { code: inp.value } });
          call.then(function () { reload(); }).catch(function (e) {
            msg.textContent = e.message + (e.data && e.data.locked_until ? ' — مقفول لحد ' + when(e.data.locked_until) : '');
          });
        }, true),
        btn('كود استرجاع بدلًا منه', function () {
          recMode = !recMode;
          inp.style.display = recMode ? 'none' : '';
          recInp.style.display = recMode ? '' : 'none';
          msg.textContent = recMode ? 'اكتب واحد من أكواد الاسترجاع.' : '';
        })));
    if (locked) box.appendChild(el('p', { style: 'color:#dc2626' }, el('b', { text: 'مقفول لحد ' + when(st.locked_until) + ' بعد محاولات غلط.' })));
    box.appendChild(msg);
    box.appendChild(el('p', { class: 'muted', style: 'margin-top:10px;font-size:12px', text: 'ضاع التليفون والأكواد؟ إعادة التعيين من السيرفر بس (reset-vault-gate.js).' }));
    main.appendChild(box);
  }

  /* ---------- الخزنة ---------- */
  function vaultScreen(main, st, reload) {
    main.textContent = '';
    var head = el('div', { style: 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px' },
      el('h2', { text: 'الخزنة', style: 'margin:0' }),
      el('span', { class: 'muted', text: 'أسماء وحالة وسجل فقط — لا تظهر أي قيمة سر هنا' }),
      el('span', { style: 'margin-inline-start:auto;display:flex;gap:8px;align-items:center' },
        st && st.session_expires_at ? pill('الجلسة لحد ' + when(st.session_expires_at), 'ok') : null,
        btn('قفل الجلسة', function () { req('/api/secrets/gate/logout', { body: {} }).then(reload).catch(reload); })));
    var body = el('div', null, el('p', { class: 'muted', text: 'بيتحمّل…' }));
    main.appendChild(el('div', { class: 'card', style: 'padding:16px' }, head, body));

    var sP, lP;
    try { sP = req('/api/secrets'); } catch (e) { sP = Promise.reject(e); }
    sP.then(function (s) {
      return req('/api/secrets/log').catch(function () { return { rows: [] }; }).then(function (lg) { paint(s, lg); });
    }).catch(function (e) {
      body.textContent = '';
      body.appendChild(el('div', { class: 'panel', style: 'padding:14px' },
        e.status === 403 ? el('b', { text: 'الخزنة للمالك فقط.' }) : el('b', { text: 'تعذّر تحميل الخزنة: ' + e.message })));
      if (e.status === 401) setTimeout(reload, 800);
    });

    function paint(s, lg) {
      var rows = (s && s.names) || [];
      var logs = (lg && lg.rows) || [];
      var present = rows.filter(function (r) { return +r.present === 1; }).length;
      var missing = rows.length - present;
      var tab = 'list';
      var cat = 'all';
      var host = el('div');
      var tabs = el('div', { style: 'display:flex;gap:8px;margin:6px 0 12px' });

      function tbtn(label, key, count) {
        var on = tab === key;
        var b = el('button', {
          text: label + (count == null ? '' : ' (' + count + ')'),
          style: 'cursor:pointer;padding:7px 14px;border-radius:9px;border:1px solid rgba(148,163,184,.4);font:inherit;' +
            (on ? 'background:#5B4BF5;color:#fff;border-color:#5B4BF5' : 'background:transparent')
        });
        b.onclick = function () { tab = key; paint2(); };
        return b;
      }
      function paint2() {
        tabs.textContent = '';
        tabs.appendChild(tbtn('الأسرار', 'list', rows.length));
        tabs.appendChild(tbtn('سجل الوصول', 'log', logs.length));
        host.textContent = '';
        if (tab === 'list') {
          // تصنيف رباعي (أمر main 2026-12-20): أربع قوايم + الكل
          var cats = (s && s.categories) || ['api', 'key', 'password', 'token'];
          var lbl = (s && s.cat_label) || {};
          var shown = cat === 'all' ? rows : rows.filter(function (r) { return r.category === cat; });
          var catRow = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px' });
          var catBtns = [['all', 'الكل', rows.length]].concat(cats.map(function (c) {
            return [c, lbl[c] || c, rows.filter(function (r) { return r.category === c; }).length];
          }));
          catBtns.forEach(function (cb) {
            var on = cat === cb[0];
            var b = el('button', {
              text: cb[1] + ' (' + cb[2] + ')',
              style: 'cursor:pointer;padding:5px 12px;border-radius:999px;border:1px solid rgba(148,163,184,.4);font:inherit;font-size:13px;' +
                (on ? 'background:#0ea5e9;color:#fff;border-color:#0ea5e9' : 'background:transparent')
            });
            b.onclick = function () { cat = cb[0]; paint2(); };
            catRow.appendChild(b);
          });
          host.appendChild(catRow);
          host.appendChild(table(
            ['السر', 'التصنيف', 'السرية', 'الحالة', 'مشفّر', 'آخر استخدام', 'مين استخدمه', 'ملاحظة'],
            shown.map(function (r) {
              return [
                el('b', { text: r.name }),
                el('span', { text: (lbl[r.category] || r.category || '—') }),
                el('span', { text: r.cls || '—' }),
                r.status === 'محتاج تدوير' ? pill('محتاج تدوير', 'bad') : (+r.present === 1 ? pill(r.status || 'شغال', 'ok') : pill('ناقص', 'bad')),
                +r.enc === 1 ? 'نعم' : 'لا', when(r.last_used_at),
                el('span', { text: r.last_used_by || '—' }),
                el('span', { class: 'muted', text: r.note || (r.where_stored || '') })
              ];
            }),
            'لا أسرار في هذا التصنيف.'));
        } else {
          host.appendChild(table(
            ['الوقت', 'السر', 'مين', 'العملية', 'ملاحظة'],
            logs.map(function (r) { return [when(r.at), el('b', { text: r.name || '—' }), r.by || '—', r.action || '—', el('span', { class: 'muted', text: r.note || '' })]; }),
            'السجل فاضي.'));
        }
      }

      body.textContent = '';
      body.appendChild(el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px' },
        (s && s.key_ready) ? pill('مفتاح التشفير جاهز', 'ok') : pill('مفتاح التشفير ناقص — الأسرار لن تُشفَّر', 'bad'),
        pill('متسجل: ' + present, 'ok'),
        pill('ناقص: ' + missing, missing ? 'bad' : 'ok'),
        st && st.recovery_left != null ? pill('أكواد استرجاع: ' + st.recovery_left, st.recovery_left ? 'ok' : 'bad') : null,
        el('span', { style: 'margin-inline-start:auto' },
          btn('أكواد استرجاع جديدة', function () {
            if (!confirm('هتولّد ١٠ أكواد جديدة وتلغي القديمة. متأكد؟')) return;
            req('/api/secrets/gate/regen', { body: {} }).then(function (r) { showRecoveryCodes(main, r.codes, reload, 'مجموعة جديدة.'); })
              .catch(function (e) { alert(e.message); });
          }))));
      body.appendChild(tabs);
      body.appendChild(host);
      paint2();
    }
  }

  // UI-118: النسخة دي من شاشة الخزنة اتشالت — كانت كود ميت.
  // app.js بيتحمّل بعد secretsview.js وفيه async function pageSecrets على المستوى العام،
  // فبيغطي على window.pageSecrets اللي كان بيتحط هنا. الشاشة الشغالة: public/app.js → pageSecrets(main).
  // لو رجع تصميم secretsview يوم، لازم يتشال تعريف pageSecrets من app.js الأول (مش الاتنين مع بعض).
})();
