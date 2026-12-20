/* ==========================================================================
   truckphotosview.js — شاشة «صور العربية» (#/truck-photos)
   UJ-OWNER-13-4: الصور الإجبارية قبل الاعتماد — من هنا تتسجل الزوايا الناقصة،
   وبعدها بس العربية تنفع تتاعتمد (أو الأدمن يتجاوز بسبب مكتوب).
   البيانات: /api/truck-photos (truckphotos.js) · الرفع: /api/attachments
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageTruckPhotos) return;
  var MONTH = null;
  function css() {
    if (document.getElementById('tp-css')) return;
    var s = document.createElement('style'); s.id = 'tp-css';
    s.textContent = [
      '.tp-row{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin:8px 0;background:var(--card,#fff)}',
      '.tp-h{display:flex;gap:10px;align-items:center;flex-wrap:wrap}',
      '.tp-code{font-weight:800;direction:ltr}',
      '.tp-bar{height:9px;background:rgba(0,0,0,.08);border-radius:99px;overflow:hidden;min-width:90px;flex:1 1 90px;max-width:220px}',
      '.tp-bar i{display:block;height:100%;background:#00A3A3}',
      '.tp-bar.bad i{background:#b3261e}.tp-bar.warn i{background:#E6A700}',
      '.tp-ang{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:6px 0;border-top:1px dashed var(--line)}',
      '.tp-ang .l{min-width:110px;font-weight:700;font-size:13px}',
      '.tp-ok{color:#1a7f4b;font-weight:800}.tp-no{color:#b3261e;font-weight:800}',
      '.tp-msg{font-size:12.5px;color:#b3261e;min-height:14px}'
    ].join('\n');
    document.head.appendChild(s);
  }
  function fileB64(f) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1] || ''); }; r.onerror = function () { no(new Error('تعذرت قراءة الملف')); }; r.readAsDataURL(f); }); }

  window.pageTruckPhotos = async function (main) {
    css();
    main.replaceChildren();
    var listEl = h('div', {});
    main.append(h('h2', {}, 'صور العربية — الإجبارية قبل الاعتماد'),
      h('p', { class: 'muted' }, 'العربية ما تتاعتمدش وصورها الإجبارية ناقصة. سجّل كل زاوية من هنا؛ الصورة بتترفع في مستندات العربية وبتتربط بزاويتها.'),
      listEl);

    async function refresh() {
      listEl.replaceChildren(h('div', { class: 'muted' }, 'بيتحمّل…'));
      var d;
      try { d = await api('truck-photos'); } catch (e) { listEl.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
      var req = d.required || [];
      var angles = d.angles || [];
      var rows = d.trucks || [];
      if (!rows.length) { listEl.replaceChildren(h('div', { class: 'muted' }, 'مفيش عربيات مسجلة لسه.')); return; }
      listEl.replaceChildren.apply(listEl, rows.map(function (t) {
        var bar = h('span', { class: 'tp-bar' + (t.percent >= 100 ? '' : t.percent >= 60 ? ' warn' : ' bad') }, h('i', { style: 'width:' + (t.percent || 0) + '%' }));
        var body = h('div', { style: 'display:none' });
        var btn = h('button', { class: 'btn ghost sm', onclick: async function () {
          if (body.style.display === 'none') { body.style.display = ''; await openAngles(t, body, req, angles, refresh); } else { body.style.display = 'none'; }
        } }, 'الصور');
        return h('div', { class: 'tp-row' },
          h('div', { class: 'tp-h' },
            h('span', { class: 'tp-code' }, t.truck), h('span', {}, t.plate || ''),
            bar, h('small', { class: 'muted' }, (t.percent || 0) + '%'),
            t.complete ? h('span', { class: 'tp-ok' }, 'مكتملة ✓') : h('span', { class: 'tp-no' }, 'ناقص: ' + (t.missing || []).join('، ')),
            btn),
          body);
      }));
    }

    async function openAngles(t, body, req, anglesAll, refreshBoard) {
      body.replaceChildren(h('div', { class: 'muted' }, 'بيتحمّل…'));
      var d;
      try { d = await api('truck-photos/' + encodeURIComponent(t.truck)); } catch (e) { body.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
      var have = {};
      (d.photos || []).forEach(function (p) { if (p.attachment_id) have[p.angle] = p; });
      var angles = (anglesAll.length ? anglesAll : (d.angles || [])).filter(function (a) { return req.indexOf(a.key) >= 0; });
      var msg = h('div', { class: 'tp-msg' });
      body.replaceChildren.apply(body, angles.map(function (a) {
        var rowMsg = h('div', { class: 'tp-msg' });
        var file = h('input', { type: 'file', accept: '.jpg,.jpeg,.png,.webp', style: 'max-width:190px' });
        var up = h('button', { class: 'btn sm', onclick: async function () {
          var f = file.files[0]; if (!f) { rowMsg.textContent = 'اختار صورة الأول'; return; }
          up.disabled = true; rowMsg.textContent = 'بيترفع…';
          try {
            var data = await fileB64(f);
            await api('attachments', { method: 'POST', body: { entity: 'trucks', code: t.truck, kind: 'صورة', name: a.ar + ' — ' + t.truck + ' — ' + f.name, data: data } });
            var list = await api('attachments?entity=trucks&code=' + encodeURIComponent(t.truck));
            var mine = (list || []).filter(function (x) { return String(x.kind || '') === 'صورة'; }).sort(function (x, y) { return y.id - x.id; })[0];
            await api('truck-photos', { method: 'POST', body: { truck: t.truck, angle: a.key, attachment_id: mine && mine.id } });
            rowMsg.textContent = ''; toast('اتسجلت صورة ' + a.ar); await openAngles(t, body, req, anglesAll, refreshBoard); await refreshBoard();
          } catch (e) { rowMsg.textContent = (e && e.message) || 'تعذر الرفع'; } finally { up.disabled = false; }
        } }, 'سجّل');
        return h('div', { class: 'tp-ang' },
          h('span', { class: 'l' }, a.ar),
          have[a.key] ? h('span', { class: 'tp-ok' }, '✓ مسجلة' + (have[a.key].at ? ' · ' + String(have[a.key].at).slice(0, 10) : '')) : h('span', { class: 'tp-no' }, '✗ ناقصة'),
          have[a.key] ? null : file, have[a.key] ? null : up, rowMsg);
      }).concat([h('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, 'الاعتماد بيتقفل لحد ما الخمس زوايا تكتمل. الأدمن بس يقدر يتجاوز بسبب مكتوب.'), msg]));
    }

    await refresh();
  };
})();
