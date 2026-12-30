'use strict';
/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

// معاينة المستندات المرفوعة جوه شاشة الموظفين (بدون تنزيل وبدون تاب جديد).
// يعمل على أي لينك يوصل لملف مرفق: /api/attachments/<id>/file وملفات مستندات الطلبات والرحلات.
// لا تعديل على app.js: يلتقط الضغطة على اللينك ويعرض المعاينة فوق الشاشة.
// 2026-12-22 (UJ-AR-06): (١) الملف بيتحمّل بـfetch بالهيدر الصحيح بدل ما يتسند على <img src> — ده اللي كان بيخلي المعاينة تطلع فاضية.
//   (٢) الرخص والرقم القومي بتفتح على العارض المحمي /api/doc-viewer/<id> (مفيش تنزيل، قناع ضد تصوير الشاشة، وكل فتح بيتسجل).
(function () {
  if (window.__dzDocPreview) return;
  window.__dzDocPreview = 1;

  const RX = [
    /^\/api\/attachments\/(\d+)\/file(?:$|\?)/,
    /^\/api\/doc-viewer\/(\d+)(?:$|\?)/,
    /^\/api\/doc-view\/(\d+)(?:$|\?)/,
    /^\/api\/signups\/(\d+)\/docs\/(\d+)\/file(?:$|\?)/,
    /^\/api\/portal\/docs\/(\d+)\/file(?:$|\?)/,
    /^\/api\/driver\/docs\/(\d+)\/file(?:$|\?)/,
    /^\/api\/driver\/profile-docs\/(\d+)\/file(?:$|\?)/,
    /^\/api\/places\/[^/]+\/docs\/(\d+)\/file(?:$|\?)/,
  ];
  // الرخص والمستندات المحكومة: ممنوع تنزيلها أو فتحها في تاب — تفتح على العارض المحمي بس
  const PROTECTED_WORDS = ['رخصة', 'رخصه', 'ترخيص', 'الرقم القومي', 'بطاقة', 'التأمين', 'توكيل', 'إثبات ملكية', 'اثبات ملكيه'];
  const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.heic', '.svg'];
  const extOf = (name) => { const m = String(name || '').toLowerCase().match(/\.[a-z0-9]+$/); return m ? m[0] : ''; };

  function attachId(pathname) {
    let m = pathname.match(/^\/api\/attachments\/(\d+)\/file$/); if (m) return +m[1];
    m = pathname.match(/^\/api\/doc-viewer\/(\d+)$/); if (m) return +m[1];
    m = pathname.match(/^\/api\/doc-view\/(\d+)$/); if (m) return +m[1];
    m = pathname.match(/^\/api\/(?:signups|portal|driver|places)\/[^/]+\/(?:docs|profile-docs)\/(\d+)\/file$/); if (m) return +m[1];
    return null;
  }

  function docUrl(href) {
    let u; try { u = new URL(href, location.origin); } catch (e) { return null; }
    if (u.origin !== location.origin) return null;
    if (u.searchParams.get('dl') === '1') return null;          // زر التنزيل يبقى تنزيلًا
    for (const rx of RX) if (rx.test(u.pathname + (u.search ? u.search : ''))) return u;
    return null;
  }

  const isProtected = (name, u) => {
    if (/^\/api\/doc-view(er)?\//.test(u.pathname)) return true;
    const t = String(name || '');
    return PROTECTED_WORDS.some((w) => t.indexOf(w) >= 0);
  };

  function css() {
    if (document.getElementById('dz-docpv-css')) return;
    const st = document.createElement('style');
    st.id = 'dz-docpv-css';
    st.textContent = `
.dz-docpv{position:fixed;inset:0;z-index:99990;background:rgba(8,14,20,.72);display:flex;align-items:center;justify-content:center;padding:18px}
.dz-docpv-box{background:#fff;border-radius:14px;box-shadow:0 18px 60px rgba(0,0,0,.35);width:min(1080px,96vw);height:min(88vh,900px);display:flex;flex-direction:column;overflow:hidden}
.dz-docpv-h{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #e6ebf0;background:#f7fafc}
.dz-docpv-h b{font-size:15px;color:#123;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dz-docpv-h .lk{background:#7a1d1d;color:#fff;border-radius:6px;padding:3px 8px;font-size:12px}
.dz-docpv-h .sp{flex:1}
.dz-docpv-b{flex:1;overflow:auto;background:#0e1418;display:flex;align-items:center;justify-content:center;position:relative}
.dz-docpv-b img{max-width:100%;max-height:100%;display:block;transition:transform .12s ease;-webkit-user-select:none;user-select:none;-webkit-user-drag:none}
.dz-docpv-b iframe{width:100%;height:100%;border:0;background:#fff}
.dz-docpv-msg{color:#dbe6ee;text-align:center;padding:26px;font-size:14px;line-height:1.8}
.dz-docpv-btn{border:1px solid #cbd6df;background:#fff;color:#123;border-radius:8px;padding:6px 11px;font-size:13px;cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;gap:5px}
.dz-docpv-btn:hover{background:#eef4f8}
.dz-docpv-x{border:0;background:#e5533d;color:#fff;border-radius:8px;width:32px;height:32px;font-size:18px;cursor:pointer;line-height:1}
.dz-docpv-mask{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:#0e1418;color:#dbe6ee;text-align:center;padding:24px;line-height:1.9;z-index:3}
.dz-docpv-mask.on{display:flex}
@media (max-width:640px){.dz-docpv{padding:0}.dz-docpv-box{width:100vw;height:100vh;border-radius:0}}
`;
    document.head.append(st);
  }

  let cur = null;   // { ov, img, zoom, url, prot }

  function close() {
    if (!cur) return;
    try { document.removeEventListener('keydown', onKey); } catch (e) {}
    try { window.removeEventListener('blur', onBlur); window.removeEventListener('focus', onFocus); } catch (e) {}
    try { if (cur.url) URL.revokeObjectURL(cur.url); } catch (e) {}
    cur.ov.remove(); cur = null;
  }

  function onKey(ev) { if (ev.key === 'Escape') close(); }
  function onBlur() { if (cur && cur.mask) cur.mask.classList.add('on'); }
  function onFocus() { if (cur && cur.mask) cur.mask.classList.remove('on'); }

  async function open(u, name) {
    css(); close();
    const ext = extOf(name);
    const isImg = IMG_EXT.includes(ext);
    const prot = isProtected(name, u);
    const body = document.createElement('div'); body.className = 'dz-docpv-b';
    const img = document.createElement('img'); img.alt = name || 'مستند'; img.style.transformOrigin = 'center center';
    const zoomBox = { z: 1 };
    const setZoom = (z) => { zoomBox.z = Math.min(4, Math.max(0.4, z)); img.style.transform = 'scale(' + zoomBox.z + ')'; };
    const msg = document.createElement('div'); msg.className = 'dz-docpv-msg'; msg.hidden = true;

    const head = document.createElement('div'); head.className = 'dz-docpv-h';
    const title = document.createElement('b'); title.textContent = name || 'معاينة المستند';
    const sp = document.createElement('span'); sp.className = 'sp';
    const x = document.createElement('button'); x.className = 'dz-docpv-x'; x.type = 'button'; x.title = 'إغلاق'; x.setAttribute('aria-label', 'إغلاق'); x.textContent = '×'; x.onclick = close;

    const ov = document.createElement('div'); ov.className = 'dz-docpv'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    const box = document.createElement('div'); box.className = 'dz-docpv-box';
    const mask = document.createElement('div'); mask.className = 'dz-docpv-mask';
    mask.textContent = '🔒 المستند اتقفل مؤقتًا — الرجوع للنافذة يفتحه تاني.';

    if (prot) {
      const lk = document.createElement('span'); lk.className = 'lk'; lk.textContent = 'محتوى محمي — ممنوع التصوير أو التنزيل';
      head.append(title, lk, sp, x);
    } else {
      const zin = document.createElement('button'); zin.className = 'dz-docpv-btn'; zin.type = 'button'; zin.textContent = '+'; zin.title = 'تكبير'; zin.onclick = () => setZoom(zoomBox.z + 0.25);
      const zout = document.createElement('button'); zout.className = 'dz-docpv-btn'; zout.type = 'button'; zout.textContent = '−'; zout.title = 'تصغير'; zout.onclick = () => setZoom(zoomBox.z - 0.25);
      const dl = document.createElement('a'); dl.className = 'dz-docpv-btn'; dl.href = u.pathname + (u.search ? u.search + '&' : '?') + 'dl=1'; dl.textContent = 'تنزيل';
      const openTab = document.createElement('a'); openTab.className = 'dz-docpv-btn'; openTab.href = u.pathname + (u.search || ''); openTab.target = '_blank'; openTab.rel = 'noopener'; openTab.textContent = 'فتح في تبويب';
      head.append(title, sp, zin, zout, openTab, dl, x);
    }

    box.append(head, body); ov.append(box);
    ov.addEventListener('mousedown', (ev) => { if (ev.target === ov) close(); });
    document.body.append(ov);
    document.addEventListener('keydown', onKey);
    cur = { ov, img, zoom: zoomBox, url: null, mask: prot ? mask : null };

    const showMsg = (txt) => {
      body.replaceChildren(msg);
      msg.hidden = false; msg.textContent = txt;
      if (!prot) { const a = document.createElement('a'); a.className = 'dz-docpv-btn'; a.href = u.pathname + (u.search ? u.search + '&' : '?') + 'dl=1'; a.textContent = 'تنزيل الملف'; a.style.marginInlineStart = '10px'; msg.append(document.createElement('br'), a); }
    };

    // المستند المحمي: يتفتح على صفحة العارض نفسها — هي اللي بتحقن الصورة المختومة وبتمنع التنزيل والتصوير
    if (prot) {
      const id = attachId(u.pathname);
      const f = document.createElement('iframe');
      f.title = name || 'مستند محمي';
      f.src = id ? ('/api/doc-viewer/' + id) : (u.pathname + (u.search || ''));
      f.setAttribute('referrerpolicy', 'no-referrer');
      body.append(f, mask);
      window.addEventListener('blur', onBlur);
      window.addEventListener('focus', onFocus);
      return;
    }

    // العادي: تحميل بالهيدر الصح (ده اللي كان بيفشل قبل كده) وعرض blob — بدون ما الملف يبقى له رابط قابل للتنزيل
    let resp = null;
    try {
      resp = await fetch(u.pathname + (u.search || ''), { credentials: 'same-origin', headers: { 'x-requested-with': 'app' } });
    } catch (e) { showMsg('تعذر تحميل الملف — اتحقق من الاتصال.'); return; }
    if (!resp.ok) {
      let j = null; try { j = JSON.parse(await resp.text()); } catch (e) { j = null; }
      showMsg(dzErrOf(j) || ('تعذر فتح الملف (' + resp.status + ').'));
      return;
    }
    const ct = String(resp.headers.get('content-type') || '');
    const isPdfResp = /pdf/i.test(ct) || ext === '.pdf';
    if (isPdfResp) {
      const f = document.createElement('iframe');
      f.title = name || 'مستند';
      body.append(f);
      const bl = await resp.blob();
      cur.url = URL.createObjectURL(bl);
      f.src = cur.url;
      return;
    }
    if (/^image\//i.test(ct) || isImg) {
      const bl = await resp.blob();
      cur.url = URL.createObjectURL(bl);
      body.append(img);
      img.onerror = () => showMsg('المتصفح غير قادر على عرض هذه الصورة.');
      img.src = cur.url;
      body.addEventListener('wheel', (ev) => { if (!ev.ctrlKey) return; ev.preventDefault(); setZoom(zoomBox.z + (ev.deltaY < 0 ? 0.15 : -0.15)); }, { passive: false });
      return;
    }
    const bl = await resp.blob();
    cur.url = URL.createObjectURL(bl);
    const f = document.createElement('iframe');
    f.title = name || 'مستند'; f.src = cur.url;
    body.append(f);
  }

  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    let a = ev.target;
    while (a && a.tagName !== 'A') a = a.parentNode;
    if (!a || !a.getAttribute) return;
    const u = docUrl(a.getAttribute('href') || '');
    if (!u) return;
    ev.preventDefault();
    ev.stopPropagation();
    const nm = (a.getAttribute('title') || a.textContent || '').trim();
    open(u, nm.length > 90 ? nm.slice(0, 90) : nm);
  }, true);

  window.dzDocPreview = open;
})();
