/* ==========================================================================
   reviewsview.js — مراجعات المدققين (v1)
   صفحة جوه تطبيق الستاف على المسار #/reviews
   البيانات: /api/reviews (جلسة ستاف) · الملفات محفوظة بره مجلد الويب.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageReviews) return;
  var API = '/api/reviews';
  var MUT = '#6B7C85', INK = '#15242B', LINE = '#E3E9EC', TEAL = '#0E7C86', TEAL_SOFT = '#E6F3F4';

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, '<code style="background:#F1F4F6;padding:1px 5px;border-radius:5px;font-size:12px">$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }
  function mdToHtml(md) {
    var out = [], i, lines = String(md || '').split(/\r?\n/), inTable = false, inList = false;
    function closeBlocks() { if (inTable) { out.push('</tbody></table>'); inTable = false; } if (inList) { out.push('</ul>'); inList = false; } }
    for (i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (/^\s*\|/.test(ln)) {
        var cells = ln.split('|').slice(1, -1).map(function (c) { return c.trim(); });
        if (/^[\s|:-]+$/.test(ln)) continue;
        if (!inTable) { closeBlocks(); out.push('<table style="width:100%;border-collapse:collapse;margin:8px 0;font-size:13px"><tbody>'); inTable = true; }
        out.push('<tr>' + cells.map(function (c) { return '<td style="border:1px solid ' + LINE + ';padding:6px 8px;vertical-align:top">' + inline(c) + '</td>'; }).join('') + '</tr>');
        continue;
      }
      if (/^\s*[-*]\s+/.test(ln)) { if (!inList) { closeBlocks(); out.push('<ul style="margin:6px 0;padding-inline-start:20px">'); inList = true; } out.push('<li style="margin:3px 0">' + inline(ln.replace(/^\s*[-*]\s+/, '')) + '</li>'); continue; }
      closeBlocks();
      var m = /^(#{1,4})\s+(.*)$/.exec(ln);
      if (m) { var lv = Math.min(m[1].length + 1, 5); out.push('<h' + lv + ' style="margin:14px 0 6px;color:' + INK + '">' + inline(m[2]) + '</h' + lv + '>'); continue; }
      if (/^\s*---\s*$/.test(ln)) { out.push('<hr style="border:0;border-top:1px solid ' + LINE + ';margin:12px 0">'); continue; }
      if (!ln.trim()) continue;
      out.push('<p style="margin:6px 0;line-height:1.85">' + inline(ln) + '</p>');
    }
    closeBlocks();
    return out.join('');
  }

  async function pageReviews(main) {
    document.title = 'المراجعات';
    main.innerHTML = '';
    var wrap = document.createElement('div');
    wrap.style.cssText = 'max-width:900px;margin:0 auto;color:' + INK;
    main.appendChild(wrap);
    var h1 = document.createElement('h1'); h1.className = 'dz-h1'; h1.textContent = 'المراجعات'; wrap.appendChild(h1);

    var r, d;
    try { r = await fetch(API, { credentials: 'same-origin', headers: { accept: 'application/json' } }); }
    catch (e) { wrap.appendChild(pmsg('تعذّر الاتصال بالسيرفر.')); return; }
    if (r.status === 401 || r.status === 403) { wrap.appendChild(pmsg('المراجعات للستاف بس.')); return; }
    if (!r.ok) { wrap.appendChild(pmsg('خطأ في التحميل (' + r.status + ').')); return; }
    d = await r.json();

    var list = d.items || [];
    if (!list.length) { wrap.appendChild(pmsg('لا مراجعات محفوظة.')); return; }

    var view = document.createElement('div'); view.style.cssText = 'margin-top:10px';
    list.forEach(function (it) {
      var card = document.createElement('div');
      card.style.cssText = 'background:#fff;border:1px solid ' + LINE + ';border-radius:14px;padding:14px 16px;margin-bottom:12px';
      var s = it.summary || {};
      var head = document.createElement('div');
      head.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap';
      head.innerHTML = '<div style="font-size:15.5px;font-weight:800;flex:1;min-width:200px">' + esc(it.title) + '</div>' +
        '<span style="background:' + TEAL_SOFT + ';color:' + TEAL + ';border-radius:99px;padding:3px 11px;font-size:12px;font-weight:700">' + esc(s.texts || '') + ' نص</span>' +
        '<span style="background:#F1F4F6;color:' + MUT + ';border-radius:99px;padding:3px 11px;font-size:12px">' + esc(s.batches || '') + ' دفعات</span>';
      card.appendChild(head);
      var meta = document.createElement('div');
      meta.style.cssText = 'color:' + MUT + ';font-size:12px;margin-top:6px';
      meta.textContent = (it.auditor || '') + ' · ' + (it.date || '') + ' · ' + (it.state || '');
      card.appendChild(meta);
      var ul = document.createElement('div');
      ul.style.cssText = 'margin-top:10px;display:flex;flex-direction:column;gap:6px';
      (s.bullets || []).forEach(function (b) {
        var row = document.createElement('div');
        row.style.cssText = 'background:#F7FAFB;border:1px solid ' + LINE + ';border-radius:10px;padding:8px 11px;font-size:12.5px';
        row.innerHTML = '<b>' + esc(b.k) + ':</b> ' + esc(b.v);
        ul.appendChild(row);
      });
      card.appendChild(ul);
      var btn = document.createElement('button');
      btn.className = 'btn'; btn.textContent = 'افتح التقرير';
      btn.style.cssText = 'margin-top:12px';
      var box = document.createElement('div');
      box.style.cssText = 'display:none;margin-top:12px;border-top:1px solid ' + LINE + ';padding-top:10px;font-size:13px';
      btn.onclick = async function () {
        if (box.style.display === 'block') { box.style.display = 'none'; btn.textContent = 'افتح التقرير'; return; }
        btn.textContent = 'يحمّل…';
        try {
          var rr = await fetch(API + '/' + encodeURIComponent(it.slug), { credentials: 'same-origin', headers: { accept: 'application/json' } });
          if (!rr.ok) throw new Error('HTTP ' + rr.status);
          var jj = await rr.json();
          // ٣١ ديسمبر ٢٠٢٦ (XSS): نص التقرير جاي من السيرفر — بيتطهر قبل الحقن. مفيش مطهِّر ⇒ نص عادي مش HTML.
          box.innerHTML = (window.dzSafe && window.dzSafe.sanitize) ? window.dzSafe.sanitize(mdToHtml(jj.text)) : '';
          if (!box.innerHTML) box.textContent = String(jj.text || '');
          box.style.display = 'block';
          btn.textContent = 'اقفل التقرير';
        } catch (e) { btn.textContent = 'افتح التقرير'; box.textContent = 'تعذّر تحميل التقرير (' + e.message + ').'; box.style.display = 'block'; }
      };
      card.appendChild(btn);
      card.appendChild(box);
      view.appendChild(card);
    });
    wrap.appendChild(view);
  }
  function pmsg(t) { var p = document.createElement('p'); p.style.cssText = 'color:' + MUT + ';padding:12px'; p.textContent = t; return p; }

  window.pageReviews = pageReviews;
})();
