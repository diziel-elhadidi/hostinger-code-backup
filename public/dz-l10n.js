/* dz-l10n.js — UJ-L10N-TEXT (2026-12-22)
   أدوات مشتركة لكل ملفات الواجهة: المقارنة بين نص **معروض** ونص **خام**.

   القاعدة اللي الملف ده موجود عشانها:
   - h() بتحط `.value` من النص الخام قبل الترجمة ⇒ القيمة مخزّنة وعربية في كل اللغات.
   - h() بتمرّر كل نص ظاهر على tr() ⇒ `.textContent` بيتغيّر مع اللغة.
   فأي مقارنة على النص المعروض لازم تقبل الشكلين (الخام والمترجم).
   المقارنة على `.value` مابتتأثرش — متستخدمش الأدوات دي عليها.

   وdzRaw: نص المستخدم (تعليق، ملاحظة، وصف) مابيتترجمش أبدًا — لأنه مش نص نظام. */
(function (g) {
  'use strict';
  var trFn = function (s) { try { return (typeof g.tr === 'function') ? g.tr(s) : s; } catch (e) { return s; } };
  var S = function (v) { return String(v == null ? '' : v); };

  // نصان متساويان؟ يقبل الشكل الخام والشكل المترجم
  function dzTxEq(shown, raw) {
    var a = S(shown).trim(), b = S(raw).trim();
    if (a === b) return true;
    if (!b) return false;
    return a === S(trFn(b)).trim();
  }

  // النص المعروض بيحتوي على النص الخام (أو شكله المترجم)؟
  function dzTxHas(shown, raw) {
    var a = S(shown), b = S(raw);
    if (!b) return false;
    if (a.indexOf(b) >= 0) return true;
    var t = S(trFn(b));
    return t !== b && a.indexOf(t) >= 0;
  }

  // نص مستخدم — عُقدة نص خام بتفوت على h() من غير tr()
  function dzRaw(v) { return document.createTextNode(S(v)); }

  function _span(dir, v) {
    var el = document.createElement('span');
    el.setAttribute('dir', dir);
    el.style.unicodeBidi = 'isolate';
    el.appendChild(document.createTextNode(S(v)));
    return el;
  }

  // نص حر (اسم · ملاحظة · رسالة · عنوان): الاتجاه من أول محرف قوي — عربي يمين، إنجليزي شمال.
  function dzUser(v) { return _span('auto', v); }

  // معرّف (لوحة · كود · اسم مستخدم · عملة): اتجاه **ثابت** شمال، مش محسوب من القيمة.
  // السبب: لوحة «1897 ط و ع» ولوحة «ط و ع 1897» لازم يتعرضوا بنفس الاتجاه، وإلا نفس العمود
  // بيطلع مقلوب في صف ومستقيم في صف — وقراية لوحة غلط = شاحنة غلط.
  function dzIdent(v) { return _span('ltr', v); }

  // ربط أجزاء (نصوص أو عُقد) بفاصل — بديل join(' • ') لما يكون جزء منهم معرّف محتاج عزل اتجاه.
  // بيرجّع DocumentFragment، فبيتحط في h() كطفل واحد.
  function dzJoin(parts, sep) {
    var frag = document.createDocumentFragment(), out = [], i, j, p;
    for (i = 0; i < (parts || []).length; i++) {
      p = parts[i];
      if (p == null || p === '' || p === false) continue;
      if (Array.isArray(p)) { for (j = 0; j < p.length; j++) { if (p[j] == null || p[j] === '') continue; out.push(p[j].nodeType ? p[j] : document.createTextNode(S(p[j]))); } continue; }
      out.push(p.nodeType ? p : document.createTextNode(S(p)));
    }
    for (i = 0; i < out.length; i++) { if (i) frag.appendChild(document.createTextNode(sep == null ? ' • ' : sep)); frag.appendChild(out[i]); }
    return frag;
  }

  g.dzTxEq = dzTxEq; g.dzTxHas = dzTxHas; g.dzRaw = dzRaw; g.dzUser = dzUser; g.dzIdent = dzIdent; g.dzJoin = dzJoin;
  if (typeof module !== 'undefined' && module.exports) module.exports = { dzTxEq: dzTxEq, dzTxHas: dzTxHas, dzRaw: dzRaw, dzUser: dzUser, dzIdent: dzIdent, dzJoin: dzJoin };
})(typeof window !== 'undefined' ? window : globalThis);
