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

  // نص مستخدم معزول اتجاهيًا: اللوحة/الاسم/العنوان مابيتقلبوش لما يتحطوا وسط نص عربي.
  // dir=auto + unicode-bidi:isolate = النص بيتعرض بترتيب حروفه هو، واللي حواليه مابيأثرش عليه.
  function dzUser(v) {
    var el = document.createElement('span');
    el.setAttribute('dir', 'auto');
    el.style.unicodeBidi = 'isolate';
    el.appendChild(document.createTextNode(S(v)));
    return el;
  }

  g.dzTxEq = dzTxEq; g.dzTxHas = dzTxHas; g.dzRaw = dzRaw; g.dzUser = dzUser;
  if (typeof module !== 'undefined' && module.exports) module.exports = { dzTxEq: dzTxEq, dzTxHas: dzTxHas, dzRaw: dzRaw, dzUser: dzUser };
})(typeof window !== 'undefined' ? window : globalThis);
