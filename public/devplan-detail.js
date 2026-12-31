/* ديزل — درج تفاصيل بند في لوحة الخطط (#/devdocs)
   ملف مستقل: بيضيف كليك على صفوف اللوحة ويفتح درج تفاصيل بنظام تصميم ديزل.
   مفيش تعديل على app.js، مفيش endpoint جديد. بيانات البند من /api/devplan اللي الصفحة محمّلة أصلاً. */
(function () {
  'use strict';
/* dzLoc (بند تدقيق النصوص ٤ — ١٨ ديسمبر ٢٠٢٦): لغة التنسيق تتبع لغة الواجهة — ar-EG للعربي وen-GB للإنجليزي، والأرقام لاتينية */
if (typeof window !== 'undefined' && !window.dzLoc) window.dzLoc = function () {
  var en = false; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') en = (p.lang === 'en'); else en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {}
  return en ? 'en-GB' : 'ar-EG-u-nu-latn';
};

/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

  if (window.__DZ_PLAN_DETAIL) return;
  window.__DZ_PLAN_DETAIL = true;

  var TOKENS = {
    '--dz-bg': '#1B2A31', '--dz-card': '#24363D', '--dz-raised': '#2A3E46',
    '--dz-text': '#CBD9DE', '--dz-muted': '#93AAB2', '--dz-line': '#33474F',
    '--dz-brand': '#4CB3CD', '--dz-accent': '#00C2CB', '--dz-on-brand': '#04222B',
    '--dz-success': '#5BD69A', '--dz-warning': '#F2C467', '--dz-danger': '#FF7B6E',
    '--dz-r-md': '14px', '--dz-r-lg': '22px', '--dz-sm': '8px', '--dz-md': '16px', '--dz-lg': '24px',
    '--dz-font-body': "'Readex Pro','Noto Sans Arabic','Segoe UI',Tahoma,sans-serif",
    '--dz-font-title': "'Reem Kufi','Readex Pro','Noto Sans Arabic','Segoe UI',Tahoma,sans-serif"
  };

  var GATE = { tech: 'تقني', legal: 'قانوني', ops: 'تشغيل', run: 'تشغيل يومي' };

  // صاحب القرار على كل بنود لوحة الخطط = المالك (قرار محمد).
  // /api/devplan مفيهوش حقل decision_maker لحد ما يتضاف، فالقيمة دي ثابتة هنا.
  var DECISION_MAKER = 'محمد الحديدي — المالك';

  function statusTone(s) {
    s = String(s || '');
    if (/منفذ|معتمد|تم الرفع/.test(s)) return 'success';
    if (/قيد التنفيذ|قيد المراجعة|تحت الرفع|تم من الوكيل|جاهز/.test(s)) return 'brand';
    if (/مؤجل/.test(s)) return 'warning';
    if (/ملغي/.test(s)) return 'danger';
    return 'muted';
  }

  function css() {
    if (document.getElementById('dzpd-css')) return;
    var st = document.createElement('style');
    st.id = 'dzpd-css';
    var vars = Object.keys(TOKENS).map(function (k) { return k + ':' + TOKENS[k] + ';'; }).join('');
    st.textContent =
      ':root{' + vars + '}' +
      '.dzpd-scrim{position:fixed;inset:0;background:rgba(4,12,16,.62);opacity:0;pointer-events:none;transition:opacity .18s;z-index:9998}' +
      '.dzpd-scrim.is-open{opacity:1;pointer-events:auto}' +
      '.dzpd-sheet{position:fixed;left:0;right:0;bottom:0;z-index:9999;background:var(--dz-card);color:var(--dz-text);' +
        'font-family:var(--dz-font-body);border-radius:var(--dz-r-lg) var(--dz-r-lg) 0 0;border-top:1px solid var(--dz-line);' +
        'max-height:86vh;overflow-y:auto;transform:translateY(102%);transition:transform .22s ease;padding:var(--dz-md) var(--dz-md) var(--dz-lg);' +
        'box-shadow:0 -18px 48px rgba(0,0,0,.45)}' +
      '.dzpd-sheet.is-open{transform:translateY(0)}' +
      '@media (min-width:641px){.dzpd-sheet{top:0;left:auto;right:0;bottom:0;width:min(520px,92vw);max-height:none;' +
        'border-radius:var(--dz-r-lg) 0 0 var(--dz-r-lg);border-top:0;border-left:1px solid var(--dz-line);' +
        'transform:translateX(103%);box-shadow:-18px 0 48px rgba(0,0,0,.45);padding:var(--dz-lg)}' +
        '.dzpd-sheet.is-open{transform:translateX(0)}.dzpd-grab{display:none}}' +
      '.dzpd-grab{width:44px;height:4px;border-radius:4px;background:var(--dz-line);margin:2px auto 14px}' +
      '.dzpd-head{display:flex;align-items:flex-start;gap:12px}' +
      '.dzpd-serial{font-family:var(--dz-font-body);font-size:12px;color:var(--dz-on-brand);background:var(--dz-accent);' +
        'border-radius:8px;padding:3px 8px;direction:ltr;flex:0 0 auto;margin-top:4px}' +
      '.dzpd-title{font-family:var(--dz-font-title);font-size:20px;line-height:1.35;margin:0;flex:1}' +
      '.dzpd-x{flex:0 0 auto;width:36px;height:36px;border-radius:12px;border:1px solid var(--dz-line);background:transparent;' +
        'color:var(--dz-muted);font-size:20px;line-height:1;cursor:pointer}' +
      '.dzpd-chips{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0 6px}' +
      '.dzpd-chip{font-size:12px;padding:5px 10px;border-radius:999px;border:1px solid var(--dz-line);color:var(--dz-muted);background:var(--dz-raised)}' +
      '.dzpd-chip.is-success{color:#04241a;background:var(--dz-success);border-color:var(--dz-success)}' +
      '.dzpd-chip.is-brand{color:var(--dz-on-brand);background:var(--dz-brand);border-color:var(--dz-brand)}' +
      '.dzpd-chip.is-warning{color:#2a1d00;background:var(--dz-warning);border-color:var(--dz-warning)}' +
      '.dzpd-chip.is-danger{color:#2a0606;background:var(--dz-danger);border-color:var(--dz-danger)}' +
      '.dzpd-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:14px}' +
      '@media (max-width:520px){.dzpd-grid{grid-template-columns:1fr}}' +
      '.dzpd-f{background:var(--dz-raised);border:1px solid var(--dz-line);border-radius:var(--dz-r-md);padding:10px 12px}' +
      '.dzpd-f span{display:block;font-size:12px;color:var(--dz-muted);margin-bottom:4px}' +
      '.dzpd-f b{font-weight:600;font-size:15px;line-height:1.4;word-break:break-word}' +
      '.dzpd-f.is-wide{grid-column:1/-1}' +
      '.dzpd-f.is-empty b{color:var(--dz-muted);font-weight:400}' +
      '.dzpd-f.is-ring{display:flex;align-items:center;justify-content:space-between;gap:12px}' +
      '.dzpd-f.is-ring span{margin:0}' +
      '.dzpd-ring{flex:0 0 auto;display:block}' +
      '.dzpd-foot{display:flex;gap:10px;margin-top:16px}' +
      '.dzpd-btn{flex:1;min-height:54px;border-radius:var(--dz-r-md);border:1px solid var(--dz-line);background:transparent;' +
        'color:var(--dz-text);font-family:var(--dz-font-body);font-size:16px;cursor:pointer}' +
      '.dzpd-btn.is-main{background:var(--dz-accent);color:var(--dz-on-brand);border-color:var(--dz-accent);font-weight:600}' +
      'tbody tr.dzpd-row{cursor:pointer}' +
      'tbody tr.dzpd-row:hover>td{background:rgba(76,179,205,.08)}';
    document.head.appendChild(st);
  }

  var CACHE = null, CACHE_AT = 0;

  function loadItems() {
    if (CACHE && Date.now() - CACHE_AT < 60000) return Promise.resolve(CACHE);
    return fetch('/api/devplan', { headers: { 'X-App-Area': 'staff', 'X-Requested-With': 'app' }, credentials: 'same-origin' })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var plans = {};
        (j.plans || []).forEach(function (p) { plans[p.id] = p.name || p.title; });
        var map = {};
        (j.rows || []).forEach(function (x) { map[x.id] = x; });
        CACHE = { map: map, plans: plans };
        CACHE_AT = Date.now();
        return CACHE;
      });
  }

  // ٣١ ديسمبر ٢٠٢٦ (XSS): كل النداءات بتبعت **نص** (حالة البند · اسم المستشار · رأيه · نص الخطوة).
  // كان بيحطها كـinnerHTML ⇒ أي < في بيانات السيرفر بتتنفّذ. بقى textContent.
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = String(text);
    return n;
  }

  function field(label, value, wide, empty) {
    var blank = (value == null || value === '' || value === 'null' || value === 'undefined');
    var d = el('div', 'dzpd-f' + (wide ? ' is-wide' : '') + ((empty || blank) ? ' is-empty' : ''));
    d.appendChild(el('span', null, label));
    d.appendChild(el('b', null, blank ? 'غير مسجل' : String(value)));
    return d;
  }

  function ringSvg(pct) {
    var NS = 'http://www.w3.org/2000/svg';
    var p = Math.max(0, Math.min(100, Number(pct) || 0));
    var size = 56, sw = 6, r = (size - sw) / 2, c = 2 * Math.PI * r;
    function svgEl(tag, attrs) {
      var n = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
      return n;
    }
    var svg = svgEl('svg', { viewBox: '0 0 ' + size + ' ' + size, width: size, height: size, class: 'dzpd-ring', role: 'img', 'aria-label': 'نسبة الإنجاز ' + p + '%' });
    svg.appendChild(svgEl('circle', { cx: size / 2, cy: size / 2, r: r, fill: 'none', stroke: 'var(--dz-line)', 'stroke-width': sw }));
    svg.appendChild(svgEl('circle', {
      cx: size / 2, cy: size / 2, r: r, fill: 'none', stroke: 'var(--dz-accent)', 'stroke-width': sw,
      'stroke-linecap': 'round', 'stroke-dasharray': c, 'stroke-dashoffset': c * (1 - p / 100),
      transform: 'rotate(-90 ' + size / 2 + ' ' + size / 2 + ')'
    }));
    var t = svgEl('text', { x: size / 2, y: size / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central', direction: 'ltr', fill: 'var(--dz-text)', 'font-size': '13', 'font-weight': '600' });
    t.textContent = p + '%';
    svg.appendChild(t);
    return svg;
  }

  function ringField(label, pct) {
    var d = el('div', 'dzpd-f is-ring');
    d.appendChild(el('span', null, label));
    d.appendChild(ringSvg(pct));
    return d;
  }

  function fmtDate(v) {
    if (!v) return null;
    var d = new Date(v);
    if (isNaN(d)) return String(v);
    try { return d.toLocaleDateString(dzLoc(), { day: '2-digit', month: '2-digit', year: 'numeric' }); } catch (e) { return String(v); }
  }

  var ui = null;

  function close() {
    if (!ui) return;
    ui.sheet.classList.remove('is-open');
    ui.scrim.classList.remove('is-open');
    var s = ui;
    ui = null;
    setTimeout(function () { if (s.sheet.parentNode) s.sheet.parentNode.removeChild(s.sheet); if (s.scrim.parentNode) s.scrim.parentNode.removeChild(s.scrim); }, 240);
  }

  function open(id) {
    loadItems().then(function (data) {
      var it = data.map[id];
      if (!it) return;
      css();
      close();
      var scrim = el('div', 'dzpd-scrim');
      var sheet = el('div', 'dzpd-sheet');
      sheet.setAttribute('role', 'dialog');
      sheet.setAttribute('aria-modal', 'true');

      sheet.appendChild(el('div', 'dzpd-grab'));

      var head = el('div', 'dzpd-head');
      head.appendChild(el('div', 'dzpd-serial', 'PL-' + String(it.id).padStart(4, '0')));
      head.appendChild(el('h2', 'dzpd-title', it.title || 'بند'));
      var x = el('button', 'dzpd-x', '×');
      x.type = 'button';
      x.setAttribute('aria-label', 'إغلاق');
      x.addEventListener('click', close);
      head.appendChild(x);
      sheet.appendChild(head);

      var chips = el('div', 'dzpd-chips');
      chips.appendChild(el('span', 'dzpd-chip is-' + statusTone(it.status), it.status || 'بدون حالة'));
      var planName = data.plans[it.plan_id];
      if (planName) chips.appendChild(el('span', 'dzpd-chip', planName));
      if (it.gate) chips.appendChild(el('span', 'dzpd-chip', 'البوابة: ' + (GATE[it.gate] || it.gate)));
      if (it.phase) chips.appendChild(el('span', 'dzpd-chip', 'المرحلة: م' + it.phase));
      sheet.appendChild(chips);

      var grid = el('div', 'dzpd-grid');
      grid.appendChild(field('البند', it.title, true));
      grid.appendChild(field('الحالة', it.status));
      grid.appendChild(field('الخطة', planName));
      grid.appendChild(field('البوابة', GATE[it.gate] || it.gate));
      grid.appendChild(field('المسؤول', it.owner));
      grid.appendChild(field('نوع المسؤول', it.owner_kind));
      grid.appendChild(field('صاحب القرار', DECISION_MAKER));
      grid.appendChild(field('مين نفّذ', null, false, true));
      var pctVal = (it.pct_eff != null ? it.pct_eff : it.pct);
      grid.appendChild(pctVal == null ? field('نسبة الإنجاز', null) : ringField('نسبة الإنجاز', pctVal));
      grid.appendChild(field('القسم', it.dept));
      grid.appendChild(field('تاريخ الاستحقاق', fmtDate(it.due)));
      grid.appendChild(field('آخر تحديث', fmtDate(it.updated_at) + (it.updated_by ? ' · ' + it.updated_by : '')));
      grid.appendChild(field('الملاحظة', it.note, true));
      sheet.appendChild(grid);
      opsSection(sheet, it.id);

      var foot = el('div', 'dzpd-foot');
      var b = el('button', 'dzpd-btn is-main', 'تمام');
      b.type = 'button';
      b.addEventListener('click', close);
      foot.appendChild(b);
      sheet.appendChild(foot);

      scrim.addEventListener('click', close);
      document.body.appendChild(scrim);
      document.body.appendChild(sheet);
      requestAnimationFrame(function () { scrim.classList.add('is-open'); sheet.classList.add('is-open'); });
      ui = { sheet: sheet, scrim: scrim };
      document.addEventListener('keydown', onKey, true);
    });
  }

  function api2(pth, o) {
    o = o || {};
    return fetch('/api/' + pth, { method: o.method || 'GET', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': (typeof APP !== 'undefined' && APP) || 'staff' }, body: o.body ? JSON.stringify(o.body) : undefined, credentials: 'same-origin' })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(dzErrOf(j) || 'خطأ'); return j; }); });
  }

  // ===== خطوات التنفيذ + المستشار + المراجعات التلاتة (قرارات محمد) =====
  function opsSection(sheet, id) {
    var wrap = el('div', 'dzpd-ops');
    wrap.style.cssText = 'margin:16px 0 8px;display:flex;flex-direction:column;gap:12px';
    var head = el('div', null, 'خطوات التنفيذ والمستشار والمراجعات');
    head.style.cssText = 'font-weight:700;font-size:1.05em;border-top:1px solid var(--dz-line);padding-top:12px';
    wrap.appendChild(head);
    var body = el('div', null, '');
    body.style.cssText = 'display:flex;flex-direction:column;gap:12px';
    wrap.appendChild(body);
    sheet.appendChild(wrap);

    function card(title, tone) {
      var c = el('div', null, '');
      c.style.cssText = 'border:1px solid var(--dz-line);border-radius:var(--dz-r-md);padding:10px;background:var(--dz-raised)';
      var h2 = el('div', null, title);
      h2.style.cssText = 'font-weight:700;margin-bottom:8px;color:' + (tone === 'red' ? 'var(--dz-danger)' : 'var(--dz-text)');
      c.appendChild(h2);
      return c;
    }
    function btn(label, cls) {
      var b = el('button', null, label);
      b.type = 'button';
      b.style.cssText = 'padding:4px 10px;border-radius:8px;border:1px solid var(--dz-line);background:' + (cls === 'main' ? 'var(--dz-accent)' : 'transparent') + ';color:' + (cls === 'main' ? 'var(--dz-on-brand)' : 'var(--dz-text)') + ';cursor:pointer;font-size:.85em';
      return b;
    }
    function inp(ph, val, w) {
      var i = el('input');
      i.type = 'text'; i.placeholder = ph || ''; if (val != null) i.value = val;
      i.style.cssText = 'padding:5px 8px;border-radius:8px;border:1px solid var(--dz-line);background:var(--dz-bg);color:var(--dz-text);font-size:.85em;width:' + (w || '100%');
      return i;
    }
    function row() { var d = el('div', null, ''); d.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px'; return d; }

    function render(d) {
      body.innerHTML = '';
      // ---- الخطوات
      var f = d.flags || {};
      var sc = card('خطوات التنفيذ' + (f.steps ? ' — ' + f.steps.done + '/' + f.steps.n + ' تم (' + f.steps.pct + '%)' : ''), (f.red && f.red.no_steps) ? 'red' : '');
      if (!d.steps.length) { var m = el('div', null, 'لا خطوات مسجّلة — البند بلا خطوات'); m.style.cssText = 'color:var(--dz-danger);font-size:.85em'; sc.appendChild(m); }
      d.steps.forEach(function (s) {
        var r = row();
        var t = el('span', null, s.no + '. ' + s.text); t.style.cssText = 'flex:1;font-size:.9em';
        r.appendChild(t);
        var o = el('span', null, s.owner_code || 'بلا مسؤول'); o.style.cssText = 'font-size:.8em;color:var(--dz-muted)'; r.appendChild(o);
        var sel = el('select');
        sel.style.cssText = 'padding:3px 6px;border-radius:8px;border:1px solid var(--dz-line);background:var(--dz-bg);color:var(--dz-text);font-size:.8em';
        d.step_statuses.forEach(function (st) { var op = el('option', null, st); op.value = st; if (st === s.status) op.selected = true; sel.appendChild(op); });
        sel.addEventListener('change', function () { api2('devplan/ops', { method: 'POST', body: { action: 'step_set', id: s.id, status: sel.value } }).then(reload).catch(function (e) { alert(e.message); }); });
        r.appendChild(sel);
        var del = btn('حذف'); del.addEventListener('click', function () { api2('devplan/ops', { method: 'POST', body: { action: 'step_del', id: s.id } }).then(reload).catch(function (e) { alert(e.message); }); });
        r.appendChild(del);
        sc.appendChild(r);
      });
      var addRow = row();
      var ti = inp('خطوة جديدة…'); var oi = inp('المسؤول', null, '120px');
      addRow.appendChild(ti); addRow.appendChild(oi);
      var addB = btn('أضف خطوة', 'main');
      addB.addEventListener('click', function () {
        if (!ti.value.trim()) return;
        api2('devplan/ops', { method: 'POST', body: { action: 'step_add', item: id, text: ti.value, owner_code: oi.value } }).then(function () { ti.value = ''; oi.value = ''; reload(); }).catch(function (e) { alert(e.message); });
      });
      addRow.appendChild(addB);
      sc.appendChild(addRow);
      body.appendChild(sc);

      // ---- المستشار
      var ac = card('المستشار' + ((f.red && f.red.no_advisor) ? ' — بلا مستشار' : ''), (f.red && f.red.no_advisor) ? 'red' : '');
      (d.item_advisors || []).forEach(function (a) {
        var r = row();
        var n = el('span', null, (a.real_name || a.name || a.advisor_code) + (a.stance ? ' — ' + a.stance : '')); n.style.cssText = 'flex:1;font-size:.9em';
        r.appendChild(n);
        var del = btn('إزالة'); del.addEventListener('click', function () { api2('devplan/ops', { method: 'POST', body: { action: 'adv_del', id: a.id } }).then(reload).catch(function (e) { alert(e.message); }); });
        r.appendChild(del);
        ac.appendChild(r);
        if (a.opinion) { var op = el('div', null, 'رأي: ' + a.opinion); op.style.cssText = 'font-size:.8em;color:var(--dz-muted);margin:2px 0 6px 0'; ac.appendChild(op); }
      });
      var ar = row();
      var asel = el('select');
      asel.style.cssText = 'padding:4px 8px;border-radius:8px;border:1px solid var(--dz-line);background:var(--dz-bg);color:var(--dz-text);font-size:.85em';
      var op0 = el('option', null, '— اختر مستشار —'); op0.value = ''; asel.appendChild(op0);
      (d.advisors || []).forEach(function (a) { var o = el('option', null, (a.real_name || a.name) + ' · ' + (a.specialty || a.kind || '')); o.value = a.code; asel.appendChild(o); });
      var stIn = inp('الموقف (مثال: موافق بشرط)', null, '150px');
      var opIn = inp('رأي المستشار…', null, '100%');
      ar.appendChild(asel); ar.appendChild(stIn); ar.appendChild(opIn);
      var ab = btn('اربط', 'main');
      ab.addEventListener('click', function () {
        if (!asel.value) return;
        api2('devplan/ops', { method: 'POST', body: { action: 'adv_set', item: id, code: asel.value, stance: stIn.value, opinion: opIn.value } }).then(function () { stIn.value = ''; opIn.value = ''; reload(); }).catch(function (e) { alert(e.message); });
      });
      ar.appendChild(ab);
      ac.appendChild(ar);
      body.appendChild(ac);

      // ---- المراجعات
      var stages = d.stages || [];
      var rmap = (f.reviews && f.reviews.map) || {};
      var rc = card('المراجعات التلاتة' + ((f.red && f.red.missing_reviews) ? ' — ناقصة، ممنوع النشر' : ''), (f.red && f.red.missing_reviews) ? 'red' : '');
      stages.forEach(function (s) {
        var r = row();
        var nm = el('span', null, s.label); nm.style.cssText = 'flex:1;font-size:.9em';
        var cur = rmap[s.k] || 'منتظر';
        var chip = el('span', null, cur);
        chip.style.cssText = 'font-size:.8em;padding:2px 8px;border-radius:999px;border:1px solid var(--dz-line);color:' + (cur === 'تم' ? 'var(--dz-success)' : cur === 'مرفوض' ? 'var(--dz-danger)' : 'var(--dz-muted)');
        r.appendChild(nm); r.appendChild(chip);
        ['تم', 'مرفوض', 'منتظر'].forEach(function (v) {
          var b2 = btn(v); b2.addEventListener('click', function () { api2('devplan/ops', { method: 'POST', body: { action: 'rev_set', item: id, stage: s.k, status: v } }).then(reload).catch(function (e) { alert(e.message); }); });
          r.appendChild(b2);
        });
        rc.appendChild(r);
      });
      if (f.reviews && f.reviews.is_post) {
        var note = el('div', null, f.reviews.complete ? 'البوست عدّى التلات مراحل — النشر مسموح' : 'بوست: ممنوع النشر قبل ما التلات مراحل تخلص');
        note.style.cssText = 'font-size:.8em;margin-top:6px;color:' + (f.reviews.complete ? 'var(--dz-success)' : 'var(--dz-danger)');
        rc.appendChild(note);
      }
      body.appendChild(rc);
    }

    function reload() { api2('devplan/ops?item=' + id).then(render).catch(function () { body.innerHTML = ''; var e = el('div', null, 'التفاصيل غير متاحة الآن — حدّث الصفحة وحاول مرة أخرى'); e.style.cssText = 'color:var(--dz-muted);font-size:.85em'; body.appendChild(e); }); }
    reload();
  }

  function onKey(e) {
    if (e.key === 'Escape' && ui) { e.stopPropagation(); close(); }
  }

  function boardTable(node) {
    var t = node.closest ? node.closest('table') : null;
    if (!t) return null;
    var head = t.querySelector('thead');
    if (!head || head.innerText.indexOf('البند') < 0) return null;
    return t;
  }

  document.addEventListener('click', function (e) {
    var tr = e.target.closest ? e.target.closest('tbody tr') : null;
    if (!tr) return;
    if (!boardTable(tr)) return;
    var first = tr.cells && tr.cells[0] ? tr.cells[0].textContent.trim() : '';
    var m = /^PL-0*(\d+)$/.exec(first);
    if (!m) return;
    e.preventDefault();
    open(parseInt(m[1], 10));
  }, false);

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var tr = e.target.closest ? e.target.closest('tbody tr') : null;
    if (!tr || !boardTable(tr)) return;
    var first = tr.cells && tr.cells[0] ? tr.cells[0].textContent.trim() : '';
    var m = /^PL-0*(\d+)$/.exec(first);
    if (!m) return;
    e.preventDefault();
    open(parseInt(m[1], 10));
  }, false);

  function markRows() {
    var t = Array.from(document.querySelectorAll('table')).find(function (x) {
      var h = x.querySelector('thead');
      return h && h.innerText.indexOf('البند') >= 0;
    });
    if (!t) return;
    Array.from(t.querySelectorAll('tbody tr')).forEach(function (tr) {
      var c = tr.cells && tr.cells[0] ? tr.cells[0].textContent.trim() : '';
      if (/^PL-0*\d+$/.test(c)) { tr.classList.add('dzpd-row'); tr.setAttribute('tabindex', '0'); }
    });
  }

  markRows();
  setInterval(markRows, 1200);
  window.DZ_PLAN_DETAIL = { open: open, close: close };
})();
