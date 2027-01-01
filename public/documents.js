
/* بند «النهاردة» (١٨ ديسمبر ٢٠٢٦): يوم القاهرة في الواجهة بدل UTC */
if (typeof window !== 'undefined' && !window.dzToday) window.dzToday = function (when) { var d = when ? new Date(when) : new Date(); try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10); } };
'use strict';
// صفحة مستودع المستندات — بتتحمّل عند فتح #/documents (السيرفر بيرجّعها من /documents.js).
// كل النداءات على /api/documents، والصلاحيات محسوبة في السيرفر (الشاشة تخفي غير المسموح كذلك).
// بتستخدم نفس أدوات الواجهة (h / api / toast / modal / fmtSize / fmtDate) من app.js.
(function () {
  const CSS_ID = 'dz-doc-css';
  const TYPES = [['', 'كل الأنواع'], ['image', 'صور'], ['pdf', 'PDF'], ['word', 'Word'], ['excel', 'Excel'], ['slides', 'عرض تقديمي'], ['video', 'فيديو'], ['audio', 'صوت'], ['text', 'نص'], ['archive', 'أرشيف']];
  const SORTS = [['new', 'الأحدث'], ['old', 'الأقدم'], ['name', 'الاسم'], ['size', 'الأكبر حجماً']];
  //   أيقونات SVG بنفس نظام التصميم (من غير إيموجي لتظهر على كل الأجهزة)
  const ICONS = {
    image: ['M3 5h18v14H3z', 'M8.5 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M4 17l5-5 4 4 3-3 4 4'],
    video: ['M3 6h12v12H3z', 'M15 10l6-3v10l-6-3'],
    audio: ['M9 18V6l10-2v12', 'M6 18a3 3 0 1 0 3-3 3 3 0 0 0-3 3z', 'M16 16a3 3 0 1 0 3-3 3 3 0 0 0-3 3z'],
    pdf: ['M7 3h7l4 4v14H7z', 'M14 3v4h4', 'M9.5 15.5c2-1 3.5-3 4-5'],
    word: ['M7 3h7l4 4v14H7z', 'M14 3v4h4', 'M9 12h6', 'M9 16h4'],
    excel: ['M7 3h7l4 4v14H7z', 'M14 3v4h4', 'M9 12l4 5', 'M13 12l-4 5'],
    slides: ['M3 4h18v11H3z', 'M12 15v5', 'M8 20h8'],
    archive: ['M4 6h16v4H4z', 'M6 10v9h12v-9', 'M10 14h4'],
    text: ['M6 3h12v18H6z', 'M9 8h6', 'M9 12h6', 'M9 16h4'],
    other: ['M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'],
    star: ['M12 3.6l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.62l-5.1 2.68.98-5.68L3.75 9.6l5.7-.83z'],
  };
  const ico = (kind, size) => (typeof icon === 'function' ? icon(ICONS[kind] || ICONS.other, size || 22) : null);
  const ROLE_LABEL = { admin: 'مدير النظام', executive: 'مدير تنفيذي', sales: 'سيلز', operations: 'أوبريشن', accountant: 'محاسب', data: 'مسؤول بيانات الأسطول' };
  const MB = 1024 * 1024;
  const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.svg'];   // SVG: لوجوهات وهوية — يُحفظ كما هو
  const VIDEO_EXT = ['.mp4', '.m4v', '.mov', '.webm', '.mkv', '.avi'];
  const SHIPMENT_SECTIONS = ['waybill', 'pod', 'shipment_photos', 'truck_driver'];
  const MONEY_SECTIONS = ['invoices'];
  const MEDIA_SECTIONS = ['media'];   // أصول الميديا والتسويق: لوجو/هوية/صور صفحة الهبوط
  const MAX_SIDE = 1600;              // أقصى ضلع للصورة بعد الضغط
  const TARGET_BYTES = 300 * 1024;    // ~300 كيلو للصورة
  const MAX_IMG_BYTES = 400 * 1024;   // سقف السيرفر للصورة (نفس القيمة في documents.js)
  const ERR_MEDIA_POLICY = 'الصور والفيديوهات بتتخزن على السيرفر بس لو متعلقة بنقلة (بوليصة / إثبات تسليم / صور شحنة / أوراق العربية والسائق) أو مستند فيه فلوس (إيصال / فاتورة / تحويل / محضر تحصيل) أو أصل ميديا (لوجو/هوية/صور صفحة الهبوط). اكتب رقم البوليصة، أو حطها في قسم الميديا أو الفواتير، أو سيب الملف على تليفونك.';

  // ---------- ضغط الصور قبل التخزين (1600 بكسل / ~300 كيلو) مع الحفاظ على EXIF الأساسي ----------
  // سياسة EXIF (قرار محمد 6/12): بنحفظ التاريخ والكاميرا (Make/Model) والتوجيه والأبعاد بس.
  // ممنوع حفظ الموقع: بنقرا من الأصل الحقول دي بس، والـEXIF الجديد بيتبني من الصفر (tiffBytes) فمفيش
  // أي GPS IFD (0x8825) ولا إحداثيات ولا مكان بيتكتب — حتى لو الأصل فيه GPS. متضيفش GPS هنا.
  function parseTiff(t) {
    const dv = new DataView(t.buffer, t.byteOffset, t.byteLength);
    const le = t[0] === 0x49;
    const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);
    const readIfd = (off) => {
      const map = {}; if (!off || off + 2 > t.length) return map;
      const n = u16(off);
      for (let k = 0; k < n; k++) {
        const q = off + 2 + k * 12; if (q + 12 > t.length) break;
        const tag = u16(q), type = u16(q + 2), cnt = u32(q + 4);
        let vo = q + 8; if (type === 2 && cnt > 4) vo = u32(q + 8);
        if (type === 2) { let str = ''; for (let z = 0; z < cnt && vo + z < t.length; z++) { const c = t[vo + z]; if (!c) break; str += String.fromCharCode(c); } map[tag] = str; }
        else if (type === 3) map[tag] = u16(vo);
      }
      return map;
    };
    const m0 = readIfd(u32(4));
    const m1 = m0[0x8769] ? readIfd(m0[0x8769]) : {};
    return { orientation: m0[0x0112] || 1, make: m0[0x010f] || '', model: m0[0x0110] || '', dt: m1[0x9003] || m0[0x0132] || '' };
  }
  async function readExif(file) {
    try {
      const buf = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
      if (buf[0] !== 0xff || buf[1] !== 0xd8) return {};
      let i = 2;
      while (i + 4 < buf.length) {
        if (buf[i] !== 0xff) { i++; continue; }
        const m = buf[i + 1];
        if (m === 0xda) break;
        const len = (buf[i + 2] << 8) | buf[i + 3];
        if (m === 0xe1) {
          const seg = buf.subarray(i + 4, i + 2 + len);
          if (String.fromCharCode(seg[0], seg[1], seg[2], seg[3]) === 'Exif') return parseTiff(seg.subarray(6));
        }
        i += 2 + len;
      }
    } catch { /* مش JPEG أو EXIF مش مقروء */ }
    return {};
  }
  function tiffBytes(o) {
    // الحقول المسموحة بس: 0x010F Make, 0x0110 Model, 0x0112 Orientation, 0x0132 DateTime,
    //     0xA002/0xA003 الأبعاد، و0x9003/0x9004 في Exif IFD. لا 0x8825 (GPS) ولا أي إحداثيات.
    const enc = new TextEncoder();
    const A = (str) => enc.encode(String(str) + '\0');
    const SH = (v) => { const b = new Uint8Array(2); new DataView(b.buffer).setUint16(0, v, true); return b; };
    const LO = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; };
    const e0 = [], e1 = [];
    if (o.make) e0.push([0x010f, 2, A(o.make)]);
    if (o.model) e0.push([0x0110, 2, A(o.model)]);
    e0.push([0x0112, 3, SH(o.orientation || 1)]);
    if (o.dt) e0.push([0x0132, 2, A(o.dt)]);
    e0.push([0xa002, 4, LO(o.w)], [0xa003, 4, LO(o.h)]);
    if (o.dt) e1.push([0x9003, 2, A(o.dt)], [0x9004, 2, A(o.dt)]);
    const ptr = [0x8769, 4, LO(0)];
    e0.push(ptr);
    e0.sort((a, b) => a[0] - b[0]);
    const ifd0 = 8, ifd1 = ifd0 + 2 + 12 * e0.length + 4, dataOff = ifd1 + 2 + 12 * e1.length + 4;
    ptr[2] = LO(ifd1);
    const sizeOf = (e) => (e[2].length <= 4 ? 0 : e[2].length + (e[2].length % 2));
    let total = dataOff; for (const e of e0) total += sizeOf(e); for (const e of e1) total += sizeOf(e);
    const out = new Uint8Array(total); const dv = new DataView(out.buffer);
    out[0] = 0x49; out[1] = 0x49; dv.setUint16(2, 42, true); dv.setUint32(4, 8, true);
    let dp = dataOff;
    const writeIfd = (off, list) => {
      dv.setUint16(off, list.length, true); let q = off + 2;
      for (const [tag, type, val] of list) {
        dv.setUint16(q, tag, true); dv.setUint16(q + 2, type, true);
        dv.setUint32(q + 4, type === 2 ? val.length : 1, true);
        if (val.length <= 4) out.set(val, q + 8);
        else { dv.setUint32(q + 8, dp, true); out.set(val, dp); dp += val.length + (val.length % 2); }
        q += 12;
      }
      dv.setUint32(q, 0, true);
    };
    writeIfd(ifd0, e0); writeIfd(ifd1, e1);
    return out;
  }
  function withExif(jpg, tiff) {
    const len = 6 + tiff.length + 2;
    const seg = new Uint8Array(2 + len);
    seg.set([0xff, 0xe1, (len >> 8) & 255, len & 255], 0);
    seg.set([0x45, 0x78, 0x69, 0x66, 0, 0], 4);
    seg.set(tiff, 10);
    const out = new Uint8Array(jpg.length + seg.length);
    out.set(jpg.subarray(0, 2), 0); out.set(seg, 2); out.set(jpg.subarray(2), 2 + seg.length);
    return out;
  }
  async function compressImage(file, keepAlpha) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d');
    // اللوجو/الهوية (PNG بشفافية): بنحفظ PNG بشفافيته — ممنوع نفرده على أبيض ونضيّع الشفافية
    if (!keepAlpha) { cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h); }
    cx.drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    if (keepAlpha) {
      let pw = w, ph = h, pblob = null;
      for (let i = 0; i < 4; i++) {
        if (i) {
          pw = Math.max(1, Math.round(pw * 0.8)); ph = Math.max(1, Math.round(ph * 0.8));
          const c2 = document.createElement('canvas'); c2.width = pw; c2.height = ph;
          const x2 = c2.getContext('2d'); x2.imageSmoothingQuality = 'high';
          x2.drawImage(cv, 0, 0, pw, ph);
          pblob = await new Promise((r) => c2.toBlob(r, 'image/png'));
        } else pblob = await new Promise((r) => cv.toBlob(r, 'image/png'));
        if (!pblob) throw new Error('تعذر ضغط الصورة');
        if (pblob.size <= MAX_IMG_BYTES) break;
      }
      return { blob: pblob, w: pw, h: ph, png: true };
    }
    const ex = await readExif(file);
    let q = 0.85, blob = null;
    for (let i = 0; i < 7; i++) {
      blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
      if (!blob || blob.size <= TARGET_BYTES) break;
      q = Math.max(0.35, q - 0.1);
    }
    if (!blob) throw new Error('تعذر ضغط الصورة');
    const bytes = withExif(new Uint8Array(await blob.arrayBuffer()), tiffBytes({ orientation: 1, dt: ex.dt || '', make: ex.make || '', model: ex.model || '', w, h }));
    return { blob: new Blob([bytes], { type: 'image/jpeg' }), w, h };
  }

  function ensureCss() {
    if (document.getElementById(CSS_ID)) return;
    const st = document.createElement('style');
    st.id = CSS_ID;
    st.textContent = `
.dz-doc-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:10px 0 12px}
.dz-doc-tabs .btn{padding:6px 12px;font-size:13px}
.dz-doc-tabs .btn.on{background:var(--gold,#c8a24a);color:#1b1b1b}
.dz-doc-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:10px 0}
.dz-doc-bar input[type=search],.dz-doc-bar input[type=date],.dz-doc-bar select{background:var(--surf,#fff);border:1px solid var(--line,#ddd);border-radius:9px;padding:8px 10px;font:inherit;color:inherit;min-width:120px}
.dz-doc-bar input[type=search]{flex:1 1 240px;min-width:200px}
.dz-doc-chips{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 14px}
.dz-doc-chip{border:1px solid var(--line,#ddd);background:var(--surf,#fff);border-radius:999px;padding:5px 12px;font-size:13px;cursor:pointer;color:inherit}
.dz-doc-chip.on{background:var(--navy,#0B2240);color:#fff;border-color:var(--navy,#0B2240)}
.dz-doc-chip .n{opacity:.7;font-size:12px;margin-inline-start:4px}
.dz-doc-sec{margin:16px 0 8px;font-weight:700;display:flex;align-items:center;gap:8px}
.dz-doc-sec .n{font-weight:400;color:var(--mut,#777);font-size:13px}
.dz-doc-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
.dz-doc{display:flex;gap:10px;align-items:flex-start;background:var(--card,#fff);border:1px solid var(--line,#ddd);border-radius:12px;padding:10px;cursor:pointer;text-align:start}
.dz-doc:hover{border-color:var(--gold,#c8a24a)}
.dz-doc-th{width:52px;height:52px;flex:0 0 52px;border-radius:9px;background:var(--tint,#f2f5f8);display:flex;align-items:center;justify-content:center;font-size:24px;overflow:hidden}
.dz-doc-th img{width:100%;height:100%;object-fit:cover}
.dz-doc-b{min-width:0;flex:1}
.dz-doc-n{font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dz-doc-m{font-size:12px;color:var(--mut,#777);margin-top:3px;line-height:1.6}
.dz-doc-tag{display:inline-block;font-size:11px;background:var(--tint,#eef2f6);border-radius:6px;padding:1px 6px;margin:4px 4px 0 0}
.dz-doc-ship{background:rgba(200,162,74,.18);border:1px solid rgba(200,162,74,.45)}
.dz-doc{position:relative}
.dz-doc-fav{position:absolute;inset-inline-end:6px;inset-block-start:6px;width:26px;height:26px;border-radius:50%;border:1px solid var(--line,#ddd);background:var(--card,#fff);color:var(--mut,#999);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0;line-height:1;z-index:2}
.dz-doc-fav:hover{border-color:var(--gold,#c8a24a);color:var(--gold,#c8a24a)}
.dz-doc-fav.on{color:var(--gold,#c8a24a);border-color:var(--gold,#c8a24a);background:rgba(200,162,74,.14)}
.dz-doc-fav.on svg{fill:currentColor}
.dz-doc-tagbtn{cursor:pointer;border:1px solid transparent}
.dz-doc-tagbtn:hover{border-color:var(--gold,#c8a24a)}
.dz-doc-split{display:grid;grid-template-columns:minmax(300px,1.1fr) minmax(280px,.9fr);gap:14px;align-items:start}
.dz-doc-split>.dz-doc-side{position:sticky;top:8px}
.dz-doc-badge{font-size:11px;padding:2px 8px;border-radius:999px;white-space:nowrap}
.dz-doc-hint{font-size:11px;flex-basis:100%;color:#8a5b00}
@media(max-width:760px){.dz-doc-split{grid-template-columns:1fr}.dz-doc-split>.dz-doc-side{position:static}}
.dz-doc-panel{margin-top:12px;border-top:1px solid var(--line,#eee);padding-top:10px}
.dz-doc-panel h3{font-size:14px;margin:0 0 2px}
.dz-doc-presets{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;margin:8px 0 4px}
.dz-doc-preset{border:1px solid var(--line,#ddd);border-radius:10px;padding:8px;background:var(--surf,#fff);text-align:start;cursor:pointer;font:inherit;color:inherit}
.dz-doc-preset:hover{border-color:var(--gold,#c8a24a)}
.dz-doc-preset.on{border-color:var(--gold,#c8a24a);background:rgba(200,162,74,.08)}
.dz-doc-preset .t{font-weight:600;font-size:13px}
.dz-doc-preset .d{font-size:11px;color:var(--mut,#777);margin-top:2px}
.dz-doc-preset img{width:100%;height:64px;object-fit:cover;border-radius:6px;margin-top:6px;display:block;background:var(--tint,#f2f5f8)}
.dz-doc-preset .st{font-size:11px;margin-top:4px}
.dz-doc-preset .st.ok{color:#1f7a3d}
.dz-doc-preset .acts{display:flex;gap:6px;margin-top:6px;flex-wrap:wrap}
.dz-doc-preset .acts .btn{padding:3px 8px;font-size:11px}
.dz-doc-empty{padding:30px;text-align:center;color:var(--mut,#777)}
.dz-doc-drop{border:2px dashed var(--line,#ccc);border-radius:12px;padding:22px;text-align:center;color:var(--mut,#777);cursor:pointer}
.dz-doc-drop.hot{border-color:var(--gold,#c8a24a);background:var(--tint,#faf7ef)}
.dz-doc-prev{max-width:100%;max-height:62vh;display:block;margin:0 auto;border-radius:10px}
.dz-doc-prev iframe,.dz-doc-prev video{width:100%;height:62vh;border:0;border-radius:10px;background:#000}
.dz-doc-kv{display:grid;grid-template-columns:110px 1fr;gap:4px 10px;font-size:13px;margin:10px 0}
.dz-doc-kv b{font-weight:600;color:var(--mut,#777)}
.dz-doc-up{display:flex;align-items:center;gap:8px;font-size:13px;margin:6px 0}
.dz-doc-up .bar{flex:1;height:8px;background:var(--tint,#eef2f6);border-radius:6px;overflow:hidden}
.dz-doc-up .bar i{display:block;height:100%;background:var(--gold,#c8a24a);width:0}
.dz-doc-table{width:100%;border-collapse:collapse;font-size:13px}
.dz-doc-table th,.dz-doc-table td{border-bottom:1px solid var(--line,#eee);padding:6px 8px;text-align:start}
.dz-doc-table th{color:var(--mut,#777);font-weight:600}
.dz-doc-tok{background:var(--tint,#f4f7fa);border:1px solid var(--line,#ddd);border-radius:8px;padding:8px;font-family:monospace;word-break:break-all;font-size:12px}
.dz-doc-dl{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--mut,#777)}
.dz-doc-dl input{min-width:0}
.dz-doc-newtok{border:1px solid var(--gold,#c8a24a)!important;box-shadow:0 0 0 1px var(--gold,#c8a24a) inset}
@media(max-width:560px){.dz-doc-grid{grid-template-columns:1fr}}
`;
    document.head.appendChild(st);
  }

  const el = (tag, attrs, ...kids) => h(tag, attrs, ...kids);
  // ترجمة إنجليزي: الصفحة تُبنى بعربي، والقاموس (i18n-en.js) يُطبق على النصوص عند العرض لو اللغة إنجليزي. tr() لا تفعل شيئًا في العربي.
  const AR_TXT = /[\u0600-\u06FF]/;
  const T = (x) => (typeof tr === 'function' ? tr(x) : x);
  function i18nNode(n) {
    if (!n || typeof tr !== 'function') return;
    if (n.nodeType === 3) {
      const v = n.nodeValue; if (!v || !AR_TXT.test(v)) return;
      const p = n.parentElement; if (p && p.closest && p.closest('[data-noi18n]')) return;
      const t = tr(v); if (t !== v) n.nodeValue = t;
      return;
    }
    if (n.nodeType !== 1) return;
    if (n.closest && n.closest('[data-noi18n]')) return;
    const tw = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); const list = [];
    while (tw.nextNode()) list.push(tw.currentNode);
    for (const x of list) i18nNode(x);
    if (n.querySelectorAll) n.querySelectorAll('[placeholder],[title],[aria-label],[alt]').forEach((e) => {
      for (const a of ['placeholder', 'title', 'aria-label', 'alt']) { const v = e.getAttribute(a); if (v && AR_TXT.test(v)) { const t = tr(v); if (t !== v) e.setAttribute(a, t); } }
    });
  }
  let i18nWatching = false;
  function watchI18n(root) {
    if (i18nWatching || typeof MutationObserver !== 'function' || typeof tr !== 'function') return;
    i18nWatching = true;
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) i18nNode(n);   // النصوص التي تتغير بـ textContent تصل هنا كـ childList، لا characterData (حتى لا ندور في حلقة)
    }).observe(root, { childList: true, subtree: true });
  }
  const errBox = (msg) => el('div', { class: 'err', style: 'padding:8px;margin:6px 0' }, msg);
  const stop = (e) => { e.preventDefault(); e.stopPropagation(); };

  function pageDocuments(main) {
    ensureCss();
    const meta = S.meta || {};
    const me = meta.user || {};
    const isAdmin = me.role === 'admin';
    const st = { tab: 'docs', q: '', section: '', type: '', from: '', to: '', sort: 'new', fav: false, tag: '', review: '', data: null, loading: false };   // doc-review-ui

    main.textContent = '';
    const tabs = el('div', { class: 'dz-doc-tabs' });
    const head = el('div', { class: 'head' }, el('h1', { class: 'dz-h1' }, 'مستودع المستندات'), el('span', { class: 'sp' }));
    const stats = el('div', { class: 'muted', style: 'font-size:13px;margin:2px 0 6px' });
    const bar = el('div', { class: 'dz-doc-bar' });
    const chips = el('div', { class: 'dz-doc-chips' });
    const tagBar = el('div', { class: 'dz-doc-chips' });
    const body = el('div', {});
    main.append(head, stats, tabs, bar, chips, tagBar, body);
    watchI18n(document.body);   // يغطي النوافذ (بتتضاف على body) والپانل الجانبي كذلك

    const uploadBtn = el('button', { class: 'btn', onclick: () => openUpload() }, 'رفع ملف');
    head.append(uploadBtn);

    function drawTabs() {
      tabs.textContent = '';
      const items = [['docs', 'المستندات']];
      if (isAdmin) items.push(['perms', 'الصلاحيات'], ['tokens', 'توكنات الوكلاء'], ['log', 'سجل الوصول']);
      for (const [k, label] of items) {
        tabs.append(el('button', { class: 'btn ghost' + (st.tab === k ? ' on' : ''), onclick: () => { st.tab = k; drawTabs(); render(); } }, label));
      }
      const on = st.tab === 'docs';
      bar.style.display = on ? '' : 'none';
      chips.style.display = on ? '' : 'none';
      tagBar.style.display = on ? '' : 'none';
    }

    function drawBar() {
      bar.textContent = '';
      const q = el('input', { type: 'search', placeholder: 'دوّر بالاسم أو الوصف أو الوسم أو الكود…', value: st.q });
      let t = null;
      q.oninput = () => { clearTimeout(t); t = setTimeout(() => { st.q = q.value.trim(); load(); }, 320); };
      const ty = el('select', { onchange: () => { st.type = ty.value; load(); } }, TYPES.map(([v, l]) => el('option', { value: v, selected: st.type === v }, l)));
      const from = el('input', { type: 'date', 'aria-label': 'من تاريخ', title: 'من تاريخ', value: st.from, onchange: () => { st.from = from.value; load(); } });
      const to = el('input', { type: 'date', 'aria-label': 'إلى تاريخ', title: 'إلى تاريخ', value: st.to, onchange: () => { st.to = to.value; load(); } });
      const sort = el('select', { onchange: () => { st.sort = sort.value; load(); } }, SORTS.map(([v, l]) => el('option', { value: v, selected: st.sort === v }, l)));
      const dateF = (label, input) => el('label', { class: 'dz-doc-dl' }, el('span', {}, label), input);
      //       نجمة الفلتر: المفضلة فقط (المفضلة لكل مستخدم، لا تغيّر المستند)
      const favBtn = el('button', { class: 'dz-doc-chip' + (st.fav ? ' on' : ''), title: 'المفضلة فقط', onclick: () => { st.fav = !st.fav; favBtn.classList.toggle('on', st.fav); load(); } },
        ico('star', 15), el('span', { style: 'margin-inline-start:4px' }, 'المفضلة فقط'));
      // doc-review-ui: فلتر حالة المراجعة
      const REVIEWS = ['', 'بانتظار المراجعة', 'معتمد', 'مرفوض'];
      const rv = el('select', { 'aria-label': 'حالة المراجعة', onchange: () => { st.review = rv.value; load(); } },
        REVIEWS.map((v) => el('option', { value: v, selected: st.review === v }, v || 'كل حالات المراجعة')));
      bar.append(q, ty, dateF('من', from), dateF('إلى', to), sort, rv, favBtn);
    }

    function drawChips() {
      chips.textContent = '';
      const d = st.data; if (!d) return;
      const all = el('button', { class: 'dz-doc-chip' + (st.section ? '' : ' on'), onclick: () => { st.section = ''; load(); } }, 'كل الأقسام', el('span', { class: 'n' }, String(d.total_all || d.total || '')));
      chips.append(all);
      for (const s of d.sections || []) {
        chips.append(el('button', { class: 'dz-doc-chip' + (st.section === s.key ? ' on' : ''), onclick: () => { st.section = s.key; load(); } }, s.title, el('span', { class: 'n' }, String(s.count || 0))));
      }
    }

    function drawTags() {
      tagBar.textContent = '';
      const d = st.data; if (!d) return;
      const list = (d.tags || []).slice(0, 24);
      if (!list.length && !st.tag) return;
      tagBar.append(el('span', { class: 'muted', style: 'font-size:12px' }, 'الوسوم:'));
      if (st.tag) tagBar.append(el('button', { class: 'dz-doc-chip on', onclick: () => { st.tag = ''; load(); } }, '× ' + st.tag));
      for (const t of list) {
        if (t.tag === st.tag) continue;
        tagBar.append(el('button', { class: 'dz-doc-chip', 'data-noi18n': '1', onclick: () => { st.tag = t.tag; load(); } }, t.tag, el('span', { class: 'n' }, String(t.count))));
      }
    }

    // فلاتر القائمة في مكان واحد — التحميل والـ«المزيد» بيبعتوا نفس الفلاتر بالظبط
    function paramsOf() {
      const p = new URLSearchParams();
      if (st.q) p.set('q', st.q);
      if (st.section) p.set('section', st.section);
      if (st.type) p.set('type', st.type);
      if (st.from) p.set('from', st.from);
      if (st.to) p.set('to', st.to);
      p.set('sort', st.sort);
      if (st.fav) p.set('fav', '1');
      if (st.tag) p.set('tag', st.tag);
      if (st.review) p.set('review', st.review);   // doc-review-ui
      return p;
    }
    // العدّاد بيقول الحقيقة: «١٢٠ / ٥٠٠» لما فيه باقي مش محمّل، و«٥٠٠» لما كله محمّل
    function paintStats(d) {
      const shown = (d.rows || []).length;
      stats.textContent = `${shown < d.total ? shown + ' ' + T('من') + ' ' + d.total : d.total} ${T('مستند')}${d.total_size ? ' • ' + fmtSize(d.total_size) : ''}${st.q || st.type || st.from || st.to || st.fav || st.tag || st.section ? ' ' + T('(نتيجة الفلتر)') : ''}${d.favorites ? ' • ' + d.favorites + ' ' + T('في المفضلة') : ''}`;
    }

    async function load() {
      if (st.loading) return;
      st.loading = true;
      try {
        const p = paramsOf();
        p.set('limit', '120');
        const d = await api('documents?' + p.toString());
        st.data = d;
        const sum = (d.sections || []).reduce((a, s) => a + (s.count || 0), 0);
        d.total_all = sum;
        paintStats(d);
        drawChips();
        drawTags();
        render();
      } catch (e) { body.replaceChildren(errBox(e.message || String(e))); }
      st.loading = false;
    }

    // «المزيد»: بيجيب اللي بعد اللي محمّل بنفس الفلاتر، وبيضيف من غير تكرار
    async function loadMore() {
      if (st.loading || !st.data) return;
      st.loading = true;
      try {
        const p = paramsOf();
        p.set('limit', '120');
        p.set('offset', String((st.data.rows || []).length));
        const d = await api('documents?' + p.toString());
        const have = new Set((st.data.rows || []).map((r) => r.id));
        d.rows = (st.data.rows || []).concat((d.rows || []).filter((r) => !have.has(r.id)));
        st.data = d;
        paintStats(d);
        drawChips();
        drawTags();
        render();
      } catch (e) { toast(e.message || String(e), true); }
      st.loading = false;
    }

    function card(r) {
      const th = el('div', { class: 'dz-doc-th' });
      if (r.is_image) {
        const img = el('img', { src: `/api/documents/${r.id}/file`, alt: r.name, loading: 'lazy' });
        img.onerror = () => { th.textContent = ''; const fb = ico('image', 24); if (fb) th.append(fb); };
        th.append(img);
      } else { const ic = ico(r.kind, 24); if (ic) th.append(ic); }
      const tags = (r.tags || []).slice(0, 4).map((x) => el('span', { class: 'dz-doc-tag', 'data-noi18n': '1' }, x));
      if (r.shipment_ref) tags.unshift(el('span', { class: 'dz-doc-tag dz-doc-ship', 'data-noi18n': '1' }, 'نقلة ' + r.shipment_ref));
      const cardEl = el('div', { class: 'dz-doc', onclick: () => openDoc(r), title: r.name },
        th,
        el('div', { class: 'dz-doc-b' },
          el('div', { class: 'dz-doc-n', 'data-noi18n': '1' }, r.name),
          el('div', { class: 'dz-doc-m' }, `${r.kind_label} • ${fmtSize(r.size)} • ${fmtDate(r.uploaded_at)}`),
          el('div', { class: 'dz-doc-m', 'data-noi18n': '1' }, r.uploaded_by_name || r.uploaded_by || ''),
          el('div', { class: 'dz-doc-m', style: 'font-weight:600;color:' + (r.review === 'معتمد' ? '#1a7f37' : r.review === 'مرفوض' ? '#b42318' : '#8a5b00') },
            'المراجعة: ' + (r.review || 'بانتظار المراجعة') + (r.review_by ? ' — ' + r.review_by : '')),
          tags.length ? el('div', {}, tags) : null));
      //       نجمة المفضلة على الكارت (توقف الفتح، لا تفتح المستند)
      const favBtn = el('button', { class: 'dz-doc-fav' + (r.favorite ? ' on' : ''), 'data-noi18n': '1', title: r.favorite ? 'شيلها من المفضلة' : 'ضيفها للمفضلة',
        onclick: async (e) => {
          stop(e);
          try {
            const res = await api('documents/' + r.id + '/favorite', { method: r.favorite ? 'DELETE' : 'POST' });
            r.favorite = !!res.favorite;
            favBtn.classList.toggle('on', r.favorite);
            favBtn.title = r.favorite ? 'شيلها من المفضلة' : 'ضيفها للمفضلة';
            toast(r.favorite ? 'اتضافت للمفضلة' : 'اتشالت من المفضلة');
            if (st.fav && !r.favorite) load();
          } catch (err) { toast(err.message || String(err), true); }
        } }, ico('star', 15));
      cardEl.append(favBtn);
      // doc-review-ui: اعتماد/رفض (الإدارة ومدير القسم)
      const canReview = !!(window.S && S.meta && S.meta.user && (['admin', 'executive'].includes(S.meta.user.role) || S.meta.user.lead));
      if (canReview) {
        const send = async (decision, note) => {
          try {
            await api('documents/' + r.id + '/review', { method: 'POST', body: { decision, note: note || '' } });
            r.review = decision; r.review_by = (S.meta.user.name || S.meta.user.username || '');
            toast(decision === 'معتمد' ? 'اتعتمد المستند' : decision === 'مرفوض' ? 'اترفض المستند' : 'رجع بانتظار المراجعة');
            load();
          } catch (err) { toast(err.message || String(err), true); }
        };
        const row = el('div', { class: 'dz-doc-m', style: 'display:flex;gap:6px;flex-wrap:wrap' },
          el('button', { class: 'btn sm', onclick: (e) => { stop(e); send('معتمد', ''); } }, 'اعتماد'),
          el('button', { class: 'btn sm ghost', onclick: (e) => { stop(e); const n = prompt('سبب الرفض؟'); if (n && n.trim().length >= 5) send('مرفوض', n.trim()); } }, 'رفض'));
        cardEl.append(row);
      }
      return cardEl;
    }

    function render() {
      if (st.tab === 'perms') return renderPerms();
      if (st.tab === 'tokens') return renderTokens();
      if (st.tab === 'log') return renderLog();
      body.textContent = '';
      const d = st.data;
      if (!d) { body.append(el('div', { class: 'dz-doc-empty' }, 'جاري التحميل…')); return; }
      if (!d.rows.length) {
        const msg = st.fav ? 'لا توجد صور في المفضلة بعد. اضغط النجمة على أي صورة لتبقى هنا.'
          : st.tag ? 'لا توجد صور بهذا الوسم.'
          : st.q ? 'لا توجد نتائج لهذا البحث.'
          : 'المستودع فاضي. ابدأ برفع أول ملف.';
        body.append(el('div', { class: 'dz-doc-empty' }, msg));
        return;
      }
      // «المزيد»: بيظهر بس لما فيه مستندات مش محمّلة — وبيختفي لما توصل لآخر المستودع
      const appendMore = () => {
        const shown = (d.rows || []).length;
        if (!(shown < d.total)) return;
        body.append(el('button', { class: 'btn', style: 'margin:18px auto 6px;display:block', onclick: loadMore }, `${T('المزيد')} — ${shown} ${T('من')} ${d.total}`));
      };
      const filtering = !!(st.q || st.type || st.from || st.to || st.section || st.review);
      if (filtering) {
        const g = el('div', { class: 'dz-doc-grid' });
        d.rows.forEach((r) => g.append(card(r)));
        body.append(g);
        appendMore();
        return;
      }
      for (const s of d.sections) {
        const rows = d.rows.filter((r) => r.section === s.key);
        if (!rows.length) continue;
        const g = el('div', { class: 'dz-doc-grid' });
        rows.forEach((r) => g.append(card(r)));
        body.append(el('div', { class: 'dz-doc-sec' }, s.title, el('span', { class: 'n' }, `${rows.length}`)), g);
      }
      appendMore();
    }

    // ---------- تفاصيل ومعاينة ----------
    // ---------- البيانات المقترحة (قراءة آلية) — اقتراحات بس، والحفظ بموافقة صريحة ----------
    const FIELD_LABELS = { name: 'الاسم', national_id: 'الرقم القومي', tax_id: 'الرقم الضريبي', commercial_register: 'رقم السجل التجاري', license_no: 'رقم الرخصة', issue_date: 'تاريخ الإصدار', expiry_date: 'تاريخ الانتهاء', issuer: 'الجهة المصدرة', amount: 'المبلغ' };
    const confWord = (c) => (c >= 85 ? 'ثقة عالية' : c >= 65 ? 'ثقة متوسطة' : 'ثقة ضعيفة');
    // كل حقل رقمي آتٍ من قراءة آلية يأخذ علامة «يحتاج تأكيدك» والموظف هو من يعلّم عليه قبل الحفظ
    const badgeOf = (f) => (f.state === 'confirmed'
      ? { t: 'مؤكد', c: '#1a7f37', b: '#e6f4ea' }
      : (f.needs_manual ? { t: 'يحتاج تأكيدك', c: '#8a5b00', b: '#fff4d6' } : { t: 'مقترح', c: '#4a5568', b: '#eef2f7' }));
    async function renderFields(host, full, canEdit) {
      host.textContent = '';
      let s = null;
      try { s = await api('documents/' + full.id + '/suggestions'); } catch { return; }
      if (s && s.reading) {
        host.append(el('div', { class: 'muted', style: 'font-size:13px;margin:8px 0' }, 'بنقرا الصفحات… الملفات الممسوحة بتاخد شوية وقت. الصفحة بتتحدّث لوحدها.'));
        setTimeout(() => { if (host.isConnected) renderFields(host, full, canEdit); }, 4000);
        return;
      }
      host.append(el('div', { style: 'display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin:10px 0 4px' },
        el('b', {}, 'البيانات المقترحة'),
        el('span', { class: 'muted', style: 'font-size:12px' }, 'القراءة الآلية تقترح فقط — ولا يُحفظ أي حقل إلا بموافقتك')));
      const items = s.fields || [];
      const rows = new Map();
      const list = el('div', {});
      // القاعدة ٢ (قرار محمد 2026-12-11): تاريخ بينتهي خلال ٣٠ يوم = تحذير برتقالي + خانة إقرار، والحفظ مسموح بعدها.
      const ackChk = el('input', { type: 'checkbox' });
      const ackBox = el('label', { style: 'display:none;gap:8px;align-items:center;margin:6px 0;font-size:12px;color:#8a5b00;background:#fff4d6;border:1px solid #f0d089;padding:6px 9px;border-radius:6px' },
        ackChk, el('span', {}, 'أقرّ إن تاريخ الانتهاء قريب (أقل من ٣٠ يوم) وده مقصود — راجعته في الصورة.'));
      const nearExpiry = () => {
        const r = rows.get('expiry_date'); if (!r) return null;
        const v = String(r.inp.value || '').trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
        const d = Math.round((Date.parse(v + 'T00:00:00Z') - Date.parse(dzToday() + 'T00:00:00Z')) / 86400000);
        return (Number.isFinite(d) && d >= 0 && d <= 30) ? { days: d, value: v } : null;
      };
      const syncAck = () => { const n = nearExpiry(); ackBox.style.display = n ? 'flex' : 'none'; if (!n) ackChk.checked = false; };
      if (!items.length) {
        list.append(el('div', { class: 'muted', style: 'font-size:13px' }, s.status === 'none' ? 'لم تُقرأ بعد. اضغط «اقرأ المستند».' : 'لا توجد حقول واضحة في النص. اكتبها بيدك من «تعديل البيانات».'));
      }
      for (const f of items) {
        const manual = !!f.needs_manual;
        const fromOcr = manual || f.source === 'ocr';
        //         قاعدة محمد (٨/١٢): لا حقل متعلَّم تلقائيًا — لا نص ولا رقم.
        //         الخانة تبقى فارغة وما قُرئ يبقى تلميحًا رماديًا بجانبها، والموظف هو الذي
        // بيعلّم على الحقل بنفسه بعد ما يراجعه في الصورة. التأكيد دايمًا بشرط.
        const inp = el('input', { type: 'text', value: '', placeholder: manual ? 'اكتب الرقم من الصورة' : (fromOcr ? 'اكتب ما في الورقة' : ''), style: 'flex:1;min-width:170px' });
        const chk = el('input', { type: 'checkbox' });
        chk.checked = false;                         // لا حقل متعلَّم تلقائيًا — الموظف يعلّم بنفسه
        const b = badgeOf(f);
        rows.set(f.key, { inp, chk, manual });
        if (f.key === 'expiry_date') inp.addEventListener('input', syncAck);
        list.append(el('div', { style: 'display:flex;align-items:center;gap:8px;margin:4px 0;flex-wrap:wrap' },
          chk,
          el('span', { style: 'min-width:130px;font-size:13px' }, f.label || FIELD_LABELS[f.key] || f.key),
          inp,
          el('span', { class: 'dz-doc-badge', style: `color:${b.c};background:${b.b}` }, b.t),
          el('span', { class: 'muted', style: 'font-size:11px' }, confWord(f.confidence || 0)),
          fromOcr && f.value ? el('span', { class: 'dz-doc-hint' }, 'ما قُرئ: ' + f.value + ' — هذا تلميح لا قيمة. راجعه في الصورة واكتب الصحيح.') : null,
          fromOcr && f.value ? el('button', { class: 'btn ghost', style: 'font-size:11px;padding:2px 8px', onclick: () => { inp.value = String(f.value); inp.focus(); } }, 'انقل ما قُرئ إلى الخانة') : null,
          f.evidence ? el('span', { class: 'muted', 'data-noi18n': '1', style: 'font-size:11px;flex-basis:100%' }, 'من الورقة: ' + f.evidence) : null));
      }
      list.append(ackBox);
      host.append(list);
      const approved = s.approved || [];
      if (approved.length) {
        host.append(el('div', { style: 'margin-top:8px' },
          el('div', { class: 'muted', style: 'font-size:12px' }, 'محفوظ بالفعل:'),
          el('div', { 'data-noi18n': '1', style: 'font-size:13px' }, approved.map((f) => (FIELD_LABELS[f.key] || f.key) + ': ' + f.value).join(' • '))));
      }
      if (s.notes && s.notes.length) host.append(el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, s.notes.join(' • ')));
      if (!canEdit) return;
      const btns = [el('button', { class: 'btn ghost', onclick: async () => {
        try {
          const r = await api('documents/' + full.id + '/suggest', { method: 'POST' });
          if (r && r.reading) toast('بنقرا الصفحات… الاستمارة هتتحدّث لوحدها');
          else if (r && r.needs_ocr) toast(r.message || 'هذا الملف يحتاج قراءة صور، وهي غير مفعَّلة بعد', true);
          renderFields(host, full, canEdit);
        } catch (e) { toast(e.message || String(e), true); }
      } }, 'اقرأ المستند')];
      if (items.length) btns.push(el('button', { class: 'btn', onclick: async () => {
        const chosen = [...rows.entries()].filter(([, v]) => v.chk.checked && String(v.inp.value).trim()).map(([k, v]) => ({ key: k, value: String(v.inp.value).trim(), checked: true }));
        if (!chosen.length) return toast('اختار حقل واحد على الأقل', true);
        const near = nearExpiry();
        if (near && !ackChk.checked) return toast('هذا التاريخ ينتهي خلال ' + near.days + ' يومًا — علّم على الإقرار أدناه الحقول قبل الحفظ.', true);
        try {
          await api('documents/' + full.id + '/fields', { method: 'POST', body: { approved: true, fields: chosen, expiry_ack: !!ackChk.checked } });
          toast('حُفظت الحقول التي وافقت عليها');
          renderFields(host, full, canEdit);
        } catch (e) { toast(e.message || String(e), true); }
      } }, 'احفظ ما وافقت عليه'));
      host.append(el('div', { style: 'display:flex;gap:8px;margin-top:8px;flex-wrap:wrap' }, btns));
    }

    async function openDoc(r) {
      let full = r;
      try { full = await api('documents/' + r.id); } catch (e) { /* نكمل بالبيانات المتاحة */ }
      const box = el('div', {});
      const preview = el('div', { style: 'max-height:62vh;overflow:auto' });
      if (full.is_image) preview.append(el('img', { class: 'dz-doc-prev', src: `/api/documents/${full.id}/file`, alt: full.name }));
      else if (full.is_video) preview.append(el('video', { src: `/api/documents/${full.id}/file`, controls: true, preload: 'metadata' }));
      else if (full.is_pdf) {
        // المعاينة صورة الصفحة نفسها (بتترندر بـgs على السيرفر) — الموظف لازم يقارن الأرقام
        //         بالورقة، وأيقونة الـPDF لا تفيد. والـPDF الكامل يبقى لينك منفصلًا تحتها.
        preview.append(el('img', { class: 'dz-doc-prev', src: `/api/documents/${full.id}/page?p=1`, alt: full.name }));
        preview.append(el('div', { style: 'text-align:center;padding:6px' },
          el('a', { class: 'btn ghost', href: `/api/documents/${full.id}/file`, target: '_blank', rel: 'noopener' }, 'افتح الـPDF كامل')));
      }
      else if (full.kind === 'text') {
        fetch(`/api/documents/${full.id}/file`, { credentials: 'same-origin' }).then((x) => x.text()).then((t) => {
          preview.append(el('pre', { style: 'max-height:50vh;overflow:auto;white-space:pre-wrap;font-size:13px' }, t.slice(0, 20000)));
        }).catch(() => {});
      } else preview.append(el('div', { style: 'text-align:center;padding:18px;display:flex;justify-content:center' }, ico(full.kind, 64)));
      // الحقول المقترحة جانب الصورة/الملف — الموظف بيقارن الرقم بالورقة وهو بيكتبه
      const fieldsBox = el('div', { class: 'dz-doc-fields' });
      box.append(el('div', { class: 'dz-doc-split' },
        el('div', {}, fieldsBox),
        el('div', { class: 'dz-doc-side' }, preview)));
      if (full.is_image) box.append(presetsPanel(full));
      box.append(el('div', { class: 'dz-doc-kv' },
        el('b', {}, 'الكود'), el('span', {}, full.code || ''),
        el('b', {}, 'القسم'), el('span', {}, full.section_title || full.section),
        el('b', {}, 'النوع'), el('span', {}, `${full.kind_label} — ${full.mime || ''}`),
        el('b', {}, 'الأصل'), el('span', { 'data-noi18n': '1' }, full.is_vector ? 'ملف متجه SVG — محفوظ زي ما هو' : `محفوظ بالبايت زي ما اترفع (${fmtSize(full.orig_size || full.size)})`),
        el('b', {}, 'المعاينة'), el('span', {}, full.preview_separate ? `نسخة مضغوطة للعرض (${fmtSize(full.size)}) — ليست بديلًا عن الأصل` : 'نفس الأصل — لا نسخة مضغوطة'),
        (full.variants && full.variants.length) ? el('b', {}, 'نسخ جاهزة') : null,
        (full.variants && full.variants.length) ? el('span', {}, full.variants.map((v) => `${v.preset} ${v.w}×${v.h}`).join(' • ')) : null,
        el('b', {}, 'الحجم'), el('span', {}, fmtSize(full.size)),
        el('b', {}, 'رفعه'), el('span', { 'data-noi18n': '1' }, `${full.uploaded_by_name || full.uploaded_by || ''} • ${fmtDate(full.uploaded_at)}`),
        el('b', {}, 'الوصف'), el('span', { 'data-noi18n': '1' }, full.description || '—'),
        el('b', {}, 'الوسوم'), el('span', { 'data-noi18n': '1' }, (full.tags || []).join('، ') || '—'),
        full.shipment_ref ? el('b', {}, 'مرتبط بنقلة') : null, full.shipment_ref ? el('span', { 'data-noi18n': '1' }, full.shipment_ref) : null,
        full.classify_note ? el('b', {}, 'التصنيف') : null, full.classify_note ? el('span', {}, full.classify_note) : null,
        full.access_count != null ? el('b', {}, 'مرات الوصول') : null, full.access_count != null ? el('span', {}, String(full.access_count)) : null));

      const secMeta = ((st.data && st.data.sections) || []).find((s) => s.key === full.section) || {};
      const canEdit = isAdmin || secMeta.can_upload === true;
      renderFields(fieldsBox, full, canEdit);
      const favAct = el('button', { class: 'btn ghost', onclick: async () => {
        try {
          const res = await api('documents/' + full.id + '/favorite', { method: full.favorite ? 'DELETE' : 'POST' });
          full.favorite = !!res.favorite;
          favAct.textContent = full.favorite ? '★ في المفضلة' : '☆ ضيفها للمفضلة';
          toast(full.favorite ? 'اتضافت للمفضلة' : 'اتشالت من المفضلة');
          load();
        } catch (e) { toast(e.message || String(e), true); }
      } }, full.favorite ? '★ في المفضلة' : '☆ ضيفها للمفضلة');
      const acts = [favAct, el('a', { class: 'btn ghost', href: `/api/documents/${full.id}/file?original=1`, title: 'تنزيل الأصل بالبايت زي ما اترفع' }, 'تنزيل الأصل')];
      if (canEdit) acts.push(el('button', { class: 'btn ghost', onclick: () => openEdit(full) }, 'تعديل البيانات'));
      if (isAdmin) {   // الحذف أدمن بس (قرار محمد 6/12)
        acts.push(el('button', { class: 'btn danger', onclick: async () => {
          if (!(await askConfirm(`حذف المستند "${full.name}" نهائياً؟`))) return;
          try { await api('documents/' + full.id, { method: 'DELETE' }); toast('تم الحذف'); closeModal(); load(); } catch (e) { toast(e.message || String(e), true); }
        } }, 'حذف'));
      }
      modal(full.name, box, acts, 820);
    }

    // ---------- المقاسات الجاهزة لصفحة الهبوط ----------
    // بتتولد في المتصفح (canvas) وبتترفع كنسخة مشتقة؛ الأصل ما بيتلمسش.
    function presetsPanel(full) {
      const wrap = el('div', { class: 'dz-doc-panel' });
      const grid = el('div', { class: 'dz-doc-presets' });
      const note = el('div', { class: 'muted', style: 'font-size:12px' }, 'بضغطة واحدة: نُنشئ نسخة بالمقاس المطلوب، ويبقى الأصل كما هو.');
      wrap.append(el('div', {}, el('h3', {}, 'مقاسات جاهزة لصفحة الهبوط'), note), grid);
      if (full.is_vector) {
        wrap.append(el('div', { class: 'muted', style: 'font-size:12px' }, 'الأصل SVG (متجه) ويُحفظ كما هو. والمقاسات الجاهزة تُجهَّز من نسخة PNG — ارفع PNG من الشعار نفسه إن كنت تحتاج غلافًا أو أيقونة.'));
        return wrap;
      }
      let data = { presets: [], variants: [] };
      let busy = '';

      const draw = () => {
        grid.textContent = '';
        const have = new Map((data.variants || []).map((v) => [v.preset, v]));
        for (const spec of data.presets || []) {
          const v = have.get(spec.key);
          const btn = el('button', { class: 'dz-doc-preset' + (v ? ' on' : ''), onclick: () => { if (!busy) generate(spec); } },
            el('div', { class: 't' }, spec.title),
            el('div', { class: 'd', 'data-noi18n': '1' }, `${spec.w}×${spec.h} • ${spec.note}`),
            v ? el('img', { src: `${v.url}&v=${encodeURIComponent(v.created_at || '')}`, alt: spec.title }) : null,
            el('div', { class: 'st ' + (v ? 'ok' : busy === spec.key ? 'busy' : '') }, busy === spec.key ? 'بيتجهز…' : v ? `متجهز • ${fmtSize(v.size)}` : 'اضغط للتجهيز'),
            v ? el('div', { class: 'acts' },
              el('a', { class: 'btn ghost', href: `${v.url}&dl=1`, onclick: stop }, 'تنزيل'),
              el('button', { class: 'btn ghost', onclick: async (e) => {
                stop(e);
                const link = location.origin + v.url;
                try { await navigator.clipboard.writeText(link); toast('اتنسخ الرابط'); } catch { toast(link); }
              } }, 'نسخ الرابط')) : null);
          grid.append(btn);
        }
      };

      async function generate(spec) {
        busy = spec.key; draw();
        try {
          const src = await fetch(`/api/documents/${full.id}/file?original=1`, { credentials: 'same-origin' });
          if (!src.ok) throw new Error('تعذر قراءة الأصل');
          const blob = await src.blob();
          const out = await makePreset(blob, spec);
          await uploadPreset(full.id, spec, out);
          data = await api('documents/' + full.id + '/presets');
          toast(`«${spec.title}» اتجهز`);
        } catch (e) { toast(e.message || String(e), true); }
        busy = ''; draw();
      }

      api('documents/' + full.id + '/presets').then((d) => { data = d; draw(); }).catch((e) => {
        wrap.append(el('div', { class: 'err', style: 'font-size:12px' }, e.message || String(e)));
      });
      draw();
      return wrap;
    }

    async function makePreset(blob, spec) {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      const cv = document.createElement('canvas'); cv.width = spec.w; cv.height = spec.h;
      const cx = cv.getContext('2d');
      if (spec.fit === 'contain') {
        // الأيقونة: الصورة كلها تبان جوه المربع بخلفية شفافة (من غير قص)
        const sc = Math.min(spec.w / bmp.width, spec.h / bmp.height);
        const dw = Math.max(1, Math.round(bmp.width * sc)), dh = Math.max(1, Math.round(bmp.height * sc));
        cx.drawImage(bmp, Math.round((spec.w - dw) / 2), Math.round((spec.h - dh) / 2), dw, dh);
      } else {
        //         الباقي: قص من النص (cover) ليملأ المقاس من غير تشويه
        const sc = Math.max(spec.w / bmp.width, spec.h / bmp.height);
        const sw = Math.max(1, Math.round(spec.w / sc)), sh = Math.max(1, Math.round(spec.h / sc));
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, spec.w, spec.h);
        cx.drawImage(bmp, Math.round((bmp.width - sw) / 2), Math.round((bmp.height - sh) / 2), sw, sh, 0, 0, spec.w, spec.h);
      }
      if (bmp.close) bmp.close();
      const out = await new Promise((r) => cv.toBlob(r, spec.mime, 0.9));
      if (!out) throw new Error('تعذر تجهيز هذا المقاس');
      return out;
    }

    function uploadPreset(id, spec, blob) {
      return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('POST', `/api/documents/${id}/preset`);
        x.withCredentials = true;
        x.setRequestHeader('x-requested-with', 'app');
        x.setRequestHeader('x-preset', spec.key);
        x.setRequestHeader('x-w', String(spec.w));
        x.setRequestHeader('x-h', String(spec.h));
        x.setRequestHeader('content-type', blob.type || spec.mime);
        x.onload = () => {
          let d = null; try { d = JSON.parse(x.responseText); } catch { d = null; }
          if (x.status >= 200 && x.status < 300) return resolve(d || {});
          reject(new Error((d && d.error) || `فشل تجهيز المقاس (${x.status})`));
        };
        x.onerror = () => reject(new Error('تعذر الاتصال بالسيرفر'));
        x.send(blob);
      });
    }

    async function openEdit(full) {
      const d = st.data || { sections: [] };
      const sec = el('select', {}, (d.sections || []).map((s) => el('option', { value: s.key, selected: full.section === s.key }, s.title)));
      const name = el('input', { type: 'text', value: full.name, style: 'width:100%' });
      const desc = el('textarea', { rows: 3, style: 'width:100%' }, full.description || '');
      const tags = el('input', { type: 'text', value: (full.tags || []).join('، '), placeholder: 'وسوم مفصولة بفاصلة', style: 'width:100%' });
      const ref = el('input', { type: 'text', value: full.shipment_ref || '', placeholder: 'OP-2026-000 أو اتركه فاضي', style: 'width:100%', dir: 'ltr' });   // 2026-12-14: ربط المستند بنقلة
      const box = el('div', {},
        el('label', { class: 'field' }, el('span', {}, 'الاسم'), name),
        el('label', { class: 'field' }, el('span', {}, 'القسم'), sec),
        el('label', { class: 'field' }, el('span', {}, 'الوصف'), desc),
        el('label', { class: 'field' }, el('span', {}, 'الوسوم'), tags),
        el('label', { class: 'field' }, el('span', {}, 'مرتبط بنقلة (كود OP) — المستند بيبقى مرئي للي شايف النقلة بس'), ref));
      modal('تعديل بيانات المستند', box, [el('button', { class: 'btn', onclick: async () => {
        try {
          await api('documents/' + full.id, { method: 'PATCH', body: { name: name.value, section: sec.value, description: desc.value, tags: tags.value, shipment_ref: ref.value } });
          toast('تم الحفظ'); closeModal(); load();
        } catch (e) { toast(e.message || String(e), true); }
      } }, 'حفظ')], 620);
    }

    // ---------- الرفع ----------
    function openUpload() {
      const d = st.data || { sections: [], limits: { normal: 25 * MB, video: 250 * MB } };
      const limits = d.limits || { normal: 25 * MB, video: 250 * MB };
      const inp = el('input', { type: 'file', multiple: true, style: 'display:none' });
      const drop = el('div', { class: 'dz-doc-drop' }, 'اسحب الملفات هنا أو اضغط للاختيار', el('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, `صور / PDF / Word / Excel / نص لحد ${Math.round(limits.normal / MB)} ميجا • فيديو لحد ${Math.round(limits.video / MB)} ميجا`));
      const canUp = (d.sections || []).filter((s) => s.can_upload !== false);
      const secSel = el('select', {}, el('option', { value: '' }, 'تصنيف أوتوماتيك'), canUp.map((s) => el('option', { value: s.key }, s.title)));
      const ship = el('input', { type: 'text', placeholder: 'رقم البوليصة أو الرحلة (للصور والفيديو)', style: 'width:100%' });
      const desc = el('input', { type: 'text', placeholder: 'وصف مختصر (اختياري)', style: 'width:100%' });
      const tags = el('input', { type: 'text', placeholder: 'وسوم مفصولة بفاصلة (اختياري)', style: 'width:100%' });
      const list = el('div', {});
      const box = el('div', {},
        drop, inp,
        el('div', { class: 'field' }, el('span', {}, 'القسم'), secSel,
          (d.sections || []).length !== canUp.length ? el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, 'الورق الرسمي والعقود: الرفع فيها للأدمن والتشغيل فقط.') : null),
        el('div', { class: 'field' }, el('span', {}, 'مرتبط بنقلة'), ship,
          el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, 'تُخزَّن الصور والفيديوهات على السيرفر فقط إن كانت متعلقة بنقلة أو مستند فيه مبالغ. وإلا فاتركها على هاتفك. والصور تُضغط تلقائيًا إلى ١٦٠٠ بكسل كحد أقصى و~٣٠٠ كيلوبايت.')),
        el('div', { class: 'field' }, el('span', {}, 'الوصف'), desc),
        el('div', { class: 'field' }, el('span', {}, 'الوسوم'), tags),
        list);
      drop.onclick = () => inp.click();
      drop.ondragover = (e) => { stop(e); drop.classList.add('hot'); };
      drop.ondragleave = () => drop.classList.remove('hot');
      drop.ondrop = (e) => { stop(e); drop.classList.remove('hot'); start([...(e.dataTransfer ? e.dataTransfer.files : [])]); };
      inp.onchange = () => start([...inp.files]);
      modal('رفع ملفات للمستودع', box, [el('span', { class: 'muted', style: 'font-size:12px' }, 'الرفع بيبدأ فور اختيار الملفات، والنتيجة بتظهر تحت كل ملف.')], 640);

      const ext = (n) => (String(n).match(/\.[^.]+$/) || [''])[0].toLowerCase();
      const VIDEO = VIDEO_EXT;

      function start(files) {
        if (!files.length) return;
        const rows = files.map((f) => {
          const bar = el('i');
          const row = el('div', { class: 'dz-doc-up' }, el('span', { style: 'max-width:45%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, f.name), el('div', { class: 'bar' }, bar), el('span', { class: 'st' }, '…'));
          list.append(row);
          return { f, bar, row, st: row.querySelector('.st') };
        });
        (async () => {
          for (const it of rows) {
            let f = it.f;
            const isVid = VIDEO.includes(ext(f.name));
            const isImg = IMG_EXT.includes(ext(f.name));
            const ref = ship.value.trim();
            if ((isVid || isImg) && !ref && !SHIPMENT_SECTIONS.includes(secSel.value) && !MONEY_SECTIONS.includes(secSel.value) && !MEDIA_SECTIONS.includes(secSel.value)) {
              it.st.textContent = 'لن يُخزَّن';
              it.row.append(el('div', { class: 'err', style: 'font-size:12px;margin-top:4px' }, ERR_MEDIA_POLICY));
              continue;
            }
            const isSvg = ext(f.name) === '.svg';
            //             قرار محمد 7/12: الأصل يُرفع بالبايت كما هو (لا ضغط ولا تحويل صيغة).
            // الضغط بقى «معاينة» نسخة إضافية بعد الرفع — الأصل ما بيتغيّرش.
            if (isImg && isSvg) it.row.append(el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, 'أصل متجه (SVG) — يُحفظ كما هو دون ضغط.'));
            const lim = isVid ? limits.video : limits.normal;
            if (f.size > lim) {
              it.st.textContent = 'مرفوض';
              it.row.append(el('div', { class: 'err', style: 'font-size:12px;margin-top:4px' }, `حجم الملف أكبر من الحد المسموح (${Math.round(lim / MB)} ميجا ${isVid ? 'للفيديو' : 'للملفات'}). قلّل الحجم أو اضغط الفيديو وجرّب تاني.`));
              continue;
            }
            it.st.textContent = 'بيرفع…';
            try {
              const res = await xhrUpload(f, { section: secSel.value, desc: desc.value, tags: tags.value, shipment: ship.value.trim() }, (pct) => { it.bar.style.width = pct + '%'; });
              it.bar.style.width = '100%';
              if (res.duplicate) {
                it.st.textContent = 'موجود بالفعل';
                // المستخدم لازم يعرف إن الملف مكانه ما اتغيّرش — وإلا يفتكر إنه نقله
                const secName = res.current_section_title || res.current_section || '';
                const msg = res.section_unchanged
                  ? `الملف موجود بالفعل في قسم ${secName} — لنقله استخدم «تعديل المستند».`
                  : `الملف موجود بالفعل في قسم ${secName}.`;
                it.row.append(el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, msg));
                continue;
              }
              it.st.textContent = (res.doc && res.doc.section_title) ? 'اتصنّف: ' + res.doc.section_title : 'تم';
              it.row.append(el('div', { class: 'muted', style: 'font-size:12px;margin-top:4px' }, `الأصل محفوظ بالبايت زي ما اترفع (${fmtSize(f.size)})`));
              //               معاينة مضغوطة للعرض فقط — نسخة إضافية، والأصل يبقى كما هو
              if (res.doc && isImg && !isSvg) {
                const want = (res.preview_hint && res.preview_hint.wanted) || f.size > 400 * 1024;
                if (want) {
                  it.st.textContent = 'بيعمل معاينة…';
                  try {
                    const alpha = /\.(png|webp|gif)$/i.test(f.name);
                    const c = await compressImage(f, alpha);
                    await xhrPreview(res.doc.id, c.blob, c.w, c.h);
                    it.row.append(el('div', { class: 'muted', style: 'font-size:12px;margin-top:2px' }, `معاينة للعرض: ${fmtSize(c.blob.size)} (${c.w}×${c.h}) — الأصل زي ما هو`));
                    it.st.textContent = 'تم — الأصل محفوظ';
                  } catch (e) {
                    it.row.append(el('div', { class: 'err', style: 'font-size:12px;margin-top:2px' }, 'الأصل اتحفظ، المعاينة ما اتعملتش: ' + (e.message || String(e))));
                  }
                }
              }
            } catch (e) {
              it.st.textContent = 'فشل';
              it.row.append(el('div', { class: 'err', style: 'font-size:12px;margin-top:4px' }, e.message || String(e)));
            }
          }
          load();
        })();
      }
    }

    function xhrUpload(file, extra, onPct) {
      return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('POST', '/api/documents/upload');
        x.withCredentials = true;
        x.setRequestHeader('x-requested-with', 'app');
        x.setRequestHeader('x-doc-name', encodeURIComponent(file.name));
        x.setRequestHeader('content-type', file.type || 'application/octet-stream');
        if (extra.section) x.setRequestHeader('x-doc-section', extra.section);
        if (extra.desc) x.setRequestHeader('x-doc-desc', encodeURIComponent(extra.desc.slice(0, 500)));
        if (extra.tags) x.setRequestHeader('x-doc-tags', encodeURIComponent(extra.tags.slice(0, 300)));
        if (extra.shipment) x.setRequestHeader('x-doc-shipment', encodeURIComponent(extra.shipment.slice(0, 60)));
        x.upload.onprogress = (e) => { if (e.lengthComputable) onPct(Math.round((e.loaded / e.total) * 100)); };
        x.onload = () => {
          let d = null; try { d = JSON.parse(x.responseText); } catch { d = null; }
          if (x.status >= 200 && x.status < 300) return resolve(d || {});
          reject(new Error((d && d.error) || `فشل الرفع (${x.status})`));
        };
        x.onerror = () => reject(new Error('تعذر الاتصال بالسيرفر'));
        x.send(file);
      });
    }

    function xhrPreview(id, blob, w, h) {
      return new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('POST', `/api/documents/${id}/preview`);
        x.withCredentials = true;
        x.setRequestHeader('x-requested-with', 'app');
        x.setRequestHeader('content-type', blob.type || 'image/jpeg');
        x.onload = () => {
          let d = null; try { d = JSON.parse(x.responseText); } catch { d = null; }
          if (x.status >= 200 && x.status < 300) return resolve(d || {});
          reject(new Error((d && d.error) || `فشل المعاينة (${x.status})`));
        };
        x.onerror = () => reject(new Error('تعذر الاتصال بالسيرفر'));
        x.send(blob);
      });
    }

    // ---------- الصلاحيات ----------
    async function renderPerms() {
      body.textContent = '';
      let d;
      try { d = await api('documents/sections'); } catch (e) { body.append(errBox(e.message)); return; }
      const roles = Object.keys(d.roles || ROLE_LABEL);
      const wrap = el('div', { class: 'card' },
        el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:8px' }, 'المشاهدة والرفع صلاحيتان منفصلتان: يظهر القسم لمن له مشاهدة، والرفع/التعديل لمن له رفع فقط. والورق الرسمي والعقود الرفع فيها للأدمن والتشغيل. والحذف للأدمن وحده في كل الأقسام. والتغيير يُطبَّق فورًا.'));
      for (const s of d.sections) {
        const row = el('div', { style: 'border-bottom:1px solid var(--line,#eee);padding:8px 0' });
        row.append(el('div', { style: 'font-weight:600;margin-bottom:4px' }, s.title));
        const boxes = roles.map((r) => {
          const cb = el('input', { type: 'checkbox', checked: s.roles.includes(r) });
          cb.disabled = r === 'admin';
          cb.onchange = async () => {
            const set = new Set(s.roles);
            if (cb.checked) set.add(r); else set.delete(r);
            try {
              const rep = await api('documents/sections', { method: 'POST', body: { key: s.key, roles: [...set] } });
              s.roles = rep.roles; toast('تم تحديث صلاحية «' + s.title + '»');
            } catch (e) { cb.checked = !cb.checked; toast(e.message || String(e), true); }
          };
          return el('label', { style: 'display:inline-flex;align-items:center;gap:4px;margin-inline-end:12px;font-size:13px' }, cb, r === 'admin' ? 'مدير النظام' : (ROLE_LABEL[r] || r));
        });
        row.append(el('div', {}, el('span', { class: 'muted', style: 'font-size:12px;margin-inline-end:8px' }, 'مشاهدة:'), boxes));
        const upBoxes = roles.map((r) => {
          const cb = el('input', { type: 'checkbox', checked: (s.upload_roles || []).includes(r) });
          cb.disabled = r === 'admin';
          cb.onchange = async () => {
            const set = new Set(s.upload_roles || []);
            if (cb.checked) set.add(r); else set.delete(r);
            try {
              const rep = await api('documents/sections', { method: 'POST', body: { key: s.key, roles: s.roles, upload_roles: [...set] } });
              s.upload_roles = rep.upload_roles; toast('تم تحديث الرفع في «' + s.title + '»');
            } catch (e) { cb.checked = !cb.checked; toast(e.message || String(e), true); }
          };
          return el('label', { style: 'display:inline-flex;align-items:center;gap:4px;margin-inline-end:12px;font-size:13px' }, cb, r === 'admin' ? 'مدير النظام' : (ROLE_LABEL[r] || r));
        });
        row.append(el('div', { style: 'margin-top:4px' }, el('span', { class: 'muted', style: 'font-size:12px;margin-inline-end:8px' }, 'رفع وتعديل:'), upBoxes));
        wrap.append(row);
      }
      body.append(wrap);
    }

    // ---------- التوكنات ----------
    async function renderTokens() {
      body.textContent = '';
      let d;
      try { d = await api('documents/tokens'); } catch (e) { body.append(errBox(e.message)); return; }
      const box = el('div', { class: 'card' });
      box.append(el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:8px' },
        'التوكن بيخلي أي وكيل (أو سكربت) يبحث ويقرا ويحمّل المستندات من غير جلسة مستخدم. حدّد نطاقه بأقسام محددة. التوكن بيظهر مرة واحدة وقت الإنشاء.'));
      const name = el('input', { type: 'text', placeholder: 'اسم التوكن (مثلاً: وكيل الأرشفة)', style: 'flex:1 1 220px;padding:8px;border:1px solid var(--line,#ddd);border-radius:9px' });
      let picked = [];
      const allCb = el('input', { type: 'checkbox', checked: true, onchange: (e) => { if (e.target.checked) { picked = []; drawSecs(); } } });
      const secs = el('div', { style: 'margin:8px 0' }, el('span', { class: 'muted', style: 'font-size:13px;margin-inline-end:8px' }, 'الأقسام:'),
        el('label', { style: 'font-size:13px;margin-inline-end:10px' }, allCb, 'كل الأقسام'));
      const secWrap = el('div', { style: 'display:inline' });
      secs.append(secWrap);
      const drawSecs = () => {
        secWrap.textContent = '';
        for (const s of (st.data && st.data.sections) || []) {
          const cb = el('input', { type: 'checkbox', checked: picked.includes(s.key), disabled: allCb.checked, onchange: (e) => { picked = e.target.checked ? [...picked, s.key] : picked.filter((x) => x !== s.key); } });
          secWrap.append(el('label', { style: 'font-size:13px;margin-inline-end:10px' }, cb, s.title));
        }
      };
      drawSecs();
      const out = el('div', {});
      box.append(el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, name,
        el('button', { class: 'btn', onclick: async () => {
          try {
            const r = await api('documents/tokens', { method: 'POST', body: { name: name.value, sections: picked } });
            st.newToken = r.token; st.newTokenName = name.value;
            name.value = ''; renderTokens();
          } catch (e) { toast(e.message || String(e), true); }
        } }, 'إنشاء توكن')), secs, out);

      const tbl = el('table', { class: 'dz-doc-table' }, el('tr', {}, ['الاسم', 'النطاق', 'أنشأه', 'آخر استخدام', 'مرات', ''].map((x) => el('th', {}, x))));
      for (const t of d.tokens) {
        const tr = el('tr', {},
          el('td', {}, el('span', { 'data-noi18n': '1' }, t.name), t.revoked_at ? el('span', { class: 'badge', style: 'margin-inline-start:6px' }, 'ملغي') : null),
          el('td', {}, t.sections === 'all' ? 'كل الأقسام' : t.sections),
          el('td', {}, t.created_by || ''),
          el('td', {}, t.last_used_at ? fmtDate(t.last_used_at) : '—'),
          el('td', {}, String(t.uses || 0)),
          el('td', {}, t.revoked_at ? '' : el('button', { class: 'btn danger sm', onclick: async () => {
            if (!(await askConfirm('إلغاء التوكن «' + t.name + '»؟ أي وكيل بيستخدمه هيبطّل يشتغل فورًا.'))) return;
            try { await api('documents/tokens/' + t.id, { method: 'DELETE' }); toast('تم الإلغاء'); renderTokens(); } catch (e) { toast(e.message || String(e), true); }
          } }, 'إلغاء التوكن')));
        tbl.append(tr);
      }
      if (!d.tokens.length) tbl.append(el('tr', {}, el('td', { colspan: 6, class: 'muted', style: 'padding:12px' }, 'لا توجد توكنات بعد. أنشئ توكنًا أعلاه لأي وكيل أو سكربت يحتاج قراءة المستندات.')));
      box.append(el('div', { style: 'margin-top:14px;overflow:auto' }, tbl));
      if (st.newToken) body.append(el('div', { class: 'card dz-doc-newtok' },
        el('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' },
        el('div', { style: 'font-weight:700' }, 'توكن جديد' + (st.newTokenName ? ': ' : '') + (st.newTokenName ? '' : ''), st.newTokenName ? el('span', { 'data-noi18n': '1' }, st.newTokenName) : null, ' — احفظه الآن، لن يظهر مرة أخرى'),
          el('div', { style: 'display:flex;gap:6px' },
            el('button', { class: 'btn sm', onclick: async () => {
              try { await navigator.clipboard.writeText(st.newToken); toast('اتنسخ'); } catch { toast('انسخه يدوي من الصندوق', true); }
            } }, 'نسخ'),
            el('button', { class: 'btn sm ghost', onclick: () => { st.newToken = ''; renderTokens(); } }, 'حفظته'))),
        el('div', { class: 'dz-doc-tok', style: 'margin-top:8px' }, st.newToken),
        el('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, 'الاستخدام: Authorization: Bearer <token> على /api/docs-api/search أو /api/docs-api/doc/<id>/file')));
      body.append(box);
    }

    // ---------- سجل الوصول ----------
    async function renderLog() {
      body.textContent = '';
      let d;
      try { d = await api('documents/access'); } catch (e) { body.append(errBox(e.message)); return; }
      const ACT = { view: 'معاينة بيانات', preview: 'معاينة', download: 'تنزيل', upload: 'رفع', update: 'تعديل', delete: 'حذف', search: 'بحث', agent_view: 'وكيل: بيانات', agent_download: 'وكيل: تنزيل', agent_search: 'وكيل: بحث', agent_list: 'وكيل: قائمة', auth_fail: 'توكن مرفوض' };
      const tbl = el('table', { class: 'dz-doc-table' }, el('tr', {}, ['الوقت', 'المستند', 'العملية', 'مين', 'النوع', 'IP'].map((x) => el('th', {}, x))));
      if (!d.rows.length) tbl.append(el('tr', {}, el('td', { colspan: 6, class: 'muted', style: 'padding:12px' }, 'لا توجد عمليات مسجَّلة بعد. وأي فتح أو رفع أو تحميل سيظهر هنا.')));
      for (const r of d.rows) {
        tbl.append(el('tr', {},
          el('td', {}, fmtDate(r.at) + ' ' + String(r.at || '').slice(11, 16)),
          el('td', {}, r.name || (r.doc_id ? '#' + r.doc_id : '—')),
          el('td', {}, ACT[r.action] || r.action),
          el('td', {}, r.actor_name || r.actor || ''),
          el('td', {}, r.actor_kind === 'agent' ? 'وكيل' : 'مستخدم'),
          el('td', {}, r.ip || '')));
      }
      body.append(el('div', { class: 'card' }, el('div', { class: 'muted', style: 'font-size:13px;margin-bottom:8px' }, 'آخر ٣٠٠ عملية على المستودع: من فتح أو حمّل أو رفع أو عدّل، ومتى.'), el('div', { style: 'overflow:auto' }, tbl)));
    }

    drawTabs(); drawBar(); load();
  }

  window.pageDocuments = pageDocuments;
})();
