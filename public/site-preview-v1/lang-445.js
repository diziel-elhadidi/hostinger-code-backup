// بند ٤٤٥: لغة صفحة الهبوط — اكتشاف تلقائي من لغة المتصفح، وزر تبديل ظاهر، واختيار المستخدم بيكسب ويتحفظ.
// القاعدة: الاختيار اليدوي فوق أي اكتشاف. لو المستخدم اختار إنجليزي على متصفح عربي، يفضل إنجليزي.
(function () {
  var KEY = 'dz_lang';
  var path = (location.pathname || '/').replace(/\/+$/, '') || '/';
  var isEn = /^\/en(\/|$)/.test(path) || /^en\.html$/.test(path);
  var isAr = !isEn && (path === '/' || path === '/index.html' || /^\/ar(\/|$)/.test(path) || /^ar\.html$/.test(path));

  function saved() {
    try { var v = localStorage.getItem(KEY); if (v === 'ar' || v === 'en') return v; } catch (e) {}
    var m = String(document.cookie || '').match(/(?:^|;\s*)dz_lang=(ar|en)/);
    return m ? m[1] : null;
  }
  function save(v) {
    try { localStorage.setItem(KEY, v); } catch (e) {}
    try { document.cookie = KEY + '=' + v + ';path=/;max-age=31536000;SameSite=Lax'; } catch (e) {}
  }
  function go(v) {
    var q = location.search || '';
    if (v === 'en' && isAr) location.replace('/en' + q);
    else if (v === 'ar' && isEn) location.replace('/' + q);
  }

  var chosen = saved();
  if (chosen) { save(chosen); go(chosen); }   // الاختيار المحفوظ بيكسب على أي اكتشاف
  else {
    var lang = String(navigator.language || navigator.userLanguage || 'ar').toLowerCase();
    go(lang.indexOf('ar') === 0 ? 'ar' : 'en');   // مفيش اختيار محفوظ → لغة المتصفح
  }

  // زر التبديل: أي ضغطة بتتحفظ وبتغلب الاكتشاف من هنا ورايح
  function wire() {
    var links = document.querySelectorAll('a[data-dz-lang], a[hreflang="ar"], a[hreflang="en"], a[href="/en"], a[href="/en/"], a[href="/ar"], a[href="/ar/"]');
    Array.prototype.forEach.call(links, function (a) {
      a.addEventListener('click', function () {
        var t = a.getAttribute('data-dz-lang') || a.getAttribute('hreflang') || (/^\/en/.test(a.getAttribute('href') || '') ? 'en' : 'ar');
        if (t === 'ar' || t === 'en') save(t);
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();
})();
