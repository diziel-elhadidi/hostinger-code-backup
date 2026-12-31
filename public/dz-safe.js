'use strict';
// ============================================================================
// public/dz-safe.js — مُطهِّر HTML واحد للواجهة (XSS)
//   ٣١ ديسمبر ٢٠٢٦: كل مكان بيحط HTML جاي من السيرفر (نص تقرير، اسم، ملاحظة، عنوان) لازم يعدّي من هنا.
//   المبدأ: قايمة سماح للتاجات (مفيش script/iframe/object)، وشيل أي سمة on*، ومنع أي سكيمة خطرة
//   في href/src (javascript: · data: · vbscript: · blob: · file:).
//   بيشتغل في المتصفح (window.dzSafe) وفي نود (module.exports) — عشان الفحص يختبره هو نفسه.
// ============================================================================
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzSafe = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const ALLOW = ['p', 'br', 'b', 'strong', 'i', 'em', 'u', 's', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'blockquote', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'span', 'div', 'a', 'img', 'small', 'mark', 'sub', 'sup'];
  const URL_ATTRS = /^(href|src|xlink:href|action|formaction|srcdoc|poster|background)$/;
  const SAFE_URL = /^\s*(https?:|mailto:|tel:|\/|#|\.\/|\.\.\/)/i;
  const BAD_URL = /^\s*(javascript|data|vbscript|blob|file):/i;

  // بيرجّع HTML نضيف. doc اختياري (للفحص) — في المتصفح بياخده من DOMParser.
  function sanitize(markup, opts) {
    const o = opts || {};
    const allow = new Set((o.allow && o.allow.length ? o.allow : ALLOW).map((x) => String(x).toLowerCase()));
    const doc = o.doc || (typeof DOMParser !== 'undefined' ? new DOMParser().parseFromString('<div id="dzr"></div>', 'text/html') : null);
    if (!doc) return '';
    const host = doc.createElement('div');
    host.innerHTML = String(markup == null ? '' : markup);
    const walk = (el) => {
      for (const child of [...el.children]) {
        const tag = String(child.tagName || '').toLowerCase();
        if (!allow.has(tag)) { child.remove(); continue; }
        for (const at of [...child.attributes]) {
          const n = String(at.name || '').toLowerCase(), v = String(at.value || '');
          if (n.slice(0, 2) === 'on') { child.removeAttribute(at.name); continue; }
          if (URL_ATTRS.test(n) && (BAD_URL.test(v) || !SAFE_URL.test(v))) { child.removeAttribute(at.name); continue; }
          if (n === 'srcdoc' || n === 'formaction') child.removeAttribute(at.name);
        }
        walk(child);
      }
    };
    walk(host);
    return host.innerHTML;
  }

  // helper جاهز للاستخدام: el.innerHTML = dzSafe.html(markup)
  function setHtml(el, markup, opts) { if (el) el.innerHTML = sanitize(markup, opts); return el; }

  return { sanitize, setHtml, ALLOW };
});
