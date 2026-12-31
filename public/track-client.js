/* track-client.js — خط زمني واحد للعميل من لحظة الطلب لحد القفل (UJ-TRACK-CLIENT-ONE-TIMELINE)
   مراحل: الطلب · مراجعة ديزل · السعر والعرض · الإسناد · التحميل · التسليم · القفل.
   دالة نقية render(data) → HTML: تتختبر من غير متصفح. */
(function (root) {
  'use strict';
  var STAGES = [
    { key: 'created', label: 'الطلب' },
    { key: 'review', label: 'مراجعة ديزل' },
    { key: 'quote', label: 'السعر والعرض' },
    { key: 'assign', label: 'الإسناد' },
    { key: 'load', label: 'التحميل' },
    { key: 'deliver', label: 'التسليم' },
    { key: 'close', label: 'القفل' }
  ];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function when(iso) {
    if (!iso) return '';
    var d = new Date(iso); if (isNaN(d.getTime())) return '';
    try { return d.toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return String(iso); }
  }
  function render(data) {
    var d = data || {};
    var given = d.stages || [];
    var byKey = {}; given.forEach(function (s) { if (s && s.key) byKey[s.key] = s; });
    var current = String(d.current || '');
    var rows = STAGES.map(function (st, i) {
      var g = byKey[st.key] || {};
      var done = !!g.at || g.done === true;
      var isCurrent = current === st.key || (!current && !done && i > 0 && (byKey[STAGES[i - 1].key] || {}).at);
      var cls = done ? 'done' : (isCurrent ? 'current' : 'todo');
      return '<li class="st ' + cls + '"><span class="dot"></span>' +
        '<div class="st-body"><div class="st-lbl">' + esc(st.label) + '</div>' +
        '<div class="st-when">' + (done ? esc(when(g.at)) : (isCurrent ? 'دلوقتي' : 'لسه')) + '</div>' +
        (g.note ? '<div class="st-note">' + esc(g.note) + '</div>' : '') +
        '</div></li>';
    }).join('');
    var doneCount = STAGES.filter(function (st) { return (byKey[st.key] || {}).at; }).length;
    return '<div class="tl" dir="rtl">' +
      '<div class="tl-head"><h2>رحلة الطلب ' + esc(d.code || '') + '</h2>' +
      '<div class="tl-sub" role="status" aria-live="polite">' + esc(d.status || '') + ' · ' + doneCount + ' من ' + STAGES.length + ' مراحل</div></div>' +
      '<ol class="tl-list">' + rows + '</ol>' +
      '<div class="tl-foot">كل المراحل من مصدر واحد — نفس الترتيب اللي بيشوفه فريق ديزل.</div>' +
      '</div>';
  }
  var api = { render: render, STAGES: STAGES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TrackClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
