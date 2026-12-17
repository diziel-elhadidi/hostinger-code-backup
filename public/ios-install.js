/* 2026-12-15 (main): إرشاد تثبيت الـPWA على آيفون.
   آبل مش بتدعم beforeinstallprompt، وكروم على آيفون مش بيثبّت — فالسطر بيظهر على سفاري بس، وبالاسم.
   القاعدة: أي فشل هنا ما يكسرش الصفحة — كل حاجة جوّه try/catch، ومفيش أي اعتماد عليها في باقي الموقع. */
(function () {
  try {
    var ua = navigator.userAgent || '';
    var iOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    if (!iOS) return;
    var safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser/.test(ua);
    if (!safari) return;
    var standalone = false;
    try { standalone = window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches); } catch (e) {}
    if (standalone) return;
    var K = 'dz-ios-install-hint';
    try { if (localStorage.getItem(K) === '1') return; } catch (e) {}
    function show() {
      try {
        if (!document.body || document.getElementById('dz-ios-hint')) return;
        var d = document.createElement('div');
        d.id = 'dz-ios-hint';
        d.setAttribute('role', 'note');
        d.style.cssText = 'position:fixed;inset-inline:10px;bottom:12px;z-index:2147483000;background:#0B2240;color:#fff;border-radius:14px;padding:12px 46px 12px 14px;font:15px/1.7 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;box-shadow:0 8px 26px rgba(0,0,0,.28);direction:rtl;text-align:right';
        var b = document.createElement('b');
        b.style.cssText = 'display:block;font-weight:700;margin-bottom:2px';
        b.textContent = 'ثبّت التطبيق على آيفون';
        var t = document.createElement('div');
        t.style.cssText = 'opacity:.92;font-size:14px';
        t.textContent = 'من سفاري: زر المشاركة ← إضافة إلى الشاشة الرئيسية.';
        var x = document.createElement('button');
        x.type = 'button';
        x.setAttribute('aria-label', 'إغلاق');
        x.textContent = '×';
        x.style.cssText = 'position:absolute;inset-inline-end:8px;top:8px;width:32px;height:32px;border:0;border-radius:50%;background:rgba(255,255,255,.16);color:#fff;font-size:20px;line-height:1;cursor:pointer';
        x.onclick = function () { try { localStorage.setItem(K, '1'); } catch (e) {} try { d.remove(); } catch (e) {} };
        d.appendChild(b);
        d.appendChild(t);
        d.appendChild(x);
        document.body.appendChild(d);
      } catch (e) {}
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
  } catch (e) {}
})();
