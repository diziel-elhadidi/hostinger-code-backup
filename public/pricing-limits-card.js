/* ============================================================================
   pricing-limits-card.js — ٢٨ ديسمبر ٢٠٢٦
   بطاقة إعدادات التسعير المرن على شاشة التسعير (مؤقتة لحد جلسة التسعير):
     أقل مسافة محاسبة · بداية تطبيق السقف · سقف السعر · أقل سعر للنقلة
   بتقرا القيم من GET /api/pricing وبتكتب بـ PUT /api/pricing (نفس مسار الشاشة).
   بتستخدم نفس كلاسات الشاشة (card · row · f · mut · input · button) عشان تبان جزء منها.
   كل نص فيها بيتولد بلغتين (عربي/إنجليزي) واللغة بتتاخد من lang بتاع الصفحة —
   قاعدة محمد: البند الجديد مايتولدش بلغة واحدة.

   شكل الـAPI الحقيقي (server.js:2093-2095):
     GET  /api/pricing  ⇒  { config: {...الإعداد كله...}, places: [...], round_steps: [...], can_edit: true }
     PUT  /api/pricing  ⇒  الجسم هو الإعداد نفسه مسطّح (السيرفر بيعمل PR.clean على الجسم)،
                           مش { config: ... } — الشاشة نفسها بتبعت cfg بعد ما تقرا d.config.
   ========================================================================== */
(function () {
  'use strict';
  var doc = (typeof document !== 'undefined') ? document : null;
  var AREA = { 'x-app-area': 'staff', 'x-requested-with': 'app' };
  var EN = !!(doc && doc.documentElement && String(doc.documentElement.getAttribute('lang') || 'ar').toLowerCase().indexOf('en') === 0);

  var TXT = {
    title: { ar: 'إعدادات التسعير المرن', en: 'Flexible pricing limits' },
    note: { ar: 'مؤقتة لحد جلسة التسعير. بتتحفظ في إعدادات التسعير وبتتطبق على أي حساب جديد.', en: 'Temporary until the pricing session. Saved in the pricing settings and applied to every new quote.' },
    save: { ar: 'حفظ', en: 'Save' },
    saving: { ar: 'بيتحفظ…', en: 'Saving…' },
    saved: { ar: 'تم الحفظ ✓', en: 'Saved ✓' },
    readFail: { ar: 'تعذّرت قراءة الإعدادات: ', en: 'Could not read the settings: ' },
    needNumber: { ar: ': اكتب رقم', en: ': enter a number' },
    readOnly: { ar: 'تعديل التسعير للإدارة فقط — الأرقام للعرض.', en: 'Only admin can change pricing — numbers are shown read-only.' },
    fields: [
      { key: 'min_km', ar: 'أقل مسافة محاسبة (كم)', en: 'Minimum billable distance (km)' },
      { key: 'price_cap_from_km', ar: 'بداية تطبيق السقف (كم)', en: 'Price cap applies from (km)' },
      { key: 'price_cap_amount', ar: 'سقف السعر (جنيه)', en: 'Price cap (EGP)' },
      { key: 'min_trip_price', ar: 'أقل سعر للنقلة (جنيه)', en: 'Minimum trip price (EGP)' }
    ]
  };
  function t(x) { return EN ? x.en : x.ar; }

  // الإعداد جوه cfg.config في الرد الحقيقي. أي رد مسطّح (محاكاة قديمة) بيتقرا كمان.
  function cfgOf(d) {
    if (d && typeof d === 'object' && d.config && typeof d.config === 'object' && !Array.isArray(d.config)) return d.config;
    return (d && typeof d === 'object' && !Array.isArray(d)) ? d : {};
  }

  // جسم الحفظ: الإعداد مسطّح (نسخة، من غير تعديل الرد الأصلي) + الأربع قيم.
  function payloadOf(getResp, values) {
    var cfg = {};
    var src = cfgOf(getResp);
    Object.keys(src).forEach(function (k) { cfg[k] = src[k]; });
    Object.keys(values || {}).forEach(function (k) { cfg[k] = values[k]; });
    return cfg;
  }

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
    var box = doc.createElement('div');
    box.className = 'card';
    box.id = 'pl-card';
    var html = '<h3>' + t(TXT.title) + '</h3>' +
      '<div class="mut" style="margin:-4px 0 12px">' + t(TXT.note) + '</div>' +
      '<div class="row">';
    TXT.fields.forEach(function (f) {
      html += '<div class="f"><label for="pl-' + f.key + '">' + t(f) + '</label>' +
        '<input id="pl-' + f.key + '" inputmode="decimal"></div>';
    });
    html += '<div class="f" style="flex:0 0 auto"><label>&nbsp;</label>' +
      '<button id="pl-save" type="button">' + t(TXT.save) + '</button></div></div>' +
      '<div class="mut" id="pl-msg" style="margin-top:10px"></div>';
    box.innerHTML = html;

    var msg = box.querySelector('#pl-msg');
    var btn = box.querySelector('#pl-save');
    function show(x, ok) { msg.textContent = x; msg.className = ok ? 'grn' : 'err'; }

    call('/api/pricing').then(function (resp) {
      var cfg = cfgOf(resp);
      TXT.fields.forEach(function (f) {
        var v = cfg[f.key];
        box.querySelector('#pl-' + f.key).value = (v === undefined || v === null) ? '' : v;
      });
      // can_edit=false (مش إدارة): الأرقام تتعرض للقراية بس، والزر يتقفل
      if (resp && resp.can_edit === false) {
        TXT.fields.forEach(function (f) { box.querySelector('#pl-' + f.key).disabled = true; });
        btn.disabled = true;
        show(t(TXT.readOnly), false);
      }
    }).catch(function (e) { show(t(TXT.readFail) + e.message, false); });

    btn.onclick = function () {
      show(t(TXT.saving), true);
      call('/api/pricing').then(function (cur) {
        var values = {};
        TXT.fields.forEach(function (f) {
          var el = box.querySelector('#pl-' + f.key);
          var n = Number(String(el.value).trim());
          if (String(el.value).trim() === '' || !isFinite(n)) throw new Error(t(f) + t(TXT.needNumber));
          values[f.key] = n;
        });
        return call('/api/pricing', { method: 'PUT', body: JSON.stringify(payloadOf(cur, values)) });
      }).then(function () { show(t(TXT.saved), true); })
        .catch(function (e) { show(e.message, false); });
    };
    return box;
  }

  // البطاقة بتتحط جوه تبويب «الإعدادات» بتاع الشاشة، وبتترجع تتحط لو الشاشة أعادت الرسم
  function place() {
    var main = doc.getElementById('main');
    if (!main) return;
    var tab = doc.querySelector('.tab.on');
    var onCfg = !!(tab && tab.dataset && tab.dataset.t === 'cfg');
    var box = doc.getElementById('pl-card');
    if (onCfg) {
      if (!box) box = build();
      if (box.parentNode !== main) main.appendChild(box);
    } else if (box && box.parentNode) {
      box.parentNode.removeChild(box);
    }
  }

  function start() {
    place();
    var tabs = doc.getElementById('tabs'), main = doc.getElementById('main');
    var obs = new MutationObserver(function () { place(); });
    if (tabs) obs.observe(tabs, { attributes: true, subtree: true, attributeFilter: ['class'] });
    if (main) obs.observe(main, { childList: true });
  }

  // في المتصفح: التركيب على الشاشة. في نود (الاختبار): تصدير الدالتين النقيتين بس.
  if (!doc) { if (typeof module !== 'undefined' && module.exports) module.exports = { cfgOf: cfgOf, payloadOf: payloadOf, TXT: TXT }; return; }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start);
  else start();
})();
