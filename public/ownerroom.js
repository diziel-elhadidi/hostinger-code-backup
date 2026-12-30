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

/* ==========================================================================
   ownerroom.js (واجهة) — ثلاث شاشات للمالك جوه تطبيق الستاف:
     #/myroom   «غرفتي»       — مساحة خاصة: رفع/تحميل/مجلدات/وسوم/ملاحظات/بحث
     #/team     «مهام الفريق» — كل مهام الأدوار + تعليق وطلب تحديث
     #/instinct «الوكيل»      — الشغل الجاري وآخر ما خلص واللي بانتظار قرارك
   البيانات: /api/room و /api/team و /api/instinct (السيرفر بيرفض أي حساب
   غير المالك بـ403، فالواجهة ليست خط الدفاع الأول).
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageMyRoom) return;

  var API_ROOM = '/api/room', API_TEAM = '/api/team', API_INST = '/api/instinct';

  /* ------------------------------ أدوات ------------------------------ */
  function el(tag, cls, kids) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (kids != null) {
      var arr = Array.isArray(kids) ? kids.flat(Infinity) : [kids];
      for (var i = 0; i < arr.length; i++) {
        var k = arr[i];
        if (k == null || k === false) continue;
        e.append(k && k.nodeType ? k : document.createTextNode(String(k)));
      }
    }
    return e;
  }
  function me() { try { return (typeof S !== 'undefined' && S && S.meta && S.meta.user) || null; } catch (e) { return null; } }
  function isOwner() { var u = me(); return !!(u && u.is_owner); }
  function area() { try { return (typeof APP !== 'undefined' ? APP : '') || 'staff'; } catch (e) { return 'staff'; } }
  function api(base, path, o) {
    o = o || {};
    return fetch(base + (path || ''), {
      method: o.method || 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': area() },
      body: o.body ? JSON.stringify(o.body) : undefined,
      credentials: 'same-origin', cache: 'no-store'
    }).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) { }
        if (!r.ok) { var err = new Error(dzErrOf(j) || ('السيرفر رجّع ' + r.status)); err.status = r.status; throw err; }
        return j;
      });
    });
  }
  function toastMsg(txt, bad) {
    try { if (typeof toast === 'function') { toast(txt, bad ? 'err' : undefined); return; } } catch (e) { }
    var t = el('div', '', txt);
    t.style.cssText = 'position:fixed;bottom:18px;inset-inline-start:18px;z-index:99999;background:' + (bad ? '#8c2f2f' : '#14532d') + ';color:#fff;padding:10px 16px;border-radius:10px;font-size:13px;box-shadow:0 6px 20px rgba(0,0,0,.35);max-width:80vw';
    document.body.append(t); setTimeout(function () { t.remove(); }, 3400);
  }
  function rel(iso) {
    if (!iso) return '';
    var s = String(iso); var t = new Date(s.replace(' ', 'T') + (s.indexOf('Z') < 0 && s.indexOf('+') < 0 ? 'Z' : ''));
    if (isNaN(t.getTime())) return s;
    var d = Date.now() - t.getTime(); if (d < 0) d = 0;
    var m = Math.floor(d / 60000);
    if (m < 1) return 'الآن';
    if (m < 60) return 'من ' + m + ' دقيقة';
    var h = Math.floor(m / 60);
    if (h < 24) return 'من ' + h + ' ساعة';
    var dd = Math.floor(h / 24);
    if (dd === 1) return 'من يوم';
    if (dd < 40) return 'من ' + dd + ' يوم';
    try { return t.toLocaleDateString(dzLoc(), { day: 'numeric', month: 'long' }); } catch (e) { return s.slice(0, 10); }
  }
  function bytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' بايت';
    if (n < 1048576) return (n / 1024).toFixed(0) + ' كيلو';
    return (n / 1048576).toFixed(1) + ' ميجا';
  }
  function readFileB64(file) {
    return new Promise(function (ok, no) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result || '')); };
      fr.onerror = function () { no(new Error('تعذّرت قراءة الملف')); };
      fr.readAsDataURL(file);
    });
  }
  var CSS = [
    '.or-wrap{display:flex;flex-direction:column;gap:12px;max-width:1100px}',
    '.or-head{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap}',
    '.or-title{margin:0;font-size:19px;color:var(--ink);display:flex;align-items:center;gap:8px}',
    '.or-sub{margin:3px 0 0;color:var(--mut);font-size:12.5px;line-height:1.7}',
    '.or-kpis{display:flex;gap:8px;flex-wrap:wrap;margin-inline-start:auto}',
    '.or-kpi{display:inline-flex;align-items:center;gap:6px;background:var(--card);border:1px solid var(--line);border-radius:999px;padding:5px 11px;font-size:12px;color:var(--mut);white-space:nowrap}',
    '.or-kpi b{font-size:14px;color:var(--ink)}',
    '.or-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:9px 11px}',
    '.or-bar input[type=search],.or-bar input[type=text],.or-bar select{background:var(--bg,#0e2836);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font-size:13px;font-family:inherit}',
    '.or-bar input[type=search]{flex:1;min-width:150px}',
    '.or-btn{background:var(--accent,#00C2CB);color:#04252b;border:0;border-radius:9px;padding:8px 13px;font-size:13px;font-weight:700;font-family:inherit;cursor:pointer}',
    '.or-btn.ghost{background:transparent;color:var(--ink);border:1px solid var(--line)}',
    '.or-btn.sm{padding:5px 10px;font-size:12px}',
    '.or-btn[disabled]{opacity:.5;cursor:default}',
    '.or-chips{display:flex;gap:6px;flex-wrap:wrap}',
    '.or-chip{border:1px solid var(--line);background:var(--card);color:var(--mut);border-radius:999px;padding:5px 11px;font-size:12px;cursor:pointer;font-family:inherit}',
    '.or-chip.on{border-color:var(--accent,#00C2CB);color:var(--ink);font-weight:700}',
    '.or-sec{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:11px 12px}',
    '.or-sec h3{margin:0 0 8px;font-size:14px;color:var(--ink);display:flex;align-items:center;gap:8px}',
    '.or-sec h3 .n{font-size:11.5px;color:var(--mut);font-weight:400}',
    '.or-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--line)}',
    '.or-row:first-of-type{border-top:0}',
    '.or-nm{color:var(--ink);font-size:13.5px;font-weight:600;flex:1;min-width:140px;line-height:1.6;word-break:break-word}',
    '.or-meta{color:var(--mut);font-size:11.5px;white-space:nowrap}',
    '.or-badge{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:3px 9px;font-size:11.5px;font-weight:700;border:1px solid var(--line);white-space:nowrap}',
    '.or-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex-shrink:0}',
    '.or-tag{font-size:11px;color:var(--mut);border:1px solid var(--line);border-radius:999px;padding:2px 8px}',
    '.or-empty{color:var(--mut);font-size:12.5px;padding:8px 2px}',
    '.or-note{white-space:pre-wrap;color:var(--ink);font-size:13px;line-height:1.75}',
    '.or-log{display:flex;flex-direction:column;gap:5px;max-height:230px;overflow:auto}',
    '.or-log div{font-size:11.5px;color:var(--mut);display:flex;gap:7px;flex-wrap:wrap}',
    '.or-log b{color:var(--ink);font-weight:600}',
    '.or-dlg{position:fixed;inset:0;z-index:9998;background:rgba(4,10,18,.62);display:flex;align-items:flex-end;justify-content:center;padding:12px}',
    '.or-dlg .b{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;width:100%;max-width:520px;display:flex;flex-direction:column;gap:9px;max-height:88vh;overflow:auto}',
    '.or-dlg h4{margin:0;font-size:15px;color:var(--ink)}',
    '.or-dlg label{font-size:12px;color:var(--mut)}',
    '.or-dlg input,.or-dlg textarea{width:100%;background:var(--bg,#0e2836);color:var(--ink);border:1px solid var(--line);border-radius:9px;padding:9px 11px;font-size:13.5px;font-family:inherit}',
    '.or-dlg textarea{min-height:90px;resize:vertical}',
    '.or-dlg .acts{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}',
    '.or-prog{font-size:12px;color:var(--mut)}'
  ].join('\n');
  function injectCSS() {
    if (document.getElementById('or-css')) return;
    var s = document.createElement('style'); s.id = 'or-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  function dialog(title, fields, onSave, saveLabel) {
    var ov = el('div', 'or-dlg');
    var box = el('div', 'b');
    box.append(el('h4', '', title));
    var inputs = {};
    (fields || []).forEach(function (f) {
      box.append(el('label', '', f.label));
      var i = f.type === 'textarea' ? el('textarea') : el('input');
      if (f.type !== 'textarea') i.type = f.type || 'text';
      if (f.value != null) i.value = f.value;
      if (f.placeholder) i.placeholder = f.placeholder;
      inputs[f.k] = i; box.append(i);
    });
    var acts = el('div', 'acts');
    var cancel = el('button', 'or-btn ghost', 'إلغاء');
    var save = el('button', 'or-btn', saveLabel || 'حفظ');
    acts.append(cancel, save); box.append(acts); ov.append(box); document.body.append(ov);
    cancel.onclick = function () { ov.remove(); };
    ov.onclick = function (e) { if (e.target === ov) ov.remove(); };
    save.onclick = function () {
      var out = {}; for (var k in inputs) out[k] = inputs[k].value;
      save.disabled = true;
      Promise.resolve(onSave(out, ov, save)).catch(function (e) { save.disabled = false; toastMsg(e && e.message ? e.message : 'ماتحفظش', true); });
    };
    var first = box.querySelector('input,textarea'); if (first) first.focus();
    return ov;
  }

  /* ============================== غرفتي ============================== */
  function pageMyRoom(main) {
    injectCSS();
    var st = { q: '', folder: 0, tag: '', data: null };
    var wrap = el('div', 'or-wrap');
    main.replaceChildren(wrap);
    function head() {
      var hd = el('div', 'or-head');
      var t = el('div', '', [el('h2', 'or-title', 'غرفتي — مساحة المالك الخاصة'), el('p', 'or-sub', 'هذا المكان لك وحدك: ارفع أي ملف، ونظّمه بمجلدات ووسوم، واكتب ملاحظاتك، وابحث في كل شيء. ولا موظف يراه — ولا الأدمن.')]);
      hd.append(t);
      return hd;
    }
    var kpis = el('div', 'or-kpis');
    var body = el('div', 'or-wrap');
    wrap.append(head(), kpis, body);
    /* 2026-12-08 (بند ١٧): كارت سقف المصروف الشهري — للعربيات المملوكة للشركة بس */
    var capBox = el('div');
    wrap.insertBefore(capBox, body);
    function loadCaps() {
      api('/api/spend-caps', '/trucks').then(renderCaps).catch(function () { capBox.replaceChildren(); });
    }
    function renderCaps(d) {
      var box = el('div');
      box.style.cssText = 'background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;margin:0 0 14px';
      var h = el('div', '', 'سقف المصروف الشهري');
      h.style.cssText = 'font-weight:700;font-size:14px;margin-bottom:4px';
      var sub = el('div', '', 'السقف يحدده صاحب العربية فقط. وإن لم يوجد سقف فيقدر المورد على تسجيل مصروف بلا حد — فحدّده لتحكم.');
      sub.style.cssText = 'font-size:12px;color:var(--mut);line-height:1.7;margin-bottom:10px';
      box.append(h, sub);
      var list = (d && d.trucks) || [];
      if (!list.length) { box.append(el('div', '', 'لا عربيات مملوكة للشركة حاليًا.')); capBox.replaceChildren(box); return; }
      list.forEach(function (t) {
        var row = el('div');
        row.style.cssText = 'border-top:1px solid var(--line);padding:10px 0';
        var ttl = el('div', '', t.code + (t.plate ? ' \u2022 ' + t.plate : ''));
        ttl.style.cssText = 'font-weight:600;font-size:13px';
        var st = el('div', '', t.cap == null ? 'بدون سقف محدد — المورد يقدر يسجل بدون حد لحد ما تحدد سقف' : ('السقف ' + t.cap + ' ج.م شهريًا \u2022 المستخدم ' + t.used + ' ج.م \u2022 المتبقي ' + t.left + ' ج.م'));
        st.style.cssText = 'font-size:12px;margin:4px 0 8px;line-height:1.7;color:' + (t.cap == null ? '#B45309' : 'var(--mut)');
        var inp = el('input');
        inp.type = 'number'; inp.min = '0'; inp.step = '100';
        inp.placeholder = 'سقف شهري بالجنيه (0 = بدون سقف)';
        inp.value = t.cap == null ? '' : String(t.cap);
        inp.style.cssText = 'padding:8px 10px;border:1px solid var(--line);border-radius:9px;font:inherit;font-size:13px;width:180px;max-width:58%;color:var(--ink)';
        var sv = el('button', 'or-btn', 'حفظ السقف');
        sv.type = 'button';
        sv.style.marginInlineStart = '8px';
        sv.onclick = function () {
          sv.disabled = true;
          api('/api/spend-caps', '/trucks/' + encodeURIComponent(t.code), { method: 'POST', body: { cap: inp.value } })
            .then(function () { toastMsg('تم حفظ سقف ' + t.code); loadCaps(); })
            .catch(function (e) { sv.disabled = false; toastMsg((e && e.message) || 'ماتحفظش', true); });
        };
        row.append(ttl, st, inp, sv);
        box.append(row);
      });
      capBox.replaceChildren(box);
    }
    loadCaps();


    function chip(txt, on, fn) { var b = el('button', 'or-chip' + (on ? ' on' : ''), txt); b.type = 'button'; b.onclick = fn; return b; }

    function render(d) {
      st.data = d;
      kpis.replaceChildren(el('span', 'or-kpi', [el('b', '', String(d.stats.files)), 'ملف']), el('span', 'or-kpi', [el('b', '', bytes(d.stats.bytes)), 'حجم']));
      var bar = el('div', 'or-bar');
      var search = el('input'); search.type = 'search'; search.placeholder = 'ابحث في الأسماء والملاحظات والوسوم'; search.value = st.q;
      var go = function () { st.q = search.value.trim(); load(); };
      search.onkeydown = function (e) { if (e.key === 'Enter') go(); };
      var up = el('button', 'or-btn', 'رفع ملف');
      var nf = el('button', 'or-btn ghost', 'مجلد جديد');
      var nn = el('button', 'or-btn ghost', 'ملاحظة');
      var pick = el('input'); pick.type = 'file'; pick.multiple = true; pick.style.display = 'none';
      var prog = el('span', 'or-prog');
      up.onclick = function () { pick.click(); };
      pick.onchange = function () {
        var files = Array.prototype.slice.call(pick.files || []);
        if (!files.length) return;
        up.disabled = true;
        var i = 0;
        var next = function () {
          if (i >= files.length) { up.disabled = false; prog.textContent = ''; pick.value = ''; load(); return; }
          var f = files[i++];
          prog.textContent = 'برفع ' + f.name + ' (' + i + '/' + files.length + ')';
          readFileB64(f).then(function (b64) {
            return api(API_ROOM, '/files', { method: 'POST', body: { name: f.name, data: b64, folder: st.folder || 0 } });
          }).then(next).catch(function (e) { toastMsg((e && e.message) || 'الرفع فشل', true); next(); });
        };
        next();
      };
      nf.onclick = function () {
        dialog('مجلد جديد', [{ k: 'name', label: 'اسم المجلد' }], function (v, ov) {
          return api(API_ROOM, '/folders', { method: 'POST', body: { name: v.name } }).then(function () { ov.remove(); load(); });
        });
      };
      nn.onclick = function () {
        dialog('ملاحظة جديدة', [{ k: 'title', label: 'العنوان' }, { k: 'body', label: 'النص', type: 'textarea' }, { k: 'tags', label: 'وسوم (بفاصلة)' }], function (v, ov) {
          return api(API_ROOM, '/notes', { method: 'POST', body: v }).then(function () { ov.remove(); load(); });
        });
      };
      var goBtn = el('button', 'or-btn sm ghost', 'بحث');
      goBtn.onclick = go;
      bar.append(search, goBtn, up, nf, nn, prog, pick);

      var folders = el('div', 'or-chips');
      folders.append(chip('كل الملفات' + (st.q ? '' : ' (' + d.stats.files + ')'), st.folder === 0 && !st.tag, function () { st.folder = 0; st.tag = ''; load(); }));
      (d.folders || []).forEach(function (f) {
        var c = chip(f.name + ' (' + f.n + ')', st.folder === f.id, function () { st.folder = f.id; st.tag = ''; load(); });
        c.oncontextmenu = function (e) {
          e.preventDefault();
          dialog('تعديل مجلد', [{ k: 'name', label: 'الاسم', value: f.name }], function (v, ov) {
            return api(API_ROOM, '/folders/' + f.id, { method: 'PUT', body: { name: v.name } }).then(function () { ov.remove(); load(); });
          });
        };
        folders.append(c);
      });
      if ((d.tags || []).length) {
        var tags = el('div', 'or-chips');
        d.tags.forEach(function (tg) { tags.append(chip('#' + tg, st.tag === tg, function () { st.tag = st.tag === tg ? '' : tg; st.folder = 0; load(); })); });
        folders.append(tags);
      }

      var filesSec = el('div', 'or-sec');
      filesSec.append(el('h3', '', ['الملفات', el('span', 'n', (d.files || []).length + ' ظاهر')]));
      if (!(d.files || []).length) filesSec.append(el('div', 'or-empty', 'لا ملفات هنا. اضغط «رفع ملف» وابدأ.'));
      (d.files || []).forEach(function (f) {
        var row = el('div', 'or-row');
        var nm = el('a', 'or-nm', f.name);
        nm.href = API_ROOM + '/file/' + f.id + '?dl=1'; nm.style.color = 'var(--ink)';
        var meta = el('span', 'or-meta', [bytes(f.size), ' · ', rel(f.created_at)]);
        row.append(nm, meta);
        if (f.tags) String(f.tags).split(',').forEach(function (t) { if (t.trim()) row.append(el('span', 'or-tag', '#' + t.trim())); });
        var open = el('a', 'or-btn sm ghost', 'عرض'); open.href = API_ROOM + '/file/' + f.id; open.target = '_blank'; open.style.textDecoration = 'none';
        var ed = el('button', 'or-btn sm ghost', 'تعديل');
        ed.onclick = function () {
          dialog('تعديل الملف', [{ k: 'name', label: 'الاسم', value: f.name }, { k: 'tags', label: 'وسوم (بفاصلة)', value: f.tags || '' }, { k: 'note', label: 'ملاحظة', value: f.note || '' }], function (v, ov) {
            return api(API_ROOM, '/file/' + f.id, { method: 'PUT', body: v }).then(function () { ov.remove(); load(); });
          });
        };
        var del = el('button', 'or-btn sm ghost', 'حذف');
        del.onclick = function () {
          if (!confirm('تحذف «' + f.name + '» نهائي؟')) return;
          api(API_ROOM, '/file/' + f.id, { method: 'DELETE' }).then(load).catch(function (e) { toastMsg(e.message, true); });
        };
        row.append(open, ed, del);
        filesSec.append(row);
      });

      var notesSec = el('div', 'or-sec');
      notesSec.append(el('h3', '', ['ملاحظاتي', el('span', 'n', (d.notes || []).length + ' ملاحظة')]));
      if (!(d.notes || []).length) notesSec.append(el('div', 'or-empty', 'لا ملاحظات. اضغط «ملاحظة» واكتب أي شيء تريد الاحتفاظ به.'));
      (d.notes || []).forEach(function (n) {
        var box = el('div', 'or-row');
        var inner = el('div', '', [el('div', 'or-nm', n.title || 'بدون عنوان'), el('div', 'or-note', n.body)]);
        inner.style.flex = '1';
        var meta = el('span', 'or-meta', rel(n.updated_at || n.created_at));
        var ed = el('button', 'or-btn sm ghost', 'تعديل');
        ed.onclick = function () {
          dialog('تعديل الملاحظة', [{ k: 'title', label: 'العنوان', value: n.title || '' }, { k: 'body', label: 'النص', type: 'textarea', value: n.body }, { k: 'tags', label: 'وسوم', value: n.tags || '' }], function (v, ov) {
            return api(API_ROOM, '/notes/' + n.id, { method: 'PUT', body: v }).then(function () { ov.remove(); load(); });
          });
        };
        var del = el('button', 'or-btn sm ghost', 'حذف');
        del.onclick = function () { if (!confirm('تحذف الملاحظة؟')) return; api(API_ROOM, '/notes/' + n.id, { method: 'DELETE' }).then(load); };
        box.append(inner, meta, ed, del);
        notesSec.append(box);
      });

      var grantsSec = el('div', 'or-sec');
      grantsSec.append(el('h3', '', ['مين مسموح له يدخل', el('span', 'n', 'افتراضي: أنت فقط')]));
      var gbar = el('div', 'or-bar');
      var gu = el('input'); gu.type = 'text'; gu.placeholder = 'اسم مستخدم تديله دخول (اختياري)';
      var gb = el('button', 'or-btn sm', 'منح');
      gb.onclick = function () {
        var v = gu.value.trim(); if (!v) return;
        api(API_ROOM, '/grant', { method: 'POST', body: { username: v } }).then(function () { gu.value = ''; load(); }).catch(function (e) { toastMsg(e.message, true); });
      };
      gbar.append(gu, gb);
      grantsSec.append(gbar);
      if (!(d.grants || []).length) grantsSec.append(el('div', 'or-empty', 'لا أحد غيرك. وإن منحت أحدًا فسيظهر اسمه هنا وتقدر على سحبه في أي وقت.'));
      (d.grants || []).forEach(function (g) {
        var row = el('div', 'or-row');
        row.append(el('span', 'or-nm', g.username), el('span', 'or-meta', 'منحه ' + (g.granted_by || '—') + ' · ' + rel(g.at)));
        var rv = el('button', 'or-btn sm ghost', 'سحب');
        rv.onclick = function () { api(API_ROOM, '/grant/' + encodeURIComponent(g.username), { method: 'DELETE' }).then(load); };
        row.append(rv); grantsSec.append(row);
      });

      var logSec = el('div', 'or-sec');
      logSec.append(el('h3', '', ['سجل الوصول', el('span', 'n', 'كل فتح ورفع وتحميل ورفض')]));
      var lg = el('div', 'or-log');
      (d.log || []).forEach(function (x) {
        var line = el('div');
        line.append(el('span', '', rel(x.at)), el('b', '', x.actor || '—'), el('span', '', labelOf(x.action)), x.target ? el('span', '', '· ' + x.target) : null);
        lg.append(line);
      });
      logSec.append(lg);

      body.replaceChildren(bar, folders, filesSec, notesSec, grantsSec, logSec);
    }
    function labelOf(a) {
      return ({
        room_open: 'فتح غرفتي', room_upload: 'رفع ملف', room_download: 'تحميل/عرض ملف', room_edit: 'تعديل ملف',
        room_delete_file: 'حذف ملف', room_folder_new: 'مجلد جديد', room_folder_edit: 'تعديل مجلد', room_folder_delete: 'حذف مجلد',
        room_note_new: 'ملاحظة جديدة', room_note_edit: 'تعديل ملاحظة', room_note_delete: 'حذف ملاحظة',
        room_grant: 'منح دخول', room_grant_revoke: 'سحب دخول', room_denied: 'محاولة مرفوضة'
      })[a] || a;
    }
    function load() {
      var qs = '?folder=' + (st.folder || 0) + (st.q ? '&q=' + encodeURIComponent(st.q) : '') + (st.tag ? '&tag=' + encodeURIComponent(st.tag) : '');
      api(API_ROOM, qs).then(render).catch(function (e) {
        body.replaceChildren(el('div', 'or-sec', [el('p', 'or-empty', 'تعذّر فتح غرفتي: ' + (e.message || ''))]));
      });
    }
    load();
  }

  /* =========================== مهام الفريق =========================== */
  var ST_COLORS = { 'جديدة': '#38BDF8', 'قيد التنفيذ': '#F2C467', 'بانتظار الاعتماد': '#FF9F6E', 'مكتملة': '#5BD69A', 'منفذ': '#5BD69A' };
  function stBadge(s) {
    var b = el('span', 'or-badge', [el('span', 'or-dot'), String(s || '—')]);
    b.style.color = ST_COLORS[s] || 'var(--mut)';
    return b;
  }
  function pageTeamTasks(main) {
    injectCSS();
    var st = { q: '', status: '', person: '', overdueOnly: false, allPeople: false, data: null };
    var wrap = el('div', 'or-wrap');
    var kpis = el('div', 'or-kpis');
    var body = el('div', 'or-wrap');
    var hd = el('div', 'or-head');
    hd.append(el('div', '', [el('h2', 'or-title', 'مهام الفريق'), el('p', 'or-sub', 'كل المهام المفتوحة على كل الأدوار في مكان واحد: من يعمل على ماذا، والحالة، والمتأخر، وآخر تحديث. يمكنك التعليق أو طلب تحديث من صاحب المهمة.')]));
    wrap.append(hd, kpis, body);
    main.replaceChildren(wrap);

    function render(d) {
      st.data = d;
      kpis.replaceChildren(
        el('span', 'or-kpi', [el('b', '', String(d.counts.open)), 'مفتوحة']),
        el('span', 'or-kpi', [el('b', '', String(d.counts.working)), 'قيد التنفيذ']),
        el('span', 'or-kpi', [el('b', '', String(d.counts.waiting)), 'بانتظار الاعتماد']),
        el('span', 'or-kpi', [el('b', '', String(d.counts.overdue)), 'متأخرة'])
      );
      var bar = el('div', 'or-bar');
      var q = el('input'); q.type = 'search'; q.placeholder = 'ابحث في عنوان المهمة أو رقمها'; q.value = st.q;
      q.oninput = function () { st.q = q.value.trim(); paint(); };
      var sel = el('select');
      [['', 'كل الحالات'], ['جديدة', 'جديدة'], ['قيد التنفيذ', 'قيد التنفيذ'], ['بانتظار الاعتماد', 'بانتظار الاعتماد'], ['مكتملة', 'مكتملة']].forEach(function (o) {
        var op = el('option', '', o[1]); op.value = o[0]; if (st.status === o[0]) op.selected = true; sel.append(op);
      });
      sel.onchange = function () { st.status = sel.value; paint(); };
      var psel = el('select');
      var p0 = el('option', '', 'كل الأشخاص'); p0.value = ''; psel.append(p0);
      (d.people || []).forEach(function (p) { var op = el('option', '', p.name + ' (' + p.open + ')'); op.value = p.key; if (st.person === p.key) op.selected = true; psel.append(op); });
      psel.onchange = function () { st.person = psel.value; paint(); };
      var ov = el('button', 'or-chip' + (st.overdueOnly ? ' on' : ''), 'المتأخرة بس');
      ov.type = 'button'; ov.onclick = function () { st.overdueOnly = !st.overdueOnly; ov.classList.toggle('on', st.overdueOnly); paint(); };
      bar.append(q, sel, psel, ov);
      body.replaceChildren(bar);
      paint();
    }
    function paint() {
      var d = st.data; if (!d) return;
      var host = body;
      Array.prototype.slice.call(host.children, 1).forEach(function (c) { c.remove(); });
      var people = (d.people || []).filter(function (p) { return !st.person || p.key === p.key || true; });
      if (st.person) people = people.filter(function (p) { return p.key === st.person; });
      var allPeople = people.length;
      if (!st.allPeople && !st.person) people = people.slice(0, 12);
      var psec = el('div', 'or-sec');
      psec.append(el('h3', '', ['من يعمل على ماذا', el('span', 'n', allPeople + ' شخص/دور')]));
      if (!people.length) psec.append(el('div', 'or-empty', 'لا بيانات.'));
      people.forEach(function (p) {
        var row = el('div', 'or-row');
        row.append(el('span', 'or-nm', p.name + (p.role ? ' — ' + p.role : '')), el('span', 'or-meta', 'مفتوح ' + p.open + ' · شغال ' + p.working + (p.overdue ? ' · متأخر ' + p.overdue : '') + ' · آخر تحديث ' + (rel(p.last) || '—')));
        var b = el('button', 'or-btn sm ghost', 'مهامه');
        b.onclick = function () { st.person = p.key; render(st.data); };
        row.append(b);
        psec.append(row);
      });
      if (allPeople > 12 && !st.person) {
        var more = el('button', 'or-btn sm ghost', st.allPeople ? 'اعرض أقل' : ('اعرض الكل (' + allPeople + ')'));
        more.onclick = function () { st.allPeople = !st.allPeople; paint(); };
        psec.append(more);
      }
      host.append(psec);

      var list = (d.tasks || []).filter(function (t) {
        if (st.status && String(t.status) !== st.status) return false;
        if (st.person && String(t.assignee || 'غير محدد') !== st.person) return false;
        if (st.overdueOnly && !t.overdue) return false;
        if (st.q) { var q = st.q.toLowerCase(); if ((String(t.title) + ' ' + String(t.code)).toLowerCase().indexOf(q) < 0) return false; }
        return true;
      }).slice(0, 120);
      var sec = el('div', 'or-sec');
      sec.append(el('h3', '', ['المهام', el('span', 'n', list.length + ' من ' + (d.tasks || []).length)]));
      if (!list.length) sec.append(el('div', 'or-empty', 'لا مهام مطابقة للفلتر.'));
      list.forEach(function (t) {
        var row = el('div', 'or-row');
        var nm = el('div', 'or-nm', t.title);
        var metaBits = [t.code, t.emp_name || t.assignee || '—', t.due ? ('موعد ' + t.due) : null, rel(t.updated_at || t.created_at)];
        var meta = el('span', 'or-meta', metaBits.filter(Boolean).join(' · '));
        row.append(nm, stBadge(t.status));
        if (t.overdue) { var ob = el('span', 'or-badge', 'متأخرة'); ob.style.color = '#FF6B6B'; row.append(ob); }
        row.append(meta);
        if (t.last_comment) row.append(el('div', 'or-meta', 'آخر تعليق: ' + String(t.last_comment).slice(0, 110) + ' · ' + rel(t.last_comment_at)));
        if (t.last_ask) row.append(el('div', 'or-meta', 'طلب تحديث: ' + String(t.last_ask).slice(0, 90) + ' · ' + rel(t.last_ask_at)));
        var cb = el('button', 'or-btn sm', 'علّق');
        cb.onclick = function () {
          dialog('تعليق على ' + t.code, [{ k: 'body', label: 'التعليق', type: 'textarea', placeholder: 'اكتب ملاحظتك لصاحب المهمة' }], function (v, ov) {
            return api(API_TEAM, '/' + encodeURIComponent(t.code) + '/comment', { method: 'POST', body: { body: v.body } }).then(function () { ov.remove(); toastMsg('التعليق اتسجل واتبلّغ صاحب المهمة'); load(); });
          }, 'أرسل');
        };
        var ab = el('button', 'or-btn sm ghost', 'اطلب تحديث');
        ab.onclick = function () {
          dialog('طلب تحديث على ' + t.code, [{ k: 'note', label: 'نص الطلب (اختياري)', value: 'أريد تحديثًا على هذه المهمة اليوم' }], function (v, ov) {
            return api(API_TEAM, '/' + encodeURIComponent(t.code) + '/ask', { method: 'POST', body: { note: v.note } }).then(function () { ov.remove(); toastMsg('الطلب وصل لصاحب المهمة'); load(); });
          }, 'اطلب');
        };
        row.append(cb, ab);
        sec.append(row);
      });
      host.append(sec);
    }
    function load() {
      api(API_TEAM, '').then(render).catch(function (e) { body.replaceChildren(el('div', 'or-sec', [el('p', 'or-empty', 'تعذّر تحميل المهام: ' + (e.message || ''))])); });
    }
    load();
  }

  /* ============================== الوكيل ============================== */
  function pageInstinct(main) {
    injectCSS();
    var wrap = el('div', 'or-wrap');
    var hd = el('div', 'or-head');
    hd.append(el('div', '', [el('h2', 'or-title', 'الوكيل — مساعدك جوه النظام'),
      el('p', 'or-sub', 'هذه صفحة وكيلك: العمل الجاري الآن، وآخر ما أُنجز، وما ينتظر قرارك. وكل ما هنا يأتي من سجل العمل والطلبات داخل النظام — وليس نصًا ثابتًا.')]));
    var kpis = el('div', 'or-kpis');
    var body = el('div', 'or-wrap');
    wrap.append(hd, kpis, body);
    main.replaceChildren(wrap);

    function item(x, color) {
      var row = el('div', 'or-row');
      var nm = el('div', 'or-nm', [el('div', '', x.title), el('div', 'or-meta', x.ref + ' · ' + (x.owner_label ? x.owner_label + ' · ' : '') + rel(x.updated_at || x.created_at))]);
      row.append(nm);
      if (x.plan_lines) {
        try {
          var pl = JSON.parse(x.plan_lines) || [];
          var done = pl.filter(function (s) { return s && s.done; }).length;
          if (pl.length) row.append(el('span', 'or-tag', done + '/' + pl.length + ' خطوة'));
        } catch (e) { }
      }
      return row;
    }
    function section(title, arr, empty, color) {
      var sec = el('div', 'or-sec');
      sec.append(el('h3', '', [title, el('span', 'n', (arr || []).length + '')]));
      if (!(arr || []).length) sec.append(el('div', 'or-empty', empty));
      (arr || []).forEach(function (x) { sec.append(item(x, color)); });
      return sec;
    }
    function render(d) {
      kpis.replaceChildren(
        el('span', 'or-kpi', [el('b', '', String((d.counts || {}).working || 0)), 'شغال عليه']),
        el('span', 'or-kpi', [el('b', '', String((d.counts || {}).waiting || 0)), 'بانتظار قرارك']),
        el('span', 'or-kpi', [el('b', '', String((d.counts || {}).done || 0)), 'خلص'])
      );
      var bar = el('div', 'or-bar');
      var sendBtn = el('button', 'or-btn', 'ابعت ملف للوكيل');
      var reqBtn = el('button', 'or-btn ghost', 'اكتب طلب');
      var pick = el('input'); pick.type = 'file'; pick.style.display = 'none';
      var prog = el('span', 'or-prog');
      sendBtn.onclick = function () { pick.click(); };
      pick.onchange = function () {
        var f = (pick.files || [])[0]; if (!f) return;
        prog.textContent = 'برفع ' + f.name + '...';
        readFileB64(f).then(function (b64) {
          return api(API_INST, '/request', { method: 'POST', body: { title: 'ملف من المالك: ' + f.name, details: 'ملف مرفوع من صفحة الوكيل', file: { name: f.name, data: b64 } } });
        }).then(function (r) {
          prog.textContent = ''; pick.value = '';
          toastMsg('الملف اتسجل كطلب ' + (r.ref || '')); load();
        }).catch(function (e) { prog.textContent = ''; toastMsg((e && e.message) || 'الرفع فشل', true); });
      };
      reqBtn.onclick = function () {
        dialog('طلب للوكيل', [{ k: 'title', label: 'الطلب' }, { k: 'details', label: 'تفاصيل (اختياري)', type: 'textarea' }], function (v, ov) {
          return api(API_INST, '/request', { method: 'POST', body: { title: v.title, details: v.details } }).then(function (r) { ov.remove(); toastMsg('اتسجل برقم ' + (r.ref || '')); load(); });
        }, 'أرسل');
      };
      bar.append(sendBtn, reqBtn, prog, pick);
      body.replaceChildren(bar,
        section('بانتظار قرارك', d.waiting, 'لا شيء ينتظر قرارك.'),
        section('جارٍ العمل عليه الآن', d.working, 'لا عمل جارٍ مسجل.'),
        section('طلبات لم يُعمل عليها بعد', d.fresh, 'لا طلبات جديدة.'),
        section('آخر ما خلص', d.done, 'لا طلبات مقفولة في السجل حتى الآن. وآخر حركة على النظام أدناه.')
      );
      var actSec = el('div', 'or-sec');
      actSec.append(el('h3', '', ['آخر حركة على النظام', el('span', 'n', 'من سجل التدقيق')]));
      var lg = el('div', 'or-log');
      (d.activity || []).forEach(function (a) {
        var line = el('div'); line.append(el('span', '', rel(a.at)), el('b', '', a.user || '—'), el('span', '', a.action || ''), el('span', '', a.code ? '· ' + a.code : ''));
        lg.append(line);
      });
      if (!(d.activity || []).length) lg.append(el('div', 'or-empty', 'لا حركة حديثة.'));
      actSec.append(lg);
      body.append(actSec);
    }
    function load() {
      api(API_INST, '').then(render).catch(function (e) { body.replaceChildren(el('div', 'or-sec', [el('p', 'or-empty', 'تعذّر تحميل صفحة الوكيل: ' + (e.message || ''))])); });
    }
    load();
  }

  window.pageMyRoom = pageMyRoom;
  window.pageTeamTasks = pageTeamTasks;
  window.pageInstinct = pageInstinct;

  /* ------------------------- لينكات القائمة الجانبية ------------------------- */
  var LINKS = [['myroom', 'غرفتي'], ['team', 'مهام الفريق'], ['instinct', 'الوكيل']];
  function ensureNav() {
    var u = me(); if (!u) return;
    var side = document.querySelector('.side'); if (!side) return;
    var owner = !!u.is_owner;
    var host = side.querySelector('.or-navgrp');
    if (!owner) { if (host) host.remove(); return; }
    if (!host) {
      host = el('div', 'grp or-navgrp');
      var anchor = side.querySelector('.grp.acc') || side.querySelector('.user');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(host, anchor); else side.append(host);
    }
    LINKS.forEach(function (l) {
      var a = host.querySelector('a[href="#/' + l[0] + '"]');
      if (!a) { a = el('a'); a.href = '#/' + l[0]; host.append(a); }
      a.replaceChildren(el('span', 'lb', l[1]));
      a.classList.toggle('on', (location.hash || '').indexOf('#/' + l[0]) === 0);
    });
  }
  var raf = 0;
  function soon() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; try { ensureNav(); } catch (e) { } }); }
  try { new MutationObserver(soon).observe(document.body || document.documentElement, { childList: true, subtree: true }); } catch (e) { }
  window.addEventListener('hashchange', soon);
})();
