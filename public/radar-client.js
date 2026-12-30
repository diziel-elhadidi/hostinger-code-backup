/* radar-client.js — شاشة «خريطة الرادار» للعميل (UJ-RADAR-CLIENT-SCREEN + RADAR-ANIMATED)
   بتعرض: شعاع بيلف حوالين «موقعك» · نقط بلون نوع العربية · عدّاد «لقينا ن» · أزرار النطاق من الإعدادات ·
   كارت لكل نقطة (النوع · المسافة · توصلك خلال · آخر تحديث · «اطلب عربية زي دي») · العربيات القديمة متلمومة ·
   وحالة «لا توجد عربيات في ٢٥ كم» بزرار «جرّب ٥٠ كم».
   دالة نقية: بتاخد بيانات الرادار وبترجّع HTML — عشان تتختبر من غير متصفح.
   الحركة CSS خفيفة وبتقف عند prefers-reduced-motion، والنقط ليها وصف لقارئ الشاشة وبتشتغل بالكيبورد. */
(function (root) {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function km(x) { return (Math.round((+x || 0) * 10) / 10).toLocaleString('en-US'); }
  function ago(min) {
    if (min == null) return 'لا يوجد موقع';
    if (min < 1) return 'دلوقتي';
    if (min < 60) return 'آخر تحديث قبل ' + Math.round(min) + ' دقيقة';
    var h = Math.round(min / 60);
    if (h < 24) return 'آخر تحديث قبل ' + h + ' ساعة';
    return 'آخر تحديث قبل ' + Math.round(h / 24) + ' يوم';
  }
  // UJ-RADAR-TRUCKS-AS-DOTS (قرار محمد ٢٥ ديسمبر): العربيات نقط على الدواير بمسافتها واتجاهها.
  var CX = 150, CY = 150, RMAX = 138;

  // RADAR-ANIMATED (قرار محمد ٢٥ ديسمبر): الظهور واحدة ورا التانية + العدّاد بيزيد معاها.
  // الأرقام دي إيقاع الحركة بس — مش مسافات ولا نطاقات.
  var STAGGER_MS = 160, BASE_MS = 120;

  function isStale(t) { return !!(t && t.last && (t.last.stale || t.last.state === 'stale')); }
  function withPos(data) { return (((data || {}).trucks) || []).filter(function (t) { return t && t.last; }); }
  function liveOf(data) { return withPos(data).filter(function (t) { return !isStale(t); }); }
  function oldOf(data) { return withPos(data).filter(isStale); }
  function countFound(data) { return liveOf(data).length; }
  function nums(data) { return (((data || {}).radii) || []).filter(function (r) { return typeof r === 'number' && r > 0; }); }
  function activeKm(data) { var a = +((data || {}).radius_km); return Number.isFinite(a) && a > 0 ? a : null; }

  // مفتاح الألوان: لون ثابت لكل نوع، والأنواع مرتبة عشان اللون مايتغيّرش بين رسمة ورسمة.
  var PALETTE = ['#1f6feb', '#e8590c', '#2f9e44', '#9c36b5', '#c2255c', '#0c8599', '#e67700', '#5f3dc4'];
  function typeColors(data) {
    var types = [];
    withPos(data).forEach(function (t) { var k = String(t.type || '').trim(); if (k && types.indexOf(k) < 0) types.push(k); });
    types.sort();
    var m = {};
    types.forEach(function (k, i) { m[k] = PALETTE[i % PALETTE.length]; });
    return m;
  }
  function colorOf(map, type) { return (map && map[String(type || '').trim()]) || '#8a97a3'; }
  function legend(data) {
    var map = typeColors(data), keys = Object.keys(map);
    if (!keys.length) return '';
    return '<div class="rdr-legend" aria-label="مفتاح ألوان أنواع العربيات">' + keys.map(function (k) {
      return '<span class="rdr-lg"><i style="background:' + map[k] + '"></i>' + esc(k) + '</span>';
    }).join('') + '</div>';
  }

  // أزرار النطاق: القايمة من الإعدادات (data.radii) — مفيش قايمة مكتوبة هنا.
  function rangeBar(data) {
    var act = activeKm(data);
    var ns = nums(data);
    if (!ns.length) return '';
    return '<div class="rdr-ranges" role="group" aria-label="نطاق البحث">' + ns.map(function (n) {
      var on = act === n;
      return '<button type="button" class="rdr-range' + (on ? ' on' : '') + '" data-km="' + n + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + n + ' كم</button>';
    }).join('') + '</div>';
  }
  function nextRadius(data) {
    var act = activeKm(data);
    var ns = nums(data).filter(function (n) { return act == null || n > act; });
    return ns.length ? ns[0] : null;
  }
  function withRange(data, kmVal) {
    var d = data || {}, k = +kmVal;
    var out = {};
    Object.keys(d).forEach(function (x) { out[x] = d[x]; });
    if (!Number.isFinite(k) || k <= 0) return out;
    out.radius_km = k;
    out.trucks = (d.trucks || []).filter(function (t) { return !Number.isFinite(+t.distance_km) || +t.distance_km <= k; });
    return out;
  }

  // «اطلب عربية زي دي»: بيفتح شاشة الطلب بنوع العربية في اللينك.
  function orderHref(type) { return '/app/client/?truck_type=' + encodeURIComponent(String(type == null ? '' : type)) + '&from=radar'; }

  // قرار محمد ٩:٥١م: «توصلك خلال» ماتظهرش غير لما يبقى فيه وقت طريق فعلي — مفيش عنوان فاضي.
  function reachText(t) {
    if (t && t.distance_kind === 'road' && Number.isFinite(+t.road_minutes)) return 'توصلك خلال ' + Math.round(+t.road_minutes) + ' دقيقة';
    return '';
  }
  function cardOf(t, i) {
    var d = Number.isFinite(+t.distance_km) ? km(t.distance_km) + ' كم' : '—';
    return '<div class="rdr-card" id="rdr-c-' + i + '" role="dialog" aria-label="تفاصيل عربية" hidden>' +
      '<b class="rdr-card-type">' + esc(t.type || '—') + '</b>' +
      '<span class="rdr-card-km">' + d + '</span>' +
      (reachText(t) ? '<span class="rdr-card-reach">' + esc(reachText(t)) + '</span>' : '') +
      '<span class="rdr-card-age">' + esc(ago(t.age_min != null ? t.age_min : (t.last && t.last.age_min))) + '</span>' +
      '<a class="rdr-order" href="' + esc(orderHref(t.type || '')) + '" data-type="' + esc(t.type || '') + '">احجز العربية دي</a>' +
      '</div>';
  }

  function emptyState(data) {
    var act = activeKm(data), nx = nextRadius(data);
    return '<div class="rdr-empty"><p class="rdr-empty-t">لا توجد عربيات في ' + (act ? act + ' كم' : 'هذا النطاق') + '</p>' +
      (nx ? '<button type="button" class="rdr-try" data-km="' + nx + '">جرّب ' + nx + ' كم</button>' : '') + '</div>';
  }

  // سلسلة واحدة لكل عربية: النقطة والجدول والكارت بيقروا من نفس السجل وبنفس الرقم.
  function series(data) {
    var d = data || {};
    var ns = nums(d);
    var scaleKm = activeKm(d) || (ns.length ? ns[ns.length - 1] : null);
    var list = withPos(d).slice().sort(function (a, b) { return (+a.distance_km || 1e9) - (+b.distance_km || 1e9); });
    return list.map(function (t, i) {
      var dist = Number.isFinite(+t.distance_km) ? +t.distance_km : null;
      var deg = (t.heading && Number.isFinite(+t.heading.deg)) ? +t.heading.deg : 0;
      var rad = (deg - 90) * Math.PI / 180;
      var rpx = (dist != null && scaleKm) ? Math.min(RMAX, (dist / scaleKm) * RMAX) : null;
      var ring = null;
      for (var k = 0; k < ns.length; k++) { if (dist != null && dist <= ns[k]) { ring = ns[k]; break; } }
      return {
        index: i + 1, truck: t.truck, type: t.type || '', plate: t.plate || '',
        label: d.hideIdentity ? ('عربية ' + (i + 1)) : (t.plate || t.truck),
        stale: isStale(t), distance_km: dist, distance_kind: t.distance_kind || null,
        road_minutes: Number.isFinite(+t.road_minutes) ? +t.road_minutes : null,
        age_min: t.last && Number.isFinite(+t.last.age_min) ? +t.last.age_min : null,
        bearing_deg: deg, rpx: rpx == null ? null : Math.round(rpx * 10) / 10,
        x: rpx == null ? null : Math.round((CX + rpx * Math.cos(rad)) * 10) / 10,
        y: rpx == null ? null : Math.round((CY + rpx * Math.sin(rad)) * 10) / 10,
        ring_km: ring, outside: dist != null && scaleKm ? dist > scaleKm : false,
      };
    });
  }
  // توافق للخلف: نفس السلسلة بشكل النقط القديم
  function dots(data) {
    return series(data).filter(function (p) { return p.x != null; }).map(function (p) {
      return { truck: p.truck, plate: p.plate, type: p.type, x: p.x, y: p.y, rpx: p.rpx, bearing_deg: p.bearing_deg,
        distance_km: p.distance_km, ring_km: p.ring_km, outside: p.outside, stale: p.stale,
        age_min: p.age_min, distance_kind: p.distance_kind, road_minutes: p.road_minutes };
    });
  }
  // وسم النقطة: بنجرّب ٤ مواضع وناخد أول واحد مش راكب على وسم تاني (ولا على النقط)
  var CENTRE_R = 33.5 + 4;
  var MAX_OFF = 28;
  var MIN_MARGIN = 20;
  function distToRect(px, py, b) {
    var dx = Math.max(b.x1 - px, 0, px - b.x2), dy = Math.max(b.y1 - py, 0, py - b.y2);
    return Math.hypot(dx, dy);
  }
  function placeLabels(pts) {
    var placed = [];
    function inter(a, b, gap) {
      var g = gap || 0;
      return !(a.x2 + g <= b.x1 || b.x2 + g <= a.x1 || a.y2 + g <= b.y1 || b.y2 + g <= a.y1);
    }
    var dotsBoxes = pts.map(function (p) { return { x1: p.x - 7, x2: p.x + 7, y1: p.y - 7, y2: p.y + 7 }; });
    return pts.map(function (p, idx) {
      var w = Math.max(18, 5.2 * String(p.label || '').length), h = 9;
      var radii = [16, 20, 24, MAX_OFF];
      for (var ri = 0; ri < radii.length; ri++) {
        for (var a = 0; a < 8; a++) {
          var ang = (a * 45 - 90) * Math.PI / 180;
          var cx = Math.round((p.x + radii[ri] * Math.cos(ang)) * 10) / 10;
          var cy = Math.round((p.y + radii[ri] * Math.sin(ang)) * 10) / 10;
          var box = { x1: cx - w / 2, x2: cx + w / 2, y1: cy - h, y2: cy + 2 };
          var dOwn = Math.hypot(cx - p.x, cy - p.y);
          if (dOwn > MAX_OFF) continue;
          var bad = distToRect(CX, CY, box) < CENTRE_R;
          if (!bad) for (var d = 0; d < dotsBoxes.length && !bad; d++) { if (inter(box, dotsBoxes[d], 4)) bad = true; }
          if (!bad) for (var q = 0; q < placed.length && !bad; q++) { if (inter(box, placed[q], 4)) bad = true; }
          if (bad) continue;
          var dOther = 1e9;
          pts.forEach(function (o) { if (o.truck !== p.truck) dOther = Math.min(dOther, Math.hypot(cx - o.x, cy - o.y)); });
          if (dOther - dOwn < MIN_MARGIN) continue;
          placed.push(box);
          return { x: cx, y: cy, anchor: 'middle', hidden: false };
        }
      }
      return { x: p.x, y: p.y + 2.5, anchor: 'middle', hidden: true };
    });
  }

  // «لقينا ٣ عربيات» — الجمع العربي الصح (وقرار محمد: مش «٣ عربية»)
  // قرار محمد ٩:٥٥م: ١ = «عربية واحدة» · ٢ = «عربيتين» (من غير رقم) · ٣–١٠ = «٣ عربيات» · ١١+ = «١١ عربية»
  function countWord(n) {
    var v = +n || 0;
    if (v === 2) return 'عربيتين';
    if (v >= 3 && v <= 10) return 'عربيات';
    return 'عربية';
  }
  function countText(n) {
    var v = +n || 0;
    if (v === 1) return 'عربية واحدة';
    if (v === 2) return 'عربيتين';
    return v + ' ' + countWord(v);
  }
  function oldText(n) {
    var v = +n || 0;
    return countText(v) + (v === 2 ? ' موقعهم قديم' : ' موقعها قديم');
  }
  function foundHtml(n) {
    var v = +n || 0;
    if (v <= 0) return 'لا توجد عربيات';
    if (v === 1) return 'لقينا عربية واحدة';
    if (v === 2) return 'لقينا عربيتين';
    return 'لقينا <b data-found>' + v + '</b> ' + countWord(v);
  }
  function foundText(n) {
    var v = +n || 0;
    if (v <= 0) return 'لا توجد عربيات';
    if (v === 1) return 'لقينا عربية واحدة';
    if (v === 2) return 'لقينا عربيتين';
    if (v <= 10) return 'لقينا ' + v + ' عربيات';
    return 'لقينا ' + v + ' عربية';
  }

  function css() {
    return '<style>' +
      '.rdr{font-family:"Cairo","Segoe UI",system-ui,sans-serif;color:#1b2a31;max-width:760px}' +
      '.rdr-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}' +
      '.rdr-head h2{font-size:18px;margin:0}' +
      '.rdr-kpis{display:flex;gap:8px;flex-wrap:wrap}' +
      '.kpi{display:inline-flex;gap:6px;align-items:baseline;background:#f2f7fb;border:1px solid #dbe6ee;border-radius:10px;padding:6px 10px;font-size:12px;color:#31485a}' +
      '.kpi b{font-size:15px;color:#1b2a31}' +
      '.rdr-found{font-size:13px;color:#1f6feb;margin-top:8px}' +
      '.rdr-type{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
      '.rdr-type h2{font-size:18px;margin:0}' +
      '.rdr-change{border:1px solid #c9d8e4;background:#fff;border-radius:999px;padding:5px 12px;font:inherit;font-size:12px;color:#31485a;cursor:pointer}' +
      '.rdr-choose{background:#f7fafc;border:1px dashed #c9d8e4;border-radius:12px;padding:22px;text-align:center}' +
      '.rdr-choose-t{font-size:15px;margin:0 0 14px}' +
      '.rdr-choose-b{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}' +
      '.rdr-typebtn{border:1px solid #1f6feb;background:#fff;color:#1f6feb;border-radius:999px;padding:9px 18px;font:inherit;font-size:13px;cursor:pointer}' +
      '.rdr-ranges{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0 6px}' +
      '.rdr-range{border:1px solid #c9d8e4;background:#fff;border-radius:999px;padding:6px 14px;font:inherit;font-size:12px;color:#31485a;cursor:pointer}' +
      '.rdr-range.on{background:#1f6feb;color:#fff;border-color:#1f6feb}' +
      '.rdr-body{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}' +
      '.rdr-map{flex:0 0 auto;width:360px;max-width:100%;height:auto}' +
      '.rdr-tbl{flex:1 1 280px;border-collapse:collapse;font-size:12px;min-width:280px}' +
      '.rdr-tbl th{text-align:right;color:#6b7f8f;font-weight:600;border-bottom:1px solid #e3ecf3;padding:6px 4px;white-space:nowrap}' +
      '.rdr-tbl td{border-bottom:1px solid #eef3f7;padding:6px 4px;color:#31485a}' +
      '.rdr-dot{cursor:pointer;outline:none}' +
      '.rdr-dot:focus circle{stroke:#1b2a31;stroke-width:2}' +
      '.rdr-card{display:flex;flex-wrap:wrap;gap:10px;align-items:center;background:#f7fafc;border:1px solid #dbe6ee;border-radius:12px;padding:10px 12px;margin-top:10px;font-size:12px;color:#31485a}' +
      '.rdr-card[hidden]{display:none}' +
      '.rdr-card-type{font-size:14px;color:#1b2a31}' +
      '.rdr-order{background:#1f6feb;color:#fff;border-radius:10px;padding:7px 12px;text-decoration:none;font-size:12px;margin-inline-start:auto}' +
      '.rdr-old{margin-top:12px;font-size:12px;color:#6b7f8f}' +
      '.rdr-old summary{cursor:pointer}' +
      '.rdr-old ul{margin:6px 0;padding-inline-start:18px}' +
      '.rdr-stale-note{font-size:12px;color:#8a6100;background:#fff8e6;border:1px solid #f2e2b8;border-radius:8px;padding:6px 10px;margin-top:10px}' +
      '.rdr-empty{background:#f7fafc;border:1px dashed #c9d8e4;border-radius:12px;padding:16px;text-align:center;margin-top:12px}' +
      '.rdr-empty-t{font-size:14px;margin:0 0 10px}' +
      '.rdr-try{background:#1f6feb;color:#fff;border:0;border-radius:10px;padding:8px 16px;font:inherit;font-size:12px;cursor:pointer}' +
      '.rdr-foot{font-size:11px;color:#6b7f8f;margin-top:12px;border-top:1px solid #eef3f7;padding-top:8px}' +
      '.rdr-beam{transform-origin:150px 150px;animation:rdr-spin 3.6s linear infinite}' +
      '.rdr-pulse{transform-origin:150px 150px;animation:rdr-ping 2.2s ease-out infinite}' +
      '.rdr-dot{animation:rdr-in .32s ease-out both}' +
      '@keyframes rdr-spin{to{transform:rotate(360deg)}}' +
      '@keyframes rdr-ping{0%{opacity:.55;transform:scale(.6)}70%{opacity:0;transform:scale(1.7)}100%{opacity:0}}' +
      '@keyframes rdr-in{from{opacity:0}to{opacity:1}}' +
      '@media (prefers-reduced-motion: reduce){.rdr-beam{animation:none}.rdr-pulse{animation:none}.rdr-dot{animation:none}}' +
      '</style>';
  }

  // قرار محمد (٢٥ ديسمبر ٩:٤٥م): الرادار بيعرض نوع عربية واحد بس — النوع اللي العميل اختاره.
  // لون واحد للمتاحة، رمادي للقديمة، ومفيش مفتاح ألوان.
  var LIVE_COLOR = '#1f6feb', OLD_COLOR = '#b0bcc7';
  function needType(data) { return !!(data && data.need_type === true); }
  function typeOf(data) { return String((data && data.type) || '').trim(); }
  function typeHeader(data) {
    var t = typeOf(data);
    if (!t) return '';
    return '<div class="rdr-type"><h2>' + esc(t) + ' قريبة منك</h2>' +
      '<button type="button" class="rdr-change" data-act="change-type">غيّر النوع</button></div>';
  }
  function typeChooser(data) {
    var list = ((data && data.types) || []).filter(Boolean);
    return '<div class="rdr-choose"><p class="rdr-choose-t">اختر نوع العربية أولًا لعرض الرادار</p>' +
      (list.length ? '<div class="rdr-choose-b">' + list.map(function (t) {
        return '<button type="button" class="rdr-typebtn" data-type="' + esc(t) + '">' + esc(t) + '</button>';
      }).join('') + '</div>' : '') + '</div>';
  }

  function render(data) {
    var d = data || {};
    if (needType(d)) return '<div class="rdr" dir="rtl">' + css() + typeChooser(d) + '</div>';
    var rowsAll = series(d);
    // UJ-RADAR-STALE-NOT-AVAILABLE: القديمة مش «متاحة الآن» — وبتطلع من الجدول الرئيسي لسطر واحد بيتفتح
    var live = rowsAll.filter(function (p) { return !p.stale; });
    var old = rowsAll.filter(function (p) { return p.stale; });
    var nearest = live.length ? live[0] : null;
    var footText = function () {
      var road = rowsAll.filter(function (t) { return t.distance_kind === 'road'; });
      if (!road.length) return 'المسافة خط مستقيم (تقريبي) — وليست مسافة الطريق.';
      var m = (nearest && nearest.distance_kind === 'road') ? nearest.road_minutes : road[0].road_minutes;
      return 'مسافة الطريق الفعلية' + (m != null ? ' · ' + m + ' دقيقة للوصول' : '') + '.';
    };
    var ns = nums(d);
    var active = activeKm(d);
    var maxR = active || (ns.length ? ns[ns.length - 1] : null);
    var circles = (maxR ? ns.filter(function (r) { return r <= maxR; }) : []).map(function (r) {
      var px = Math.round((r / maxR) * 138);
      var lx = px < 45 ? 150 + px + 14 : 150;
      var ly = px < 45 ? 154 : (150 - px - 3);
      return '<circle cx="150" cy="150" r="' + px + '" fill="none" stroke="#9fb6c8" stroke-dasharray="4 4" stroke-width="1"/>' +
        '<text x="' + lx + '" y="' + ly + '" text-anchor="middle" font-size="9" fill="#6b7f8f">' + r + ' كم</text>';
    }).join('');
    var rows = live.map(function (p) {
      return '<tr><td>' + esc(p.label) + '</td><td>' + esc(p.type || '—') + '</td>' +
        '<td>' + (p.distance_km != null ? km(p.distance_km) + ' كم' : '—') + '</td>' +
        '<td>' + esc(ago(p.age_min)) + '</td></tr>';
    }).join('');
    var pts = rowsAll.filter(function (p) { return p.x != null; });
    var labels = placeLabels(pts);
    var dotSvg = pts.map(function (p, i) {
      var aria = [p.type || 'عربية', (p.distance_km != null ? km(p.distance_km) + ' كم' : ''),
        (p.distance_kind === 'road' && p.road_minutes != null ? 'توصلك خلال ' + Math.round(p.road_minutes) + ' دقيقة' : ''),
        p.stale ? 'موقع قديم' : ago(p.age_min)].filter(Boolean).join(' · ');
      return '<g class="rdr-dot" data-dot="' + i + '" data-truck="' + esc(p.truck) + '" role="button" tabindex="0" aria-expanded="false" aria-controls="rdr-c-' + i + '" aria-label="' + esc(aria) + '">' +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="5" data-truck="' + esc(p.truck) + '" data-kind="' + (p.stale ? 'old' : 'live') + '" fill="' + (p.stale ? OLD_COLOR : LIVE_COLOR) + '" stroke="#fff" stroke-width="1"/>' +
        (labels[i].hidden
          ? '<text x="' + p.x + '" y="' + (p.y + 2.5) + '" text-anchor="middle" font-size="6" font-weight="700" fill="#fff" data-label="' + esc(p.truck) + '" data-inside="1">' + esc(String(p.index)) + '</text>'
          : '<text x="' + labels[i].x + '" y="' + labels[i].y + '" text-anchor="' + labels[i].anchor + '" font-size="8" fill="#31485a" data-label="' + esc(p.truck) + '">' + esc(p.label) + '</text>') + '</g>';
    }).join('');
    var oldLine = old.length ? '<details class="rdr-old"><summary>' + oldText(old.length) + ' — غير محسوبة في المتاح</summary><ul>' +
      old.map(function (p) {
        return '<li>' + esc(p.label) + ' · ' + esc(p.type || '—') + ' · ' + (p.distance_km != null ? km(p.distance_km) + ' كم' : '—') + ' · موقع قديم · ' + esc(ago(p.age_min)) + '</li>';
      }).join('') + '</ul></details>' : '';
    return '' +
      '<div class="rdr" dir="rtl">' + css() +
      '<div class="rdr-head"><div class="rdr-title">' + typeHeader(d) + '</div>' +
      '<div class="rdr-kpis">' +
      '<span class="kpi"><b>' + live.length + '</b> متاحة الآن</span>' +
      '<span class="kpi"><b>' + (nearest && nearest.distance_km != null ? km(nearest.distance_km) + ' كم' : '—') + '</b> أقرب شاحنة</span>' +
      '<span class="kpi">' + esc(d.updated_label || ago(d.updated_min)) + '</span>' +
      '</div>' +
      '<div class="rdr-found" aria-live="polite" hidden>' + foundHtml(0) + '</div>' +
      '</div>' +
      rangeBar(d) +
      '<div class="rdr-body"><svg class="rdr-map" viewBox="0 0 300 300" width="360" height="360" role="img" aria-label="خريطة الرادار">' +
      '<circle cx="150" cy="150" r="140" fill="#f2f7fb" stroke="#dbe6ee"/>' + circles +
      '<g class="rdr-beam" aria-hidden="true"><line x1="150" y1="150" x2="150" y2="12" stroke="#1f6feb" stroke-width="2" opacity=".45"/></g>' +
      '<circle class="rdr-pulse" cx="150" cy="150" r="10" fill="none" stroke="#1f6feb" stroke-width="1"/>' +
      '<circle cx="150" cy="150" r="4" fill="#1f6feb"/><text x="150" y="176" text-anchor="middle" font-size="9" fill="#1f6feb">موقعك</text>' +
      dotSvg +
      '</svg>' +
      '<table class="rdr-tbl"><thead><tr><th>العربية</th><th>النوع</th><th>المسافة</th><th>آخر تحديث</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="4">لا توجد عربيات متاحة في هذا النطاق دلوقتي</td></tr>') + '</tbody></table></div>' +
      (rowsAll.length ? '' : emptyState(d)) +
      oldLine +
      '<div class="rdr-cards">' + pts.map(function (p, i) { return cardOf(p, i); }).join('') + '</div>' +
      '<div class="rdr-foot">' + footText() + ' النطاق: ' + (active ? active + ' كم' : (maxR ? maxR + ' كم' : 'الكل')) + '</div>' +
      '</div>';
  }

  // الحركة: خطة ظهور محسوبة (نفس الإيقاع في كل مرة) — والتيست بيقيسها بساعة مزيّفة.
  function appearPlan(n, reduced) {
    var out = [];
    for (var i = 0; i < n; i++) out.push({ index: i, count: i + 1, delay: reduced ? 0 : BASE_MS + i * STAGGER_MS });
    return out;
  }
  function prefersReduced(win) {
    var w = win || (typeof window !== 'undefined' ? window : null);
    if (!w || typeof w.matchMedia !== 'function') return false;
    try { var m = w.matchMedia('(prefers-reduced-motion: reduce)'); return !!(m && m.matches); } catch (e) { return false; }
  }
  function animate(n, opts) {
    var o = opts || {}, reduced = !!o.reduced, plan = appearPlan(n, reduced), timers = [];
    var schedule = typeof o.schedule === 'function' ? o.schedule : function (fn, ms) { return setTimeout(fn, ms); };
    if (reduced) { plan.forEach(function (s) { if (o.onStep) o.onStep(s); }); }
    else plan.forEach(function (s) { timers.push(schedule(function () { if (o.onStep) o.onStep(s); }, s.delay)); });
    return { reduced: reduced, plan: plan, steps: plan.length, timers: timers,
      cancel: function () { timers.forEach(function (h) { try { clearTimeout(h); } catch (e) { } }); } };
  }

  // التركيب في المتصفح: الضغط/الكيبورد بيفتح الكارت، والعدّاد بيزيد مع ظهور النقط.
  function mount(host, data, opts) {
    var o = opts || {};
    if (!host) return null;
    var reduced = o.reduced != null ? !!o.reduced : prefersReduced(o.win);
    var dotEls = (typeof host.querySelectorAll === 'function' ? host.querySelectorAll('[data-dot]') : null) || [];
    function show(i, on) {
      var c = typeof host.querySelector === 'function' ? host.querySelector('#rdr-c-' + i) : null;
      if (!c) return false;
      c.hidden = !on;
      var g = dotEls[i];
      if (g && typeof g.setAttribute === 'function') g.setAttribute('aria-expanded', on ? 'true' : 'false');
      return true;
    }
    for (var i = 0; i < dotEls.length; i++) {
      (function (idx) {
        var el = dotEls[idx];
        if (!el || typeof el.addEventListener !== 'function') return;
        el.addEventListener('click', function () { return show(idx, true); });
        el.addEventListener('keydown', function (ev) {
          var k = ev && (ev.key != null ? ev.key : ev.keyCode);
          if (k === 'Enter' || k === ' ' || k === 'Spacebar' || k === 13 || k === 32) { if (ev && ev.preventDefault) ev.preventDefault(); return show(idx, true); }
          if (k === 'Escape' || k === 'Esc' || k === 27) return show(idx, false);
          return false;
        });
      })(i);
    }
    var counter = typeof host.querySelector === 'function' ? host.querySelector('[data-found]') : null;
    var counterBox = typeof host.querySelector === 'function' ? host.querySelector('.rdr-found') : null;
    var n = countFound(data);
    if (counterBox) counterBox.hidden = false;
    var anim = animate(n, { reduced: reduced, schedule: o.schedule, onStep: function (s) {
      if (counter) counter.textContent = String(s.count);
      if (s.count >= n && counterBox) counterBox.hidden = true;   // النهاية: «N متاحة الآن» بس
    } });
    return { reduced: reduced, anim: anim, show: show };
  }

  var api = { render: render, dots: dots, ago: ago, countFound: countFound, liveOf: liveOf, oldOf: oldOf, isStale: isStale,
    typeColors: typeColors, colorOf: colorOf, legend: legend, rangeBar: rangeBar, nextRadius: nextRadius, withRange: withRange,
    orderHref: orderHref, reachText: reachText, cardOf: cardOf, emptyState: emptyState,
    series: series, placeLabels: placeLabels, foundText: foundText, foundHtml: foundHtml, countWord: countWord, countText: countText, oldText: oldText, needType: needType, typeChooser: typeChooser, LIVE_COLOR: LIVE_COLOR, OLD_COLOR: OLD_COLOR,
    appearPlan: appearPlan, animate: animate, prefersReduced: prefersReduced, mount: mount, css: css,
    PALETTE: PALETTE, STAGGER_MS: STAGGER_MS, BASE_MS: BASE_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
