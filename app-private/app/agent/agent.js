/* ديزل — غرفة الوكلاء · كل الأرقام من /api/agent-room · صفر أرقام ثابتة */
(function () {
  'use strict';
  var S = { data: null };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return (Math.round((+n || 0) * 100) / 100).toLocaleString('en-US'); }
  function egp(n) { return num(n) + ' ج.م'; }
  var MON = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  function dstr(s) { if (!s) return ''; var d = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s); if (isNaN(d)) return String(s); return d.getDate() + ' ' + MON[d.getMonth()]; }
  function when(s) { if (!s) return ''; var d = new Date(s); if (isNaN(d)) return ''; var hh = String(d.getHours()).padStart(2, '0'), mm = String(d.getMinutes()).padStart(2, '0'); return hh + ':' + mm; }
  function api(path) {
    return fetch('/api' + path, { credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-Requested-With': 'app' } })
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) { j = { error: t }; } if (!r.ok) { var er = new Error((j && j.error) || ('خطأ ' + r.status)); er.status = r.status; throw er; } return j; }); });
  }
  var tt = null;
  function toast(m, bad) { var t = $('#toast'); t.textContent = m; t.className = 'toast' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(function () { t.className = 'toast hidden'; }, 3500); }
  function sheetOpen(title, build) { $('#sheet-title').textContent = title; var b = $('#sheet-body'); b.innerHTML = ''; build(b); $('#sheet').classList.remove('hidden'); }
  function sheetClose() { $('#sheet').classList.add('hidden'); }

  var STATE = { on: ['شغال', 'acc'], wait: ['مستني تصرف', 'warn'], idle: ['فاضي', 'mute'], off: ['موقوف', 'bad'] };
  function statePill(st) { var m = STATE[st] || ['—', 'mute']; return '<span class="pill ' + m[1] + '"><span class="dotk"></span>' + m[0] + '</span>'; }
  function maxDays(r) { var m = 0; ((r.stopped && r.stopped.items) || []).forEach(function (i) { if (+i.days > m) m = +i.days; }); return m; }
  function itemsOf(r) { return (r.stopped && r.stopped.items) || []; }

  function boot() {
    return api('/agent-room').then(function (j) { S.data = j; render(); })
      .catch(function (e) {
        var m = $('#main'); m.innerHTML = '';
        if (e.status === 401 || e.status === 403) {
          var g = el('div', 'gate', '<h2>محتاج دخول</h2><p>' + esc(e.message || 'غرفة الوكلاء للإدارة والحسابات.') + '</p><a class="btn btn-primary" href="/staff/">الدخول من شاشة الإدارة</a>');
          m.appendChild(g); return;
        }
        m.appendChild(el('div', 'card', '<div class="empty">' + esc(e.message || 'مش قادر أحمّل') + '</div>'));
      });
  }

  function render() {
    var d = S.data; if (!d) return;
    var t = d.totals || {};
    $('#tb-sub').textContent = 'آخر تحديث ' + (when(d.at) || '—') + ' · ' + num(t.agents) + ' وكيل';
    var m = $('#main'); m.innerHTML = '';

    // شريط الأرقام
    var stats = el('div', 'stats');
    stats.innerHTML =
      '<div class="stat"><div class="n">' + num(t.agents) + '</div><div class="k">وكلاء</div></div>' +
      '<div class="stat wait"><div class="n">' + num(t.waiting) + '</div><div class="k">مستني تصرف</div></div>' +
      '<div class="stat on"><div class="n">' + num(t.working) + '</div><div class="k">شغال</div></div>' +
      '<div class="stat idle"><div class="n">' + num(t.stopped) + '</div><div class="k">بند واقف</div></div>';
    m.appendChild(stats);
    var pendLine = el('div', 'pend hidden', '');
    m.appendChild(pendLine);
    function showPend(n) {
      if (!(+n > 0)) { pendLine.classList.add('hidden'); return; }
      pendLine.innerHTML = '<div class="pend-t">+' + num(n) + ' طلبات وكالة مستنية المراجعة — مش متحسبة في الأرقام فوق</div>';
      var pb = el('button', 'btn btn-primary btn-sm', 'راجع الطلبات (' + num(n) + ')'); pb.type = 'button';
      pb.onclick = openSignups;
      pendLine.appendChild(pb);
      pendLine.classList.remove('hidden');
    }
    if (t.pending_agent_signups != null) showPend(+t.pending_agent_signups);
    else api('/signups').then(function (rows) {
      var pn = (rows || []).filter(function (r) { return r.kind === 'agent' && r.status === 'بانتظار المراجعة' && !r.agent; }).length;
      showPend(pn);
    }).catch(function () { });

    if (d.money) {
      var money = el('div', 'card');
      money.appendChild(el('div', 'card-h', '<div class="card-t">الفلوس</div><div class="xs muted">' + (+(t.open_trips || 0) ? num(t.open_trips) + ' نقلة مفتوحة' : 'مفيش نقلات مفتوحة') + '</div>'));
      var zt = [t.earned, t.paid, t.balance, t.margin_due, t.total_due].every(function (v) { return !(+v || 0); });
      if (zt) money.appendChild(el('div', 'small muted', 'مفيش حركة مالية على الوكلاء لحد دلوقتي — مفيش مكسب ولا مدفوعات ولا نسب مستحقة.'));
      else {
        var g = el('div', 'stats');
        g.innerHTML =
          '<div class="stat"><div class="n">' + num(t.earned) + '</div><div class="k">مكسب</div></div>' +
          '<div class="stat"><div class="n">' + num(t.paid) + '</div><div class="k">مدفوع</div></div>' +
          '<div class="stat"><div class="n">' + num(t.balance) + '</div><div class="k">رصيد</div></div>' +
          '<div class="stat"><div class="n">' + num(t.margin_due) + '</div><div class="k">نسب مستحقة</div></div>';
        money.appendChild(g);
      }
      m.appendChild(money);
    }

    var rows = (d.rows || []).slice();
    var waiting = rows.filter(function (r) { return r.state === 'wait'; }).sort(function (a, b) { return maxDays(b) - maxDays(a); });

    // مستنيين تصرف
    var wcard = el('div', 'card');
    wcard.appendChild(el('div', 'card-h', '<div class="card-t">مستنيين تصرف</div><div class="xs muted">' + waiting.length + '</div>'));
    if (!waiting.length) wcard.appendChild(el('div', 'empty', 'مفيش وكيل مستني تصرف دلوقتي.'));
    else {
      var wl = el('div', 'list'); wl.style.display = 'flex'; wl.style.flexDirection = 'column'; wl.style.gap = '10px';
      waiting.forEach(function (r) {
        var c = el('div', 'agent wait');
        var items = itemsOf(r).slice().sort(function (a, b) { return (+b.days || 0) - (+a.days || 0); });
        var html = '<div class="top"><div><div class="nm">' + esc(r.name) + '</div><div class="meta">' + esc(r.code) + (r.area ? ' · ' + esc(r.area) : '') + '</div></div>' + statePill(r.state) + '</div>';
        html += '<div class="stoplist">';
        items.slice(0, 4).forEach(function (i) {
          var dd = (i.days == null ? '' : (i.days === 0 ? 'النهاردة' : 'من ' + i.days + ' يوم'));
          html += '<div class="stopitem"><div><div class="si-t">' + esc(i.kind) + '</div><div class="si-s">' + esc(i.label || '') + ' · <span class="nw">' + esc(i.code || '') + '</span></div></div><span class="days' + (+i.days >= 2 ? ' old' : '') + '">' + esc(dd) + '</span></div>';
        });
        if (items.length > 4) html += '<div class="xs muted">و' + (items.length - 4) + ' كمان</div>';
        html += '</div>';
        c.innerHTML = html;
        c.onclick = function () { openAgent(r); };
        wl.appendChild(c);
      });
      wcard.appendChild(wl);
    }
    m.appendChild(wcard);

    // بنود واقفة (قايمة مستقلة)
    var all = [];
    rows.forEach(function (r) { itemsOf(r).forEach(function (i) { all.push({ agent: r, item: i }); }); });
    all.sort(function (a, b) { return (+b.item.days || 0) - (+a.item.days || 0); });
    var scard = el('div', 'card');
    scard.appendChild(el('div', 'card-h', '<div class="card-t">بنود واقفة</div><div class="xs muted">' + all.length + '</div>'));
    if (!all.length) scard.appendChild(el('div', 'empty', 'مفيش بنود واقفة.'));
    else {
      var sl = el('div', 'stoplist');
      all.slice(0, 30).forEach(function (x) {
        var dd = (x.item.days == null ? '' : (x.item.days === 0 ? 'النهاردة' : 'من ' + x.item.days + ' يوم'));
        var r = el('div', 'stopitem');
        r.innerHTML = '<div><div class="si-t">' + esc(x.item.kind) + '</div><div class="si-s">' + esc(x.item.label || '') + ' · ' + esc(x.agent.name) + ' · <span class="nw">' + esc(x.item.code || '') + '</span></div></div><span class="days' + (+x.item.days >= 2 ? ' old' : '') + '">' + esc(dd) + '</span>';
        r.onclick = function () { openAgent(x.agent); };
        sl.appendChild(r);
      });
      scard.appendChild(sl);
      if (all.length > 30) scard.appendChild(el('div', 'xs muted', 'أول ٣٠ من ' + all.length));
    }
    m.appendChild(scard);

    // كل الوكلاء
    var order = { wait: 0, on: 1, idle: 2, off: 3 };
    var sorted = rows.slice().sort(function (a, b) { return (order[a.state] == null ? 9 : order[a.state]) - (order[b.state] == null ? 9 : order[b.state]) || String(a.code).localeCompare(String(b.code)); });
    var shown = {};
    waiting.forEach(function (r) { shown[r.code] = 1; });
    all.forEach(function (x) { shown[x.agent.code] = 1; });
    var rest = sorted.filter(function (r) { return !shown[r.code]; });
    var acard = el('div', 'card');
    acard.appendChild(el('div', 'card-h', '<div class="card-t">باقي الوكلاء</div><div class="xs muted">' + rest.length + ' من ' + sorted.length + '</div>'));
    var al = el('div', 'stoplist');
    if (!rest.length) al.appendChild(el('div', 'empty', 'مفيش وكيل تاني — الكل ظاهر فوق.'));
    rest.forEach(function (r) {
      var rw = el('div', 'row');
      var extra = (r.open && r.open.count ? '<b>' + r.open.count + '</b> مفتوح · ' : '') + ((r.stopped && r.stopped.count) ? '<b>' + r.stopped.count + '</b> واقف' : '');
      rw.innerHTML = '<div class="r-main"><div class="r-t">' + esc(r.name) + '</div><div class="r-s"><span class="nw">' + esc(r.code) + '</span>' + (extra ? ' · ' + extra : ' · مفيش شغل مسجّل') + '</div></div>' + statePill(r.state);
      rw.onclick = function () { openAgent(r); };
      al.appendChild(rw);
    });
    acard.appendChild(al); m.appendChild(acard);

    if (!d.money) m.appendChild(el('div', 'card', '<div class="small muted">الأرقام المالية مش ظاهرة لدورك في النظام. الشغل والحالات بس.</div>'));
  }

  function openSignups() {
    sheetOpen('طلبات وكالة مستنية المراجعة', function (b) {
      b.appendChild(el('div', 'small muted', 'الطلبات دي مش متحسبة في أرقام الشاشة. المراجعة والقبول من شاشة الإدارة.'));
      var box = el('div', 'stoplist');
      b.appendChild(box);
      box.appendChild(el('div', 'empty', 'بيحمّل…'));
      api('/signups').then(function (rows) {
        box.innerHTML = '';
        var list = (rows || []).filter(function (r) { return r.kind === 'agent' && r.status === 'بانتظار المراجعة' && !r.agent; });
        if (!list.length) { box.appendChild(el('div', 'empty', 'مفيش طلبات مستنية دلوقتي.')); return; }
        list.forEach(function (r) {
          var d = el('div', 'stopitem');
          d.innerHTML = '<div><div class="si-t">' + esc(r.name || r.agent_name || r.username || 'طلب') + '</div><div class="si-s"><span class="nw">' + esc(r.code || r.id || '') + '</span>' + (r.phone ? ' · ' + esc(r.phone) : '') + (r.created_at ? ' · ' + esc(String(r.created_at).slice(0, 10)) : '') + '</div></div>';
          box.appendChild(d);
        });
      }).catch(function (e) {
        box.innerHTML = '';
        box.appendChild(el('div', 'empty', esc(e.server ? e.message : 'مش قادر أحمّل الطلبات — جرّب تاني')));
      });
    });
  }

  function openAgent(r) {
    sheetOpen(r.name + ' · ' + r.code, function (b) {
      var info = el('div', 'stoplist');
      function line(k, v) { var x = el('div', 'row'); x.innerHTML = '<div class="r-main"><div class="r-s">' + esc(k) + '</div></div><div class="r-v">' + esc(v == null || v === '' ? '—' : v) + '</div>'; return x; }
      info.appendChild(line('الحالة', (STATE[r.state] || ['—'])[0] + ' · ' + (r.status || '')));
      info.appendChild(line('المنطقة', r.area));
      info.appendChild(line('المسار', r.track));
      info.appendChild(line('تاريخ الانضمام', dstr(r.join_date)));
      info.appendChild(line('نسبة النقلة', r.pct + '%'));
      info.appendChild(line('رسم التسجيل', r.reg_fee ? egp(r.reg_fee) : '—'));
      info.appendChild(line('آخر نشاط', dstr(r.last)));
      b.appendChild(info);

      var open = (r.open && r.open.trips) || [];
      b.appendChild(el('div', 'card-t', 'شغل مفتوح (' + ((r.open && r.open.count) || 0) + ')'));
      if (!open.length) b.appendChild(el('div', 'small muted', 'مفيش نقلات مفتوحة على الوكيل.'));
      else {
        var ol = el('div', 'stoplist');
        open.forEach(function (t) {
          var x = el('div', 'stopitem');
          x.innerHTML = '<div><div class="si-t">' + esc(t.code) + ' · ' + esc(t.from || '') + ' ← ' + esc(t.to || '') + '</div><div class="si-s">' + esc(t.status) + ' · ' + esc(dstr(t.date)) + (t.driver ? ' · ' + esc(t.driver) : '') + (t.plate ? ' · <span class="nw">' + esc(t.plate) + '</span>' : '') + '</div><div class="si-s">' + esc(t.via || '') + '</div></div>';
          ol.appendChild(x);
        });
        b.appendChild(ol);
      }

      var items = itemsOf(r);
      b.appendChild(el('div', 'card-t', 'واقف مستني تصرف (' + ((r.stopped && r.stopped.count) || 0) + ')'));
      if (!items.length) b.appendChild(el('div', 'small muted', 'مفيش بنود واقفة.'));
      else {
        var sl = el('div', 'stoplist');
        items.forEach(function (i) {
          var dd = (i.days == null ? '' : (i.days === 0 ? 'النهاردة' : 'من ' + i.days + ' يوم'));
          var x = el('div', 'stopitem');
          x.innerHTML = '<div><div class="si-t">' + esc(i.kind) + '</div><div class="si-s">' + esc(i.label || '') + ' · <span class="nw">' + esc(i.code || '') + '</span></div></div><span class="days' + (+i.days >= 2 ? ' old' : '') + '">' + esc(dd) + '</span>';
          sl.appendChild(x);
        });
        b.appendChild(sl);
      }

      if (S.data.money && r.earn) {
        var e = r.earn;
        b.appendChild(el('div', 'card-t', 'الفلوس'));
        var ml = el('div', 'stoplist');
        function mline(k, v) { var x = el('div', 'row'); x.innerHTML = '<div class="r-main"><div class="r-s">' + esc(k) + '</div></div><div class="r-v">' + esc(v) + '</div>'; ml.appendChild(x); }
        var pairs = [['مكسب', e.earned], ['مدفوع', e.paid], ['رصيد', e.balance], ['نسب مستحقة', e.margin_due], ['المستحق كله', e.total_due]];
        if (!pairs.some(function (x) { return +x[1] || 0; })) ml.appendChild(el('div', 'small muted', 'مفيش فلوس مسجّلة على الوكيل.'));
        else pairs.forEach(function (x) { mline(x[0], egp(x[1])); });
        mline('مسجّلين', e.recruits + ' (معتمد ' + e.activated + ')');
        mline('نقلات مسجّلة', e.trips + ' · الشهر ' + e.month_trips);
        b.appendChild(ml);
      }
    });
  }

  $('#btn-refresh').addEventListener('click', function () { toast('بيحدّث…'); boot().then(function () { toast('اتحدّث'); }); });
  $('#sheet-close').addEventListener('click', sheetClose);
  $('#sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') sheetClose(); });
  boot().then(function () {
    var h = (location.hash || '').replace('#', '');
    if (h && S.data && S.data.rows) { var r = S.data.rows.filter(function (x) { return x.code === h; })[0]; if (r) openAgent(r); }
  });
})();
