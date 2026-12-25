/* radar-client.js — شاشة «خريطة الرادار» للعميل (UJ-RADAR-CLIENT-SCREEN)
   بتعرض: دوائر المسافة · كام عربية متاحة الآن · أقرب شاحنة بالكيلو · آخر تحديث.
   دالة نقية: بتاخد بيانات الرادار وبترجّع HTML — عشان تتختبر من غير متصفح. */
(function (root) {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function km(x) { return (Math.round((+x || 0) * 10) / 10).toLocaleString('en-US'); }
  function ago(min) {
    if (min == null) return 'مفيش موقع';
    if (min < 1) return 'دلوقتي';
    if (min < 60) return 'آخر تحديث قبل ' + Math.round(min) + ' دقيقة';
    var h = Math.round(min / 60);
    if (h < 24) return 'آخر تحديث قبل ' + h + ' ساعة';
    return 'آخر تحديث قبل ' + Math.round(h / 24) + ' يوم';
  }
  // UJ-RADAR-TRUCKS-AS-DOTS (قرار محمد ٢٥ ديسمبر): العربيات نقط على الدواير بمسافتها واتجاهها.
  var CX = 150, CY = 150, RMAX = 138;
  function dots(data) {
    var d = data || {};
    var nums = (d.radii || []).filter(function (r) { return typeof r === 'number' && r > 0; });
    var scaleKm = Number.isFinite(+d.radius_km) && +d.radius_km > 0 ? +d.radius_km : (nums.length ? nums[nums.length - 1] : null);
    if (!scaleKm) return [];
    return (d.trucks || []).filter(function (t) { return t && t.last && Number.isFinite(+t.distance_km); }).map(function (t) {
      var deg = (t.heading && Number.isFinite(+t.heading.deg)) ? +t.heading.deg : 0;
      var rad = (deg - 90) * Math.PI / 180;
      var rpx = Math.min(RMAX, (+t.distance_km / scaleKm) * RMAX);
      var x = Math.round((CX + rpx * Math.cos(rad)) * 10) / 10;
      var y = Math.round((CY + rpx * Math.sin(rad)) * 10) / 10;
      var ring = null;
      for (var i = 0; i < nums.length; i++) { if (+t.distance_km <= nums[i]) { ring = nums[i]; break; } }
      return { truck: t.truck, plate: t.plate || '', x: x, y: y, rpx: Math.round(rpx * 10) / 10, bearing_deg: deg,
        distance_km: +t.distance_km, ring_km: ring, outside: +t.distance_km > scaleKm, stale: !!(t.last && (t.last.stale || t.last.state === 'stale')) };
    });
  }
  function render(data) {
    var d = data || {};
    var trucks = (d.trucks || []).slice().filter(function (t) { return t && t.last; });
    trucks.sort(function (a, b) { return (+a.distance_km || 1e9) - (+b.distance_km || 1e9); });
    // UJ-RADAR-STALE-NOT-AVAILABLE (قرار محمد ٢٥ ديسمبر): العربية اللي موقعها أقدم من حد القِدَم
    // مش «متاحة الآن» — بتفضل ظاهرة في الجدول ومعلّمة، بس مش بتتحسب في العدّاد.
    var isStale = function (t) { return !!(t && t.last && (t.last.stale || t.last.state === 'stale')); };
    var avail = trucks.filter(function (t) { return !isStale(t); });
    var nearest = avail.length ? avail[0] : null;
    // UJ-RADAR-ROAD-DISTANCE: النص بيتبع مصدر المسافة — «طريق» لما تكون طريق، و«تقريبي» لما تكون خط مستقيم
    var footText = function () {
      var road = trucks.filter(function (t) { return t.distance_kind === 'road'; });
      if (!road.length) return 'المسافة خط مستقيم (تقريبي) — مش مسافة الطريق.';
      var m = (nearest && nearest.distance_kind === 'road') ? nearest.road_minutes : road[0].road_minutes;
      return 'مسافة الطريق الفعلية' + (m != null ? ' · ' + m + ' دقيقة للوصول' : '') + '.';
    };
    var radii = (d.radii && d.radii.length ? d.radii : []);   // مفيش قايمة مكتوبة في الكود — الاختيارات من إعدادات الأدمن
    var active = Number.isFinite(+d.radius_km) && +d.radius_km > 0 ? +d.radius_km : null;
    var nums = radii.filter(function (r) { return typeof r === 'number' && r > 0; });
    var maxR = active || (nums.length ? nums[nums.length - 1] : null);
    var circles = (maxR ? nums.filter(function (r) { return r <= maxR; }) : []).map(function (r) {
      var px = Math.round((r / maxR) * 138);
      var lx = px < 45 ? 150 + px + 14 : 150;          // الدواير الصغيرة: الوسم على الجنب عشان مايتلخبطش مع النقط
      var ly = px < 45 ? 154 : (150 - px - 3);
      return '<circle cx="150" cy="150" r="' + px + '" fill="none" stroke="#9fb6c8" stroke-dasharray="4 4" stroke-width="1"/>' +
        '<text x="' + lx + '" y="' + ly + '" text-anchor="middle" font-size="9" fill="#6b7f8f">' + r + ' كم</text>';
    }).join('');
    var rows = trucks.map(function (t) {
      var stale = t.last && (t.last.stale || t.last.state === 'stale');
      var nm = d.hideIdentity ? ('عربية ' + (trucks.indexOf(t) + 1)) : (t.plate || t.truck);
      return '<tr' + (stale ? ' style="opacity:.6"' : '') + '><td>' + esc(nm) + '</td><td>' + esc(t.type || '—') + '</td>' +
        '<td>' + (Number.isFinite(+t.distance_km) ? km(t.distance_km) + ' كم' : '—') + '</td>' +
        '<td>' + esc(stale ? 'موقع قديم · ' + ago(t.last && t.last.age_min) : ago(t.last && t.last.age_min)) + '</td></tr>';
    }).join('');
    return '' +
      '<div class="rdr" dir="rtl">' +
      '<div class="rdr-head"><h2>الرادار — عربيات متاحة</h2>' +
      '<div class="rdr-kpis">' +
      '<span class="kpi"><b>' + avail.length + '</b> متاحة الآن</span>' +
      '<span class="kpi"><b>' + (nearest && Number.isFinite(+nearest.distance_km) ? km(nearest.distance_km) + ' كم' : '—') + '</b> أقرب شاحنة</span>' +
      '<span class="kpi">' + esc(d.updated_label || ago(d.updated_min)) + '</span>' +
      '</div></div>' +
      '<div class="rdr-body"><svg class="rdr-map" viewBox="0 0 300 300" width="300" height="300" role="img" aria-label="خريطة الرادار">' +
      '<circle cx="150" cy="150" r="140" fill="#f2f7fb" stroke="#dbe6ee"/>' + circles +
      '<circle cx="150" cy="150" r="4" fill="#1f6feb"/><text x="150" y="176" text-anchor="middle" font-size="9" fill="#1f6feb">موقعك</text>' +
      dots(d).map(function (p, i) {
        var lab = d.hideIdentity ? ('عربية ' + (i + 1)) : (p.plate || p.truck);
        return '<g><circle cx="' + p.x + '" cy="' + p.y + '" r="5" fill="' + (p.stale ? '#b0bcc7' : '#1f6feb') + '" stroke="#fff" stroke-width="1"/>' +
          '<text x="' + p.x + '" y="' + (p.y - 8) + '" text-anchor="middle" font-size="8" fill="#31485a">' + esc(lab) + '</text></g>';
      }).join('') +
      '</svg>' +
      '<table class="rdr-tbl"><thead><tr><th>العربية</th><th>النوع</th><th>المسافة</th><th>آخر تحديث</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="4">مفيش عربيات متاحة في النطاق ده دلوقتي</td></tr>') + '</tbody></table></div>' +
      (trucks.length - avail.length ? '<div class="rdr-stale-note">' + (trucks.length - avail.length) + ' عربية موقعها قديم — مش محسوبة في المتاح</div>' : '') +
      '<div class="rdr-foot">' + footText() + ' النطاق: ' + (active ? active + ' كم' : (maxR ? maxR + ' كم' : 'الكل')) + '</div>' +
      '</div>';
  }
  var api = { render: render, dots: dots, ago: ago };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
