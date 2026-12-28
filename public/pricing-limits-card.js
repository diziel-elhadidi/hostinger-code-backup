/* ============================================================================
   pricing-limits-card.js — ٢٨ ديسمبر ٢٠٢٦
   بطاقة إعدادات التسعير المرن على شاشة التسعير (مؤقتة لحد جلسة التسعير):
     أقل مسافة محاسبة · بداية تطبيق السقف · سقف السعر · أقل سعر للنقلة
   بتقرا القيم من GET /api/pricing وبتكتب بـ PUT /api/pricing (نفس مسار الشاشة).
   الملف مستقل: مفيش اعتماد على دوال الصفحة، عشان يشتغل في أي نسخة من الشاشة.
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
    box.setAttribute('dir', 'rtl');
    box.style.cssText = 'margin:16px;padding:16px;border:1px solid #d0d7de;border-radius:8px';
    var html = '<h3 style="margin:0 0 4px">إعدادات التسعير المرن</h3>' +
      '<div class="mut" style="margin-bottom:10px">مؤقتة لحد جلسة التسعير. بتتحفظ في إعدادات التسعير وتتطبق على أي حساب جديد.</div>';
    FIELDS.forEach(function (f) {
      html += '<div class="f" style="margin:6px 0"><label for="pl-' + f[0] + '">' + f[1] + '</label> ' +
        '<input id="pl-' + f[0] + '" inputmode="decimal" style="width:140px"></div>';
    });
    html += '<div style="margin-top:10px"><button id="pl-save" type="button">حفظ</button> <span id="pl-msg" class="mut"></span></div>';
    box.innerHTML = html;
    document.body.appendChild(box);

    var msg = box.querySelector('#pl-msg');
    function show(t, ok) { msg.textContent = t; msg.style.color = ok ? '#1a7f37' : '#cf222e'; }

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
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
