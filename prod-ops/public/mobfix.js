/* mobfix.js — إصلاحات موبايل 390/360 لبوابة الموظفين (D4/D7) — 2026-12-05 */
(function () {
  'use strict';
  var MOB = function () { return window.innerWidth <= 520; };

  function mkDetails(text) {
    var d = document.createElement('details');
    d.className = 'dz-fold';
    var s = document.createElement('summary');
    s.textContent = text;
    d.appendChild(s);
    return d;
  }

  // D7: طي بلوكات التحذير فوق لوحة التحكم في شريط سطر واحد
  function foldDash() {
    if (!MOB()) return;
    var main = document.querySelector('main');
    if (!main || main.querySelector('.dz-fold')) return;
    var hero = main.querySelector('.dz-top-wrap');
    if (!hero) return;
    var before = [];
    var n = hero.previousElementSibling;
    while (n) { before.push(n); n = n.previousElementSibling; }
    if (before.length < 2) return;
    var d = mkDetails('تنبيهات الأمان وإطار البيانات التجريبية — اضغط للتفاصيل');
    main.insertBefore(d, before[before.length - 1]);
    for (var i = before.length - 1; i >= 0; i--) d.appendChild(before[i]);
  }

  // D4: أدوات الفلاتر في درج واحد، وقايمة الطلبات تبقى أول حاجة
  function foldOps() {
    if (!MOB()) return;
    var main = document.querySelector('main');
    if (!main || main.querySelector('.dz-fold')) return;
    var head = main.querySelector(':scope > .head');
    var bar = main.querySelector(':scope > .bar');
    if (!head || !bar) return;
    var list = bar.nextElementSibling;
    var d = mkDetails('فلاتر وأدوات — اضغط للفتح');
    main.insertBefore(d, head);
    d.appendChild(head);
    d.appendChild(bar);
    if (list) main.insertBefore(list, d.nextSibling);
  }

  // نقل زر «دليل الخطوات» من الهيدر للقائمة الجانبية على الموبايل
  function guideToMenu() {
    if (!MOB()) return;
    var side = document.querySelector('.side');
    var g = document.querySelector('.dz-guide-hb');
    if (!side || !g || side.querySelector('.mob-guide')) return;
    var a = document.createElement('a');
    a.className = 'mob-guide';
    a.href = 'javascript:void 0';
    a.textContent = 'دليل الخطوات';
    a.addEventListener('click', function (e) { e.preventDefault(); g.click(); });
    side.appendChild(a);
  }

  function run() {
    try { foldDash(); } catch (e) {}
    try { foldOps(); } catch (e) {}
    try { guideToMenu(); } catch (e) {}
  }
  var t = null;
  function soon() { clearTimeout(t); t = setTimeout(run, 350); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', soon);
  else soon();
  window.addEventListener('hashchange', soon);
  // أُزيل MutationObserver (2026-12-06): كان بيعيد ترتيب الصفحة مع كل تغيير فيلفّ في حلقة على الموبايل ويعلّق التطبيق
})();
