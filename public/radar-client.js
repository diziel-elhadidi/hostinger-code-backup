/* radar-client.js — شاشة «خريطة الرادار» للعميل (UJ-RADAR-CLIENT-SCREEN + RADAR-ANIMATED)
   بتعرض: شعاع بيلف حوالين «موقعك» · نقط بلون نوع العربية · عدّاد «لقينا ن» · أزرار النطاق من الإعدادات ·
   كارت لكل نقطة (النوع · المسافة · توصلك خلال · آخر تحديث · «اطلب عربية زي دي») · العربيات القديمة متلمومة ·
   وحالة «مفيش عربيات في ٢٥ كم» بزرار «جرّب ٥٠ كم».
   دالة نقية: بتاخد بيانات الرادار وبترجّع HTML — عشان تتختبر من غير متصفح.
   الحركة CSS خفيفة وبتقف عند prefers-reduced-motion، والنقط ليها وصف لقارئ الشاشة وبتشتغل بالكيبورد. */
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

  function reachText(t) {
    if (t && t.distance_kind === 'road' && Number.isFinite(+t.road_minutes)) return 'توصلك خلال ' + Math.round(+t.road_minutes) + ' دقيقة';
    return 'توصلك خلال — (المسافة خط مستقيم)';
  }
  function cardOf(t, i, map) {
    var d = Number.isFinite(+t.distance_km) ? km(t.distance_km) + ' كم' : '—';
    return '<div class="rdr-card" id="rdr-c-' + i + '" role="dialog" aria-label="تفاصيل عربية" hidden>' +
      '<b class="rdr-card-type">' + esc(t.type || '—') + '</b>' +
      '<span class="rdr-card-km">' + d + '</span>' +
      '<span class="rdr-card-reach">' + esc(reachText(t)) + '</span>' +
      '<span class="rdr-card-age">' + esc(ago(t.last && t.last.age_min)) + '</span>' +
      '<a class="rdr-order" href="' + esc(orderHref(t.type || '')) + '" data-type="' + esc(t.type || '') + '">اطلب عربية زي دي</a>' +
      '</div>';
  }

  function emptyState(data) {
    var act = activeKm(data), nx = nextRadius(data);
    return '<div class="rdr-empty"><p class="rdr-empty-t">مفيش عربيات في ' + (act ? act + ' كم' : 'النطاق ده') + '</p>' +
      (nx ? '<button type="button" class="rdr-try" data-km="' + nx + '">جرّب ' + nx + ' كم</button>' : '') + '</div>';
  }

  function dots(data) {
    var d = data || {};
    var ns = nums(d);
    var scaleKm = Number.isFinite(+d.radius_km) && +d.radius_km > 0 ? +d.radius_km : (ns.length ? ns[ns.length - 1] : null);
    if (!scaleKm) return [];
    return (d.trucks || []).filter(function (t) { return t && t.last && Number.isFinite(+t.distance_km); }).map(function (t) {
      var deg = (t.heading && Number.isFinite(+t.heading.deg)) ? +t.heading.deg : 0;
      var rad = (deg - 90) * Math.PI / 180;
      var rpx = Math.min(RMAX, (+t.distance_km / scaleKm) * RMAX);
      var x = Math.round((CX + rpx * Math.cos(rad)) * 10) / 10;
      var y = Math.round((CY + rpx * Math.sin(rad)) * 10) / 10;
      var ring = null;
      for (var i = 0; i < ns.length; i++) { if (+t.distance_km <= ns[i]) { ring = ns[i]; break; } }
      return { truck: t.truck, plate: t.plate || '', type: t.type || '', x: x, y: y, rpx: Math.round(rpx * 10) / 10, bearing_deg: deg,
        distance_km: +t.distance_km, ring_km: ring, outside: +t.distance_km > scaleKm, stale: isStale(t),
        age_min: t.last && Number.isFinite(+t.last.age_min) ? +t.last.age_min : null,
        distance_kind: t.distance_kind || null, road_minutes: Number.isFinite(+t.road_minutes) ? +t.road_minutes : null };
    });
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

  function css() {
    return '<style>' +
      '.rdr{font-family:"Cairo","Segoe UI",system-ui,sans-serif;color:#1b2a31;max-width:760px}' +
      '.rdr-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}' +
      '.rdr-head h2{font-size:18px;margin:0}' +
      '.rdr-kpis{display:flex;gap:8px;flex-wrap:wrap}' +
      '.kpi{display:inline-flex;gap:6px;align-items:baseline;background:#f2f7fb;border:1px solid #dbe6ee;border-radius:10px;padding:6px 10px;font-size:12px;color:#31485a}' +
      '.kpi b{font-size:15px;color:#1b2a31}' +
      '.rdr-found{font-size:13px;color:#1f6feb;margin-top:8px}' +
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
      '.rdr-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;color:#31485a;margin-top:12px}' +
      '.rdr-lg{display:inline-flex;align-items:center;gap:6px}' +
      '.rdr-lg i{width:10px;height:10px;border-radius:50%;display:inline-block}' +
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

  function render(data) {
    var d = data || {};
    var trucks = withPos(d).slice().sort(function (a, b) { return (+a.distance_km || 1e9) - (+b.distance_km || 1e9); });
    // UJ-RADAR-STALE-NOT-AVAILABLE (قرار محمد ٢٥ ديسمبر): العربية اللي موقعها أقدم من حد القِدَم
    // مش «متاحة الآن» — بتفضل ظاهرة في الجدول ومعلّمة، بس مش بتتحسب في العدّاد.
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
    var active = activeKm(d);
    var ns = nums(d);
    var maxR = active || (ns.length ? ns[ns.length - 1] : null);
    var circles = (maxR ? ns.filter(function (r) { return r <= maxR; }) : []).map(function (r) {
      var px = Math.round((r / maxR) * 138);
      var lx = px < 45 ? 150 + px + 14 : 150;          // الدواير الصغيرة: الوسم على الجنب عشان مايتلخبطش مع النقط
      var ly = px < 45 ? 154 : (150 - px - 3);
      return '<circle cx="150" cy="150" r="' + px + '" fill="none" stroke="#9fb6c8" stroke-dasharray="4 4" stroke-width="1"/>' +
        '<text x="' + lx + '" y="' + ly + '" text-anchor="middle" font-size="9" fill="#6b7f8f">' + r + ' كم</text>';
    }).join('');
    var map = typeColors(d);
    var pts = dots(d);
    var rows = trucks.map(function (t) {
      var stale = isStale(t);
      var nm = d.hideIdentity ? ('عربية ' + (trucks.indexOf(t) + 1)) : (t.plate || t.truck);
      return '<tr' + (stale ? ' style="opacity:.6"' : '') + '><td>' + esc(nm) + '</td><td>' + esc(t.type || '—') + '</td>' +
        '<td>' + (Number.isFinite(+t.distance_km) ? km(t.distance_km) + ' كم' : '—') + '</td>' +
        '<td>' + esc(stale ? 'موقع قديم · ' + ago(t.last && t.last.age_min) : ago(t.last && t.last.age_min)) + '</td></tr>';
    }).join('');
    var old = oldOf(d);
    var oldLine = old.length ? '<details class="rdr-old"><summary>' + old.length + ' عربية موقعها قديم (بره العدّاد)</summary><ul>' +
      old.map(function (t, i) {
        var nm = d.hideIdentity ? ('عربية قديمة ' + (i + 1)) : (t.plate || t.truck);
        return '<li>' + esc(nm) + ' · ' + esc(t.type || '—') + ' · ' + (Number.isFinite(+t.distance_km) ? km(t.distance_km) + ' كم' : '—') + ' · ' + esc(ago(t.last && t.last.age_min)) + '</li>';
      }).join('') + '</ul></details>' : '';
    var dotSvg = pts.map(function (p, i) {
      var lab = d.hideIdentity ? ('عربية ' + (i + 1)) : (p.plate || p.truck);
      var aria = [p.type || 'عربية', (Number.isFinite(+p.distance_km) ? km(p.distance_km) + ' كم' : ''),
        (p.distance_kind === 'road' && Number.isFinite(+p.road_minutes) ? 'توصلك خلال ' + Math.round(+p.road_minutes) + ' دقيقة' : ''),
        p.stale ? 'موقع قديم' : ago(p.age_min)].filter(Boolean).join(' · ');
      return '<g class="rdr-dot" data-dot="' + i + '" data-truck="' + esc(p.truck) + '" role="button" tabindex="0" aria-expanded="false" aria-controls="rdr-c-' + i + '" aria-label="' + esc(aria) + '">' +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="5" fill="' + (p.stale ? '#b0bcc7' : colorOf(map, p.type)) + '" stroke="#fff" stroke-width="1"/>' +
        '<text x="' + p.x + '" y="' + (p.y > 150 ? p.y - 10 : p.y + 16) + '" text-anchor="middle" font-size="8" fill="#31485a">' + esc(lab) + '</text></g>';
    }).join('');
    return '' +
      '<div class="rdr" dir="rtl">' + css() +
      '<div class="rdr-head"><h2>الرادار — عربيات متاحة</h2>' +
      '<div class="rdr-kpis">' +
      '<span class="kpi"><b>' + avail.length + '</b> متاحة الآن</span>' +
      '<span class="kpi"><b>' + (nearest && Number.isFinite(+nearest.distance_km) ? km(nearest.distance_km) + ' كم' : '—') + '</b> أقرب شاحنة</span>' +
      '<span class="kpi">' + esc(d.updated_label || ago(d.updated_min)) + '</span>' +
      '</div>' +
      '<div class="rdr-found" aria-live="polite">لقينا <b data-found>' + avail.length + '</b> عربية</div>' +
      '</div>' +
      rangeBar(d) +
      '<div class="rdr-body"><svg class="rdr-map" viewBox="0 0 300 300" width="300" height="300" role="img" aria-label="خريطة الرادار">' +
      '<circle cx="150" cy="150" r="140" fill="#f2f7fb" stroke="#dbe6ee"/>' + circles +
      '<g class="rdr-beam" aria-hidden="true"><line x1="150" y1="150" x2="150" y2="12" stroke="#1f6feb" stroke-width="2" opacity=".45"/></g>' +
      '<circle class="rdr-pulse" cx="150" cy="150" r="10" fill="none" stroke="#1f6feb" stroke-width="1"/>' +
      '<circle cx="150" cy="150" r="4" fill="#1f6feb"/><text x="150" y="176" text-anchor="middle" font-size="9" fill="#1f6feb">موقعك</text>' +
      dotSvg +
      '</svg>' +
      '<table class="rdr-tbl"><thead><tr><th>العربية</th><th>النوع</th><th>المسافة</th><th>آخر تحديث</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="4">مفيش عربيات متاحة في النطاق ده دلوقتي</td></tr>') + '</tbody></table></div>' +
      (trucks.length ? '' : emptyState(d)) +
      oldLine +
      (trucks.length - avail.length ? '<div class="rdr-stale-note">' + (trucks.length - avail.length) + ' عربية موقعها قديم — مش محسوبة في المتاح</div>' : '') +
      legend(d) +
      '<div class="rdr-cards">' + pts.map(function (p, i) { return cardOf((d.trucks || []).filter(function (t) { return t && t.last && Number.isFinite(+t.distance_km); })[i] || p, i, map); }).join('') + '</div>' +
      '<div class="rdr-foot">' + footText() + ' النطاق: ' + (active ? active + ' كم' : (maxR ? maxR + ' كم' : 'الكل')) + '</div>' +
      '</div>';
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
    var anim = animate(countFound(data), { reduced: reduced, schedule: o.schedule, onStep: function (s) { if (counter) counter.textContent = String(s.count); } });
    return { reduced: reduced, anim: anim, show: show };
  }

  var api = { render: render, dots: dots, ago: ago, countFound: countFound, liveOf: liveOf, oldOf: oldOf, isStale: isStale,
    typeColors: typeColors, colorOf: colorOf, legend: legend, rangeBar: rangeBar, nextRadius: nextRadius, withRange: withRange,
    orderHref: orderHref, reachText: reachText, cardOf: cardOf, emptyState: emptyState,
    appearPlan: appearPlan, animate: animate, prefersReduced: prefersReduced, mount: mount, css: css,
    PALETTE: PALETTE, STAGGER_MS: STAGGER_MS, BASE_MS: BASE_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RadarClient = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
