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

  // D4: أدوات الفلاتر في درج واحد، وقائمة الطلبات تبقى أول شيء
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

  // 2026-12-21: ارتفاع هيدر الموبايل الحقيقي في متغيّر CSS — شريط الأقسام بيلزق تحته بالظبط
  function topH() {
    var m = document.querySelector('.mtop');
    var h = m ? Math.round(m.getBoundingClientRect().height) : 0;
    if (h > 0) document.documentElement.style.setProperty('--dz-mtop-h', h + 'px');
  }

  // 2026-12-21: عرض أول عمود في كل جدول — العمود التاني بيلزق بعده وإنت بتسحب الجدول أفقي
  function colW() {
    var ts = document.querySelectorAll('.tbl table');
    for (var i = 0; i < ts.length; i++) {
      var th = ts[i].querySelector('thead th');
      if (!th) continue;
      var w = Math.round(th.getBoundingClientRect().width);
      if (w > 0) ts[i].style.setProperty('--dz-c1w', w + 'px');
    }
  }

  function run() {
    try { topH(); } catch (e) {}
    try { colW(); } catch (e) {}
    try { foldDash(); } catch (e) {}
    try { foldOps(); } catch (e) {}
    try { guideToMenu(); } catch (e) {}
  }
  var t = null;
  function soon() { clearTimeout(t); t = setTimeout(run, 350); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', soon);
  else soon();
  window.addEventListener('hashchange', soon);
  window.addEventListener('resize', soon);
  // أُزيل MutationObserver (2026-12-06): كان بيعيد ترتيب الصفحة مع كل تغيير فيلفّ في حلقة على الموبايل ويعلّق التطبيق
})();
