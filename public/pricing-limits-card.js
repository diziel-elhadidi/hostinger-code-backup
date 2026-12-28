/* ============================================================================
   pricing-limits-card.js — ٢٨ ديسمبر ٢٠٢٦
   بطاقة إعدادات التسعير المرن على شاشة التسعير (مؤقتة لحد جلسة التسعير):
     أقل مسافة محاسبة · بداية تطبيق السقف · سقف السعر · أقل سعر للنقلة
   بتقرا القيم من GET /api/pricing وبتكتب بـ PUT /api/pricing (نفس مسار الشاشة).
   بتستخدم نفس كلاسات الشاشة (card · row · f · mut · input · button) عشان تبان جزء منها،
   ومفيش أي ستايل جوه الملف غير المسافات الصغيرة.
   ========================================================================== */
(function () {
  'use strict';
  var AREA = { 'x-app-area': 'staff', 'x-requested-with': 'app' };
  var FIELDS = [
    ['min_km', 'أقل مسافة محاسبة (كم)'],
    ['price_cap_from_km', 'بداية تطبيق السقف (كم)'],
    ['price_cap_amount', 'سقف السعر (جنيه)'],
    ['min_trip_price', 'أقل سعر للنقلة (جنيه)']
  ];

  function call(path, opts) {
    return fetch(path, Object.assign({
      credentials: 'include', cache: 'no-store',
      headers: Object.assign({ 'content-type': 'application/json' }, AREA)
    }, opts || {})).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || d.message || ('HTTP ' + r.status));
        return d;
      });
    });
  }

  function build() {
    var box = document.createElement('div');
    box.className = 'card';
    box.id = 'pl-card';
    var html = '<h3>إعدادات التسعير المرن</h3>' +
      '<div class="mut" style="margin:-4px 0 12px">مؤقتة لحد جلسة التسعير. بتتحفظ في إعدادات التسعير وبتتطبق على أي حساب جديد.</div>' +
      '<div class="row">';
    FIELDS.forEach(function (f) {
      html += '<div class="f"><label for="pl-' + f[0] + '">' + f[1] + '</label>' +
        '<input id="pl-' + f[0] + '" inputmode="decimal"></div>';
    });
    html += '<div class="f" style="flex:0 0 auto"><label>&nbsp;</label>' +
      '<button id="pl-save" type="button">حفظ</button></div></div>' +
      '<div class="mut" id="pl-msg" style="margin-top:10px"></div>';
    box.innerHTML = html;

    var msg = box.querySelector('#pl-msg');
    function show(t, ok) { msg.textContent = t; msg.className = ok ? 'grn' : 'err'; }

    call('/api/pricing').then(function (cfg) {
      FIELDS.forEach(function (f) {
        var v = cfg[f[0]];
        box.querySelector('#pl-' + f[0]).value = (v === undefined || v === null) ? '' : v;
      });
    }).catch(function (e) { show('مش قادر أقرا الإعدادات: ' + e.message, false); });

    box.querySelector('#pl-save').onclick = function () {
      show('بيتحفظ…', true);
      call('/api/pricing').then(function (cur) {
        FIELDS.forEach(function (f) {
          var el = box.querySelector('#pl-' + f[0]);
          var n = Number(String(el.value).trim());
          if (!isFinite(n)) throw new Error(f[1] + ': اكتب رقم');
          cur[f[0]] = n;
        });
        return call('/api/pricing', { method: 'PUT', body: JSON.stringify(cur) });
      }).then(function () { show('اتحفظ ✓', true); })
        .catch(function (e) { show(e.message, false); });
    };
    return box;
  }

  // البطاقة بتتحط جوه تبويب «الإعدادات» بتاع الشاشة، وبتترجع تتحط لو الشاشة أعادت الرسم
  function place() {
    var main = document.getElementById('main');
    if (!main) return;
    var tab = document.querySelector('.tab.on');
    var onCfg = !!(tab && tab.dataset && tab.dataset.t === 'cfg');
    var box = document.getElementById('pl-card');
    if (onCfg) {
      if (!box) box = build();
      if (box.parentNode !== main) main.appendChild(box);
    } else if (box && box.parentNode) {
      box.parentNode.removeChild(box);
    }
  }

  function start() {
    place();
    var tabs = document.getElementById('tabs'), main = document.getElementById('main');
    var obs = new MutationObserver(function () { place(); });
    if (tabs) obs.observe(tabs, { attributes: true, subtree: true, attributeFilter: ['class'] });
    if (main) obs.observe(main, { childList: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
