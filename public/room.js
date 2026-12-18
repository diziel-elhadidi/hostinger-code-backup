/* ديزل — غرفة التحكم: شاشة واحدة. محتاج قرارك + صورة الشركة + سطر أوامر. والتابات الستة جوه «كل حاجة». */
(function () {
  'use strict';
/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var S = { meta: null, health: null, pills: null, reg: [], trips: [], deficit: null, trucks: [], ops: [], apr: null, emps: [], drivers: [], err: {}, pendingCmd: null };
  function el(t, cls, txt) { var e = document.createElement(t); if (cls) e.className = cls; if (txt != null) e.textContent = String(txt); return e; }
  function once(path, opts) {
    return fetch(path, Object.assign({ credentials: 'same-origin', headers: { 'X-Requested-With': 'app', 'X-App-Area': 'staff', accept: 'application/json' } }, opts || {}))
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) {} if (!r.ok) { var err = new Error(dzErrOf(j) || ('HTTP ' + r.status)); err.status = r.status; throw err; } return j; }); });
  }
  /* الموقع بيرفض الطلبات المتزامنة كتير (429) — بنعيد المحاولة مرتين بهدوء */
  function api(path, opts) {
    return once(path, opts).catch(function (e) {
      if (!(e.status === 429 || e.status === 503)) throw e;
      return new Promise(function (res) { setTimeout(res, 2000); })
        .then(function () { return once(path, opts); })
        .catch(function () { return new Promise(function (res) { setTimeout(res, 5000); }).then(function () { return once(path, opts); }); });
    });
  }
  function post(path, body) {
    return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': 'staff' }, body: JSON.stringify(body || {}) });
  }
  function put(path, body) {
    return api(path, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': 'staff' }, body: JSON.stringify(body || {}) });
  }
  function fmt(n) { if (n == null || n === '') return '—'; var x = Number(n); if (!isFinite(x)) return String(n); return x.toLocaleString('en-US'); }
  function ago(s) {
    if (!s) return '—'; var d = new Date(String(s).replace(' ', 'T')); if (isNaN(d.getTime())) return '—';
    var m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return 'دلوقتي'; if (m < 60) return 'من ' + m + ' دقيقة'; var h = Math.round(m / 60); if (h < 24) return 'من ' + h + ' ساعة'; return 'من ' + Math.round(h / 24) + ' يوم';
  }
  function flash(txt, kind) {
    var n = el('div', 'msg ' + (kind || ''), txt); n.style.position = 'fixed'; n.style.top = '14px'; n.style.left = '50%'; n.style.transform = 'translateX(-50%)';
    n.style.background = '#0E2A34'; n.style.border = '1px solid #2E7C8C'; n.style.borderRadius = '10px'; n.style.padding = '8px 14px'; n.style.zIndex = '90'; n.style.maxWidth = '80vw';
    document.body.appendChild(n); setTimeout(function () { n.remove(); }, 4000);
  }
  var OPEN = ['في الطريق', 'تم التحميل', 'جاري التنفيذ'];

  /* ---------- محتاج قرارك ---------- */
  function row(o) {
    var d = el('div', 'dec');
    if (o.sev) d.appendChild(el('span', 'sev ' + o.sev));
    d.appendChild(el('span', 'num', fmt(o.n)));
    var box = el('div'); box.style.flex = '1';
    box.appendChild(el('div', 't', o.title));
    if (o.sub) box.appendChild(el('div', 's', o.sub));
    if (o.extra) box.appendChild(o.extra);
    d.appendChild(box);
    if (o.btn) {
      d.appendChild(el('div', 'sp'));
      var b = o.href ? el('a', 'btn' + (o.primary ? ' brand' : ''), o.btn) : el('button', 'btn' + (o.primary ? ' brand' : ''), o.btn);
      if (o.href) b.href = o.href; else b.onclick = o.run;
      d.appendChild(b);
    }
    return d;
  }

  function approvalsBlock() {
    var recs = ((S.apr && S.apr.records) || []).slice(0, 3);
    if (!recs.length) return null;
    var box = el('div', 'inner');
    recs.forEach(function (r) {
      var line = el('div', 'irow');
      line.appendChild(el('span', 'l', r.label || r.code));
      line.appendChild(el('span', 'm', (r.kind || '') + ' · ' + (r.sub || '') + (r.by ? (' · من ' + r.by) : '') + ' · ' + ago(r.at)));
      line.appendChild(el('div', 'sp'));
      var ok = el('button', 'btn sm brand', 'اعتمد');
      var no = el('button', 'btn sm rej', 'ارفض');
      ok.onclick = function () { decide(r, 'approve', ok); };
      no.onclick = function () { decide(r, 'reject', no); };
      line.appendChild(ok); line.appendChild(no);
      box.appendChild(line);
    });
    return box;
  }

  function decide(r, kind, btn) {
    var body = {};
    if (kind === 'reject') {
      var note = window.prompt('سبب الرفض لـ ' + (r.label || r.code) + '؟', '');
      if (!note) return;
      body.note = note;
    }
    if (btn) { btn.disabled = true; btn.textContent = '…'; }
    post('/api/approvals/' + encodeURIComponent(r.entity) + '/' + encodeURIComponent(r.code) + '/' + kind, body)
      .then(function () { return reload(['apr', 'pills']); })
      .then(function () { renderDecisions(); flash(kind === 'approve' ? 'اتعمد: ' + (r.label || r.code) : 'اترفض: ' + (r.label || r.code), kind === 'approve' ? 'ok' : 'warn'); })
      .catch(function (e) { if (btn) { btn.disabled = false; btn.textContent = kind === 'approve' ? 'اعتمد' : 'ارفض'; } flash('مش قادر: ' + e.message, 'bad'); });
  }

  /* رقم ما يبانش كاذب: لو القراءة فشلت نقول «مش قادر أقرا» مش «مفيش» */
  function cant(k, what) { return 'مش قادر أقرا ' + what + (S.err[k] ? ' — ' + String(S.err[k]).slice(0, 60) : ''); }

  function renderDecisions() {
    var box = $('#decisions'); box.innerHTML = '';
    var pills = S.pills || {};
    var pend = (S.reg || []).filter(function (d) { return d.status === 'pending'; });
    var items = [];
    var apr = approvalsBlock();
    var aprErr = S.err.apr || S.err.pills;
    items.push({
      sev: (pills.approvals || 0) ? 'bad' : '', n: aprErr ? '—' : (pills.approvals || 0), primary: true,
      title: 'موافقات مستنية منك',
      sub: aprErr ? cant('apr', 'الموافقات') : ((pills.approvals || 0) ? ((S.apr && S.apr.records ? S.apr.records.length : 0) + ' طلب/عرض ظاهر تحت — اعتمد أو ارفض من هنا') : 'مفيش موافقات مستنية'),
      extra: aprErr ? null : apr,
      btn: aprErr ? 'حاول تاني' : ((pills.approvals || 0) ? 'كل الموافقات' : 'تمام'), href: aprErr ? null : '/staff/#/approvals',
      run: aprErr ? function () { S.err = {}; reload(['apr', 'pills']).then(function () { renderDecisions(); }); } : null,
    });
    if (pend.length) {
      var p0 = pend[0];
      items.push({
        sev: 'bad', n: pend.length, title: 'جهاز بيحاول يدخل بحسابك',
        sub: (p0.device || 'جهاز') + ' · ' + (p0.ip || '') + ' · آخر محاولة ' + ago(p0.last_seen),
        btn: 'وافق على الجهاز', primary: true, run: function (ev) { approveDevice(p0.id, ev.target); },
      });
    } else {
      items.push({ n: S.err.reg ? '—' : 0, title: 'أجهزة مستنية موافقة', sub: S.err.reg ? cant('reg', 'الأجهزة') : 'كل الأجهزة اللي بتدخل حسابك معتمدة', btn: 'أجهزتي', href: '/staff/#/sessions' });
    }
    items.push({
      n: S.err.pills ? '—' : (pills.quotes || 0), title: 'عروض أسعار مستنية رد الموردين',
      sub: S.err.pills ? cant('pills', 'العروض') : ((pills.quotes || 0) ? 'افتح المقارنة واختار' : 'مفيش عروض مستنية'),
      btn: (pills.quotes || 0) ? 'افتح المقارنة' : 'تمام', href: '/staff/#/quotes',
    });
    var cargo = (S.deficit && S.deficit.counts && S.deficit.counts.cargo) || {};
    items.push({
      n: S.err.deficit ? '—' : (cargo.no_report || 0), title: 'عجز بضاعة مسجل بلا بلاغ',
      sub: S.err.deficit ? cant('deficit', 'العجز') : (cargo.no_report ? ('من ' + fmt(cargo.rows || 0) + ' صف عجز مسجل — صف واحد بلا بلاغ') : 'كل صفوف العجز ليها بلاغ'),
      btn: cargo.no_report ? 'افتح العجز' : 'تمام', href: '/staff/#/deficit',
    });
    items.forEach(function (o) { box.appendChild(row(o)); });
    $('#decCount').textContent = '· ' + items.length + ' حاجات بس';
  }

  function approveDevice(id, btn) {
    if (btn) { btn.setAttribute('disabled', 'disabled'); btn.textContent = 'بيعتمد…'; }
    post('/api/sessions/' + encodeURIComponent(id) + '/reg-approve', {})
      .then(function () { return reload(['reg']); })
      .then(function () { renderDecisions(); flash('الجهاز اتعمد', 'ok'); })
      .catch(function (e) { if (btn) { btn.removeAttribute('disabled'); btn.textContent = 'وافق على الجهاز'; } flash('مش قادر أعتمد: ' + e.message, 'bad'); });
  }

  /* ---------- الأسطول ---------- */
  function opsEmployees() { return (S.emps || []).filter(function (e) { return /أوبريشن|عمليات/.test(String(e.role || e.job || '')); }); }

  function renderFleet() {
    var box = $('#fleet'); if (!box) return; box.innerHTML = '';
    var tr = S.trucks || [];
    if (!tr.length) { box.appendChild(el('div', 'muted', S.err.trucks ? ('مش قادر أقرا الأسطول: ' + S.err.trucks) : 'مفيش عربيات مسجلة')); return; }
    var inOp = tr.filter(function (t) { return String(t.status) === 'في عملية'; }).length;
    var free = tr.filter(function (t) { return String(t.status) === 'متاحة'; }).length;
    var bad = tr.filter(function (t) { var l = String(t.license_status || ''); return l && !/ساري|معتمد/.test(l); }).length;
    var done = tr.filter(function (t) { return String(t.completeness || '').indexOf('ناقص') < 0 && t.completeness; }).length;
    var big = el('div', 'big'); big.innerHTML = fmt(tr.length) + ' <small>عربية في الأسطول</small>';
    box.appendChild(big);
    var bar = el('div', 'fbar');
    var a = el('i', 'a'); a.style.width = (tr.length ? Math.round(inOp / tr.length * 100) : 0) + '%'; bar.appendChild(a);
    var b = el('i', 'b'); b.style.width = (tr.length ? Math.round(free / tr.length * 100) : 0) + '%'; bar.appendChild(b);
    box.appendChild(bar);
    [['في عملية', fmt(inOp), ''], ['متاحة', fmt(free), 'ok'], ['رخصة «غير مسجل»', fmt(bad), bad ? 'warn' : '']].forEach(function (r) {
      var d = el('div', 'kv'); d.appendChild(el('span', '', r[0]));
      var v = el('span', '', r[1]); v.style.fontWeight = '800'; if (r[2]) v.style.color = r[2] === 'ok' ? '#7BE0A2' : '#FFD479';
      d.appendChild(v); box.appendChild(d);
    });
    var docs = el('div', 'kv'); docs.appendChild(el('span', '', 'ملفات مرفوعة للأسطول'));
    var dv = el('span', '', done ? (done + ' من ' + tr.length + ' مكتملة') : 'مفيش ملف مرفوع (0)'); dv.style.fontWeight = '800'; dv.style.color = done ? '' : '#93AEBA';
    docs.appendChild(dv); box.appendChild(docs);

    tr.slice(0, 2).forEach(function (t) {
      var r = el('div', 'row');
      var left = el('div');
      left.appendChild(el('div', 'p', String(t.head_plate || t.code || '')));
      var m = String(t.type || '') + (t.status ? (' · ' + t.status) : '') + (t.license_status && !/ساري|معتمد/.test(String(t.license_status)) ? (' · رخصة ' + t.license_status) : '');
      left.appendChild(el('div', 'm', m));
      r.appendChild(left); r.appendChild(el('div', 'sp'));
      var sel = el('select');
      var o0 = el('option', '', 'أسند لـ…'); o0.value = ''; sel.appendChild(o0);
      opsEmployees().slice(0, 12).forEach(function (e) { var o = el('option', '', (e.name || e.code)); o.value = e.code; sel.appendChild(o); });
      var btn = el('button', 'btn sm', 'أسند');
      btn.onclick = function () {
        if (!sel.value) { flash('اختار موظف الأول', 'warn'); return; }
        btn.disabled = true;
        put('/api/trucks/' + encodeURIComponent(t.code), { ops_emp: sel.value })
          .then(function () { return reload(['trucks']); })
          .then(function () { renderFleet(); flash('العربية اتسندت', 'ok'); })
          .catch(function (e) { btn.disabled = false; flash('مش قادر أسند: ' + e.message, 'bad'); });
      };
      r.appendChild(sel); r.appendChild(btn);
      box.appendChild(r);
    });
  }

  /* ---------- العمليات المفتوحة ---------- */
  function renderOps() {
    var box = $('#ops'); if (!box) return; box.innerHTML = '';
    var all = S.ops || [];
    var open = all.filter(function (o) { return OPEN.indexOf(String(o.status)) >= 0; });
    if (!all.length) { box.appendChild(el('div', 'muted', S.err.ops ? ('مش قادر أقرا العمليات: ' + S.err.ops) : 'مفيش عمليات')); return; }
    var big = el('div', 'big'); big.innerHTML = fmt(open.length) + ' <small>عملية مفتوحة دلوقتي</small>';
    box.appendChild(big);
    OPEN.forEach(function (st) {
      var n = open.filter(function (o) { return String(o.status) === st; }).length;
      var d = el('div', 'kv'); d.appendChild(el('span', '', st)); var v = el('span', '', fmt(n)); v.style.fontWeight = '800'; d.appendChild(v); box.appendChild(d);
    });
    var un = open.filter(function (o) { return !o.ops_emp_name || String(o.ops_emp_name) === 'غير مسندة'; }).length;
    var iss = open.filter(function (o) { return String(o.issue || '').trim(); }).length;
    var d1 = el('div', 'kv'); d1.appendChild(el('span', '', 'مش مسندة لموظف')); var v1 = el('span', '', fmt(un)); v1.style.fontWeight = '800'; v1.style.color = un ? '#FF8A80' : ''; d1.appendChild(v1); box.appendChild(d1);
    var d2 = el('div', 'kv'); d2.appendChild(el('span', '', 'فيها مشاكل')); var v2 = el('span', '', fmt(iss)); v2.style.fontWeight = '800'; v2.style.color = iss ? '#FFD479' : ''; d2.appendChild(v2); box.appendChild(d2);

    open.slice(0, 2).forEach(function (o) {
      var r = el('div', 'row');
      var left = el('div');
      left.appendChild(el('div', 'p', String(o.code) + ' · ' + String(o.client_name || '')));
      left.appendChild(el('div', 'm', String(o.from_place || '') + ' ← ' + String(o.to_place || '') + ' · ' + String(o.plate || 'مفيش عربية') + (o.issue ? (' · ' + String(o.issue).slice(0, 40)) : '')));
      r.appendChild(left); r.appendChild(el('div', 'sp'));
      var tsel = el('select'); var t0 = el('option', '', 'عربية…'); t0.value = ''; tsel.appendChild(t0);
      (S.trucks || []).filter(function (t) { return String(t.status) === 'متاحة'; }).slice(0, 20).forEach(function (t) { var op = el('option', '', String(t.head_plate || t.code)); op.value = t.code; tsel.appendChild(op); });
      var dsel = el('select'); var d0 = el('option', '', 'سائق…'); d0.value = ''; dsel.appendChild(d0);
      (S.drivers || []).slice(0, 20).forEach(function (d) { var op = el('option', '', String(d.name || d.code)); op.value = d.code; dsel.appendChild(op); });
      var btn = el('button', 'btn sm brand', 'أسند');
      btn.onclick = function () {
        if (!tsel.value && !dsel.value) { flash('اختار عربية أو سائق', 'warn'); return; }
        var body = {}; if (tsel.value) body.truck = tsel.value; if (dsel.value) body.driver = dsel.value;
        btn.disabled = true;
        put('/api/operations/' + encodeURIComponent(o.code), body)
          .then(function () { return reload(['ops', 'trucks']); })
          .then(function () { renderOps(); renderFleet(); flash('النقلة اتسندت', 'ok'); })
          .catch(function (e) { btn.disabled = false; flash('مش قادر أسند: ' + e.message, 'bad'); });
      };
      r.appendChild(tsel); r.appendChild(dsel); r.appendChild(btn);
      box.appendChild(r);
    });
  }

  /* ---------- فلوس + خريطة + اختناقات ---------- */
  function renderMoney() {
    var box = $('#money'); if (!box) return; box.innerHTML = '';
    var col = (S.deficit && S.deficit.counts && S.deficit.counts.collection) || {};
    if (S.err.deficit) { box.appendChild(el('div', 'muted', cant('deficit', 'التحصيلات'))); return; }
    var big = el('div', 'big'); big.innerHTML = (col.total != null ? fmt(col.total) + ' <small>مستحق تحصيله</small>' : '—');
    box.appendChild(big);
    [['متأخرات', col.overdue != null ? fmt(col.overdue) + ' ج.م' : '—', '#FFD479'],
     ['عملاء عليهم متأخر', col.clients != null ? fmt(col.clients) + ' عميل' : '—', ''],
     ['متأخر أكثر من 30 يوم', fmt(Number(col.b30 || 0) + Number(col.b60 || 0) + Number(col.b90 || 0)) + ' ج.م', '']].forEach(function (r) {
      var d = el('div', 'kv'); d.appendChild(el('span', '', r[0])); var v = el('span', '', r[1]); v.style.fontWeight = '800'; if (r[2]) v.style.color = r[2]; d.appendChild(v); box.appendChild(d);
    });
  }

  function renderLive() {
    var trips = (S.trips || []);
    $('#trucksCount').textContent = trips.length ? (trips.length + ' رحلة') : (S.err.trips ? 'مش قادر أقرا الرحلات' : 'مفيش رحلات مفتوحة');
    var pins = $('#pins'); pins.innerHTML = '';
    /* مفيش إحداثيات GPS جوه رد التتبع، فمفيش دبابيس مزوّقة: نقول الحقيقة ونسمّي الرحلات */
    var withGps = trips.filter(function (t) { return t && (t.lat || t.lng || t.last_lat || t.last_lng); }).length;
    var note = el('div'); note.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;gap:6px;padding:14px 18px;text-align:center';
    note.appendChild(el('div', 'muted', withGps ? (withGps + ' من ' + trips.length + ' رحلة معاها إحداثيات') : (trips.length ? 'مفيش إحداثيات GPS للرحلات دلوقتي — الخريطة بتتحرك لما السائق يفتح التطبيق' : (S.err.trips ? 'مش قادر أقرا الرحلات' : 'مفيش رحلات مفتوحة'))));
    trips.slice(0, 3).forEach(function (t) {
      var line = el('div', ''); line.style.fontSize = '12px';
      line.textContent = String(t.plate || t.truck || '—') + ' · ' + String(t.from_place || '') + ' ← ' + String(t.to_place || '') + (t.status ? (' · ' + t.status) : '');
      note.appendChild(line);
    });
    pins.appendChild(note);
    var pills = S.pills || {}, car = (S.deficit && S.deficit.counts && S.deficit.counts.cargo) || {};
    var bn = $('#bn'); bn.innerHTML = '';
    [['صفوف عجز بضاعة (فرق وزن)', fmt(car.rows || 0), car.no_report ? (car.no_report + ' بلا بلاغ') : '', car.no_report ? 'warn' : ''],
     ['نزاع وحادثة مفتوحة', fmt(pills.incidents || 0), (pills.incidents ? 'مفتوح' : ''), pills.incidents ? 'bad' : ''],
     ['مهام متأخرة', fmt(pills.tasks || 0), (pills.tasks ? 'مستنية' : ''), pills.tasks ? 'bad' : ''],
     ['أوامر شغل مستنية', fmt(pills.workorders || 0), '', '']].forEach(function (r) {
      var d = el('div', 'bn'); d.appendChild(el('b', '', r[1])); d.appendChild(el('span', '', r[0]));
      if (r[2]) d.appendChild(el('span', 'tag ' + r[3], r[2]));
      bn.appendChild(d);
    });
    renderFleet(); renderOps(); renderMoney();
  }

  /* ---------- سطر الأوامر ---------- */
  function askCmd(text, confirm) {
    return post('/api/aihq/cmd', { text: text, confirm: !!confirm });
  }
  function showCmd(o) {
    S.pendingCmd = o;
    $('#confirm').style.display = 'flex';
    $('#cQ').textContent = (o.title || '') + (o.kind === 'query' ? ' · من بيانات النظام' : (o.kind === 'action' ? ' · محتاج تأكيدك' : ''));
    var lines = (o.lines || []).join(' — ');
    $('#cA').textContent = o.error ? o.error : lines;
    $('#cA').style.color = o.error ? '#FF8A80' : '';
    var run = $('#cRun');
    var wired = !!(o.action && o.action.ready !== false);
    if (o.kind === 'action' && !o.ok && wired) { run.style.display = 'inline-flex'; run.disabled = false; run.textContent = (o.action && o.action.label) || 'نفّذ'; }
    else {
      run.style.display = 'none';
      if (o.kind === 'action' && o.action && o.action.ready === false) { $('#cA').textContent = lines + ' — الأمر ده لسه مش موصول: ' + (o.action.reason || ''); $('#cA').style.color = '#FFD479'; }
    }
    $('#cCancel').textContent = o.kind === 'action' ? 'الغِ' : 'تمام';
  }
  function hideCmd() { $('#confirm').style.display = 'none'; S.pendingCmd = null; }

  function paint() {
    var me = (S.meta && S.meta.user) || {};
    var ok = !!(S.health && S.health.ok);
    $('#sys').className = 'pill' + (ok ? '' : ' bad');
    $('#sys').innerHTML = '<span class="dot"></span> ' + (ok ? 'النظام شغال' : 'النظام مش متاح');
    var roleTxt = (me.role_name || me.role || ''); var nameTxt = (me.name || me.username || '');
    $('#sub').textContent = 'أهلاً ' + nameTxt + (roleTxt && roleTxt !== nameTxt ? ' · ' + roleTxt : '') + ' · آخر تحديث ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    renderDecisions(); renderLive();
  }

  var JOBS = {
    meta: function () { return api('/api/meta').then(function (j) { S.meta = j; }); },
    health: function () { return api('/api/health').then(function (j) { S.health = j; }); },
    pills: function () { return api('/api/pills').then(function (j) { S.pills = j; }); },
    reg: function () { return api('/api/sessions').then(function (j) { S.reg = (j && j.registered) || []; }); },
    trips: function () { return api('/api/tracking').then(function (j) { S.trips = (j && j.trips) || []; }); },
    deficit: function () { return api('/api/deficit').then(function (j) { S.deficit = j; }); },
    trucks: function () { return api('/api/trucks').then(function (j) { S.trucks = Array.isArray(j) ? j : ((j && j.rows) || []); }); },
    ops: function () { return api('/api/operations').then(function (j) { S.ops = Array.isArray(j) ? j : ((j && j.rows) || []); }); },
    apr: function () { return api('/api/approvals').then(function (j) { S.apr = j; }); },
    emps: function () { return api('/api/employees').then(function (j) { S.emps = Array.isArray(j) ? j : ((j && j.rows) || []); }); },
    drivers: function () { return api('/api/drivers').then(function (j) { S.drivers = Array.isArray(j) ? j : ((j && j.rows) || []); }); },
  };
  /* 3 طلبات مع بعض بالكتير (الموقع بيرفض الموجة الكبيرة)، وكل جزء بيتحط أول ما يوصل */
  function reload(keys) {
    var ks = (keys || Object.keys(JOBS)).slice(), i = 0, running = 0;
    return new Promise(function (done) {
      function next() {
        if (i >= ks.length && running === 0) return done();
        while (running < 3 && i < ks.length) {
          running++;
          (function (k) {
            JOBS[k]().catch(function (e) { S.err[k] = e.message; }).then(function () {
              running--; try { paint(); } catch (e) {}
              setTimeout(next, 120);
            });
          })(ks[i++]);
        }
      }
      next();
    });
  }
  function load() { S.err = {}; return reload(); }

  function boot() {
    $('#allBtn').onclick = function () { $('#ovFrame').src = '/control.html'; $('#ov').style.display = 'flex'; };
    $('#ovClose').onclick = function () { $('#ov').style.display = 'none'; $('#ovFrame').src = 'about:blank'; };
    $('#refresh').onclick = function () { $('#sub').textContent = 'بيحدّث…'; load().then(paint).then(function () { $('#sub').textContent = 'اتحدّث · ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }); };
    $('#ask').onclick = submit;
    $('#q').onkeydown = function (e) { if (e.key === 'Enter') submit(); };
    $('#cCancel').onclick = hideCmd;
    $('#cRun').onclick = function () {
      if (!S.pendingCmd) return;
      var btn = $('#cRun'); btn.disabled = true; btn.textContent = 'بينفّذ…';
      askCmd(S.pendingCmd.text, true).then(function (o) { showCmd(o); if (o.ok) flash('اتنفّذ', 'ok'); })
        .catch(function (e) { flash(e.message, 'bad'); btn.disabled = false; });
    };
    document.querySelectorAll('.chip').forEach(function (c) { c.onclick = function () { $('#q').value = c.getAttribute('data-c'); submit(); }; });
    $('#mic').onclick = function () { flash('الصوت لسه مش متفعّل — بيتفتح بفلاج بعد قرار محمد', 'warn'); };
    function submit() {
      var t = $('#q').value.trim(); if (!t) return;
      $('#cQ').textContent = 'بيفهم…'; $('#cA').textContent = ''; $('#confirm').style.display = 'flex'; $('#cRun').style.display = 'none'; $('#cCancel').textContent = 'تمام';
      askCmd(t, false).then(showCmd).catch(function (e) { $('#cQ').textContent = 'مش قادر أفهم'; $('#cA').textContent = e.message; });
    }
    load().then(paint).catch(function (e) { $('#sub').textContent = 'خطأ: ' + e.message; });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
