/* ديزل — شاشة الموظفين · كل الأرقام من /api · الأقسام حسب دور المستخدم */
(function () {
  'use strict';
  var S = { meta: null, ops: null, opsAt: 0, view: 'sections', op: null, filter: 'all', entity: null, ent: null, entQ: '', entN: 60 };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(t, c, h) { var e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; }
  function fmtVal(f, v) {
    if (v == null || v === '') return '';
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) { var d = new Date(v); if (!isNaN(d)) return d.getDate() + ' ' + MON[d.getMonth()] + ' · ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
    if (f && f.t === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return dstr(v);
    if (f && (f.t === 'money' || f.t === 'currency') && !isNaN(+v)) return num(+v) + ' ج.م';
    return String(v);
  }
  function kv(k, v) { var r = el('div', 'row'); r.innerHTML = '<div class="row-k">' + esc(k) + '</div><div class="row-v">' + esc(v) + '</div>'; return r; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return (Math.round((+n || 0) * 100) / 100).toLocaleString('en-US'); }
  var MON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  function dstr(s) { if (!s) return ''; var d = new Date(String(s).length <= 10 ? s + 'T00:00:00' : s); if (isNaN(d)) return String(s); return d.getDate() + ' ' + MON[d.getMonth()]; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  function api(path, opt) {
    opt = opt || {};
    var init = { method: opt.method || 'GET', credentials: 'same-origin', headers: { 'Accept': 'application/json', 'X-Requested-With': 'app' } };
    if (opt.body) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opt.body); }
    return fetch('/api' + path, init).then(function (r) {
      return r.text().then(function (t) {
        var j = null; try { j = JSON.parse(t); } catch (e) { j = { error: t }; }
        if (!r.ok) {
          var m = (j && j.error) || (r.status === 429 ? 'بعّدت طلبات ورا بعض، استنى شوية وجرب تاني' : ('خطأ ' + r.status));
          var er = new Error(m); er.status = r.status; er.server = !!(j && j.error); throw er;
        }
        return j;
      });
    }).catch(function (e) {
      if (e && e.status) throw e;
      var ne = new Error('مفيش اتصال. جرّب تاني لما النت يرجع.'); ne.offline = true; throw ne;
    });
  }
  var tt = null;
  function toast(m, bad) { var t = $('#toast'); t.textContent = m; t.className = 'toast' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(function () { t.className = 'toast hidden'; }, bad ? 5000 : 3000); }
  function sheetOpen(title, build) { $('#sheet-title').textContent = title; var b = $('#sheet-body'); b.innerHTML = ''; build(b); $('#sheet').classList.remove('hidden'); }
  function sheetClose() { $('#sheet').classList.add('hidden'); }

  /* ---------- الأقسام حسب الدور ----------
     المصدر: تعريفات السيرفر نفسها (read per entity) + اللي /api/meta بيرجّعه للمستخدم.
     عشان نضيف دور جديد: سطر واحد في ENT_SECTIONS. */
  var ENT_SECTIONS = {
    operations: { t: 'العمليات المنفذة', g: 'التشغيل', d: 'النقلات وحالة كل واحدة', roles: ['admin', 'executive', 'sales', 'operations', 'accountant'] },
    offers: { t: 'الطلبات والعروض', g: 'التشغيل', d: 'طلبات العملاء وعروض السعر', roles: ['admin', 'executive', 'sales', 'operations'] },
    trailers: { t: 'المقطورات', g: 'التشغيل', d: 'أسطول المقطورات', roles: ['admin', 'executive', 'operations', 'data'] },
    trucks: { t: 'الشاحنات', g: 'التشغيل', d: 'أسطول الشاحنات وتراخيصها', roles: ['admin', 'executive', 'operations', 'data'] },
    drivers: { t: 'السائقين', g: 'التشغيل', d: 'السواقين وبياناتهم', roles: ['admin', 'executive', 'operations', 'data'] },
    custody: { t: 'العهد', g: 'التشغيل', d: 'عهد ومستحقات التشغيل', roles: ['admin', 'executive', 'operations'] },
    rent_bills: { t: 'فواتير الإيجار', g: 'التشغيل', d: 'إيجار المقطورات والشاحنات', roles: ['admin', 'executive', 'operations', 'accountant'] },
    shortages: { t: 'العجز', g: 'التشغيل', d: 'فروق الكميات والعجز', roles: ['admin', 'executive', 'sales', 'operations', 'accountant'] },
    incidents: { t: 'الحوادث', g: 'التشغيل', d: 'الحوادث والأعطال', roles: ['admin', 'executive', 'sales', 'operations', 'accountant'] },
    projects: { t: 'المشاريع', g: 'التشغيل', d: 'مشاريع التشغيل', roles: ['admin', 'executive', 'sales', 'operations', 'accountant', 'fin_mgr'] },
    ledger: { t: 'الحسابات', g: 'المالية', d: 'تحصيل وسداد ومستحقات', roles: ['admin', 'executive', 'accountant', 'fin_mgr'] },
    expenses: { t: 'المصروفات', g: 'المالية', d: 'مصروفات الشركة', roles: ['admin', 'executive', 'sales', 'operations', 'accountant', 'fin_mgr'] },
    parties: { t: 'الأطراف', g: 'البيانات', d: 'عملاء وموردين وبروكر وملاك', roles: ['admin', 'executive', 'sales', 'operations', 'accountant', 'fin_mgr', 'data'] },
    employees: { t: 'الموظفين', g: 'البيانات', d: 'ملفات الموظفين', roles: ['admin', 'executive', 'sales', 'accountant', 'fin_mgr', 'data'] },
    leads: { t: 'العملاء المحتملون', g: 'البيانات', d: 'متابعة العملاء الجدد', roles: ['admin', 'executive', 'sales'] },
    interactions: { t: 'سجل التواصل', g: 'البيانات', d: 'تواصل مع العملاء', roles: ['admin', 'executive', 'sales'] },
    supplier_change_requests: { t: 'طلبات تغيير مورد', g: 'البيانات', d: 'طلبات تغيير مورد الشاحنة', roles: ['admin', 'executive', 'data'] },
    driver_moves: { t: 'نقل السائقين', g: 'البيانات', d: 'سجل نقل السواقين بين الموردين', roles: ['admin', 'executive', 'data'] },
    advisor_deadlines: { t: 'مواعيد المستشار', g: 'البيانات', d: 'مواعيد ومهل', roles: ['admin', 'executive'] },
    tasks: { t: 'المهام', g: 'البيانات', d: 'مهام الفريق', roles: ['admin'] }
  };
  /* الشاشات اللي اتبنت فعلاً — الباقي بيقول «مش مبنية» بدل ما يدّي أزرار فاضية */
  var BUILT = { operations: 'board' };   /* operations لوحة العمليات، وأي قسم تاني = قايمة بيانات حقيقية (قراءة بس) */

  function sectionsFor(role) {
    var out = [];
    Object.keys(ENT_SECTIONS).forEach(function (k) {
      var s = ENT_SECTIONS[k];
      if (s.roles.indexOf(role) < 0) return;
      if (S.meta && S.meta.entities && !S.meta.entities[k]) return; /* السيرفر مش باعتّه = ممنوع */
      out.push({ key: k, title: s.t, group: s.g, desc: s.d, built: true });
    });
    return out;
  }

  /* ---------- الهيدر ---------- */
  function paintHeader() {
    var u = (S.meta && S.meta.user) || {};
    $('#u-name').textContent = u.name || u.username || '—';
    $('#u-role').textContent = (u.role_name || u.role || '—') + (u.approves && u.approves.all ? ' · بيعتمد' : '');
  }

  /* ---------- view: الأقسام ---------- */
  function renderSections() {
    var m = $('#main'); m.innerHTML = '';
    var u = (S.meta && S.meta.user) || {};
    var secs = sectionsFor(u.role);
    var head = el('div', 'note', 'الأقسام اللي دورك مسؤول عنها: <b>' + esc(u.role_name || u.role || '') + '</b> · ' + num(secs.length) + ' قسم');
    m.appendChild(head);
    if (!secs.length) { m.appendChild(el('div', 'empty', 'دورك مش مربوط بأقسام في الشاشة دي لسه.')); return; }
    var groups = {};
    secs.forEach(function (s) { (groups[s.group] = groups[s.group] || []).push(s); });
    Object.keys(groups).forEach(function (g) {
      m.appendChild(el('div', 'grp-t', esc(g)));
      groups[g].forEach(function (s) {
        var row = el('div', 'sect');
        row.innerHTML = '<div><div class="sect-t">' + esc(s.title) + '</div><div class="sect-s">' + esc(s.desc) + '</div></div><div class="sect-go">‹</div>';
        row.onclick = function () {
          if (s.key === 'operations') { S.view = 'board'; syncTabs(); renderBoard(); }
          else { S.entity = s.key; S.ent = null; S.entQ = ''; S.entN = ENT_SHOW; S.view = 'entity'; syncTabs(); renderEntity(); }
        };
        m.appendChild(row);
      });
    });
  }

  /* ---------- data: النقلات ---------- */
  function loadOps(force) {
    var fresh = S.ops && (Date.now() - S.opsAt < 120000);
    if (fresh && !force) return Promise.resolve(S.ops);
    return api('/operations').then(function (rows) {
      S.ops = Array.isArray(rows) ? rows : (rows && Array.isArray(rows.rows) ? rows.rows : []);
      S.opsAt = Date.now(); return S.ops;
    });
  }
  function opsToday() {
    var t = today();
    var arr = Array.isArray(S.ops) ? S.ops : [];
    return arr.filter(function (o) { return String(o.start_date || '').slice(0, 10) === t; });
  }
  var ST_CLASS = { 'جاري التنفيذ': 'run', 'في الطريق': 'road', 'تم التحميل': 'load', 'تم التسليم': 'done', 'مقفلة مالياً': 'done', 'ملغاة': 'cancel' };
  function stPill(s) { var c = ST_CLASS[s] || ''; return '<span class="pill ' + c + '"><span class="dotk"></span>' + esc(s || '—') + '</span>'; }

  /* ---------- view: قايمة قسم (بيانات حقيقية من /api/<entity> + الحقول من /api/meta) ---------- */
  var ENT_SHOW = 60;
  function entCard(key, o) {
    if (key === 'offers') return {
      t: esc(o.code) + ' · ' + esc(o.client_name || 'عميل محتمل'),
      pill: o.client_appr || o.status || '',
      l1: esc(o.from_place || '—') + ' ← ' + esc(o.to_place || '—'),
      l2: (o.date ? dstr(o.date) : '—') + (o.max_load ? ' · ' + num(o.max_load) + ' طن' : '') + (o.sales_name ? ' · ' + esc(o.sales_name) : '')
    };
    if (key === 'trucks') return {
      t: esc(o.code) + ' · ' + esc(o.head_plate || '—'),
      pill: o.status || '',
      l1: esc(o.type || '—') + (o.tons ? ' · ' + num(o.tons) + ' طن' : '') + (o.supplier_name ? ' · ' + esc(o.supplier_name) : ''),
      l2: 'التراخيص: ' + esc(o.license_status || '—') + (o.completeness ? ' · ' + esc(o.completeness) : '')
    };
    if (key === 'shortages') return {   // مبالغ قرار العجز تظهر على الكارت نفسه، مش بس جوه التفاصيل
      t: esc(o.code) + (o.operation ? ' · ' + esc(o.operation) : ''),
      pill: o.status || '',
      l1: (o.details ? esc(o.details) + ' · ' : '') + (o.date ? dstr(o.date) : '—') + (o.qty ? ' · ناقص ' + num(o.qty) : ''),
      l2: (o.c_amount > 0 || o.s_amount > 0)
        ? 'خصم العميل ' + num(o.c_amount || 0) + ' ج' + (o.s_amount > 0 ? ' · على المورد ' + num(o.s_amount || 0) + ' ج' : '')
        : (o.status === 'معتمد' ? 'معتمد بدون مبالغ مسجلة' : 'لسه مفيش مبالغ — القرار عند الحسابات'),
      l3: o.decided_by ? 'قرر: ' + esc(o.decided_by) + (o.decided_at ? ' — ' + dstr(o.decided_at) : '') + (o.decision_note ? ' · ' + esc(o.decision_note) : '') : ''
    };
    var f = (S.meta && S.meta.entities && S.meta.entities[key] && S.meta.entities[key].fields) || [];
    var parts = [];
    f.forEach(function (x) { if (parts.length < 3 && o[x.k] != null && o[x.k] !== '') parts.push(esc(o[x.k])); });
    return { t: esc(o.code || '—'), pill: o.status || '', l1: parts.join(' · '), l2: '' };
  }

  function sheetEntity(key, o) {
    var e = (S.meta && S.meta.entities && S.meta.entities[key]) || {};
    sheetOpen((e.title || 'تفاصيل') + ' · ' + (o.code || ''), function (b) {
      var rows = el('div', 'list');
      var shown = 0;
      (e.fields || []).forEach(function (f) {
        var v = o[f.k];
        if (v == null || v === '') return;
        if (typeof v === 'object') v = JSON.stringify(v);
        if (f.t === 'ref') {
          var rr = el('div', 'row');
          rr.innerHTML = '<div class="row-k">' + esc(f.l || f.k) + '</div><div class="row-v">' + esc(String(v)) + ' <span class="refmark">الاسم مش مربوط</span></div>';
          rows.appendChild(rr);
        } else {
          rows.appendChild(kv(f.l || f.k, fmtVal(f, v)));
        }
        shown++;
      });
      if (!shown) rows.appendChild(el('div', 'empty', 'مفيش حقول معروضة للسجل ده.'));
      b.appendChild(rows);
      b.appendChild(el('div', 'note', 'الشاشة دي قراءة بس — التعديل من شاشة الإدارة لحد ما نبني إجراءات القسم.'));
    });
  }

  /* ---------- فلتر القسم: على السيرفر مش في المتصفح (2026-12-10) ---------- */
  function fltKey(k) { return 'dz_staff_flt:' + ((S.meta && S.meta.user && S.meta.user.username) || 'u') + ':' + k; }
  function fltGet(k) { try { var f = JSON.parse(localStorage.getItem(fltKey(k)) || 'null'); if (!f || typeof f !== 'object') return { q: '', conds: [], op: 'and' }; f.conds = Array.isArray(f.conds) ? f.conds : []; f.op = f.op === 'or' ? 'or' : 'and'; f.q = f.q || ''; return f; } catch (e) { return { q: '', conds: [], op: 'and' }; } }
  function fltSet(k, f) { try { localStorage.setItem(fltKey(k), JSON.stringify(f)); } catch (e) { } }
  function fltLive(f) { return (f.conds || []).filter(function (c) { return c && c.k && (c.op === 'empty' || c.op === 'notempty' || String(c.v == null ? '' : c.v).trim() !== '' || String(c.v2 == null ? '' : c.v2).trim() !== ''); }); }
  function fltQS(f) { var sp = new URLSearchParams(); if (f.q) sp.set('q', f.q); var c = fltLive(f); if (c.length) sp.set('flt', JSON.stringify({ op: f.op === 'or' ? 'or' : 'and', c: c })); sp.set('per', '60'); sp.set('page', '0'); return sp.toString(); }
  function advOpsFor(f) {
    if (f && f.t === 'date') return [['eq', 'في يوم'], ['gte', 'من تاريخ'], ['lte', 'لحد تاريخ'], ['between', 'بين تاريخين'], ['empty', 'فاضي'], ['notempty', 'مش فاضي']];
    if (f && f.opts) return [['eq', 'يساوي'], ['ne', 'لا يساوي'], ['empty', 'فاضي'], ['notempty', 'مش فاضي']];
    if (f && ['number', 'money', 'pct', 'int', 'rating'].indexOf(f.t) >= 0) return [['eq', '='], ['gt', '>'], ['gte', '≥'], ['lt', '<'], ['lte', '≤'], ['between', 'بين'], ['empty', 'فاضي'], ['notempty', 'مش فاضي']];
    return [['contains', 'يحتوي'], ['eq', 'يساوي'], ['ne', 'لا يساوي'], ['empty', 'فاضي'], ['notempty', 'مش فاضي']];
  }
  function isoD(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function noEmpNote() {
    var u = (S.meta && S.meta.user) || {};
    if (u.employee || u.lead || ['sales', 'operations'].indexOf(u.role) < 0) return null;
    return el('div', 'note bad', '<b>حسابك مش مربوط بكود موظف.</b> الشاشات بتوريك اللي مسجّل باسمك بس — لو الشاشة فاضية، ده السبب. كلّم الإدارة تربط الحساب بموظف.');
  }

  function renderEntity() {
    var key = S.entity;
    var e = (S.meta && S.meta.entities && S.meta.entities[key]) || {};
    var fields = (e.fields || []).filter(function (f) { return !f.hidden; });
    var known = {}; fields.forEach(function (f) { known[f.k] = 1; });
    var F = fltGet(key);
    var dropped = [];
    F.conds = (F.conds || []).filter(function (c) { if (c && c.k && !known[c.k]) { dropped.push(c.k); return false; } return true; });
    var m = $('#main');
    var total = 0;
    function load() {
      m.innerHTML = '';
      m.appendChild(el('div', 'spin'));
      api('/' + key + '?' + fltQS(F)).then(function (d) {
        S.ent = Array.isArray(d) ? d : (d && Array.isArray(d.rows) ? d.rows : []);
        total = Array.isArray(d) ? S.ent.length : (d && d.total != null ? +d.total : S.ent.length);
        paint();
      }).catch(function (err) {
        m.innerHTML = '';
        m.appendChild(el('div', 'note bad', esc(err.server ? err.message : 'مش قادر أحمّل بيانات القسم — جرّب تحديث')));
      });
    }
    function paint() {
      m.innerHTML = '';
      var live = fltLive(F);
      m.appendChild(el('div', 'note', 'القسم: <b>' + esc(e.title || key) + '</b> · ' + num(total) + ' سجل' + (live.length || F.q ? ' (بفلتر)' : '')));
      var ne = noEmpNote(); if (ne) m.appendChild(ne);
      if (dropped.length) m.appendChild(el('div', 'note bad', '<b>الفلتر فيه شرط على حقل مش متاح لدورك — شيله أو كلّم اللي عمله.</b> (اتجاهل: ' + esc(dropped.join('، ')) + ')'));
      var box = el('div', 'srch');
      var inp = el('input'); inp.type = 'search'; inp.placeholder = 'دوّر بكود أو اسم…'; inp.value = F.q || '';
      inp.addEventListener('input', function () { F.q = inp.value; clearTimeout(S.entT); S.entT = setTimeout(function () { fltSet(key, F); load(); }, 300); });
      var fb = el('button', 'btn btn-ghost', 'فلتر' + (live.length ? ' (' + live.length + ')' : '')); fb.type = 'button';
      fb.onclick = function () { filterSheet(); };
      box.appendChild(inp); box.appendChild(fb); m.appendChild(box);
      if (!S.ent.length) {
        m.appendChild(el('div', 'empty', (live.length || F.q) ? 'مفيش سجلات مطابقة للفلتر.' : 'مفيش سجلات في القسم ده لحد الآن.'));
        return;
      }
      var rows = el('div', 'rows');
      S.ent.forEach(function (o) {
        var c = entCard(key, o);
        var r = el('div', 'op');
        r.innerHTML = '<div class="op-h"><div class="op-c">' + c.t + '</div>' + (c.pill ? '<span class="pill acc"><span class="dotk"></span>' + esc(c.pill) + '</span>' : '') + '</div>' +
          (c.l1 ? '<div class="op-m"><span>' + c.l1 + '</span></div>' : '') +
          (c.l2 ? '<div class="op-m"><span>' + c.l2 + '</span></div>' : '') +
          (c.l3 ? '<div class="op-m"><span>' + c.l3 + '</span></div>' : '');
        r.onclick = function () { sheetEntity(key, o); };
        rows.appendChild(r);
      });
      m.appendChild(rows);
      if (total > S.ent.length) m.appendChild(el('div', 'note', 'بيظهر ' + num(S.ent.length) + ' من ' + num(total) + ' — ضيّق الفلتر عشان تشوف الباقي.'));
    }
    function filterSheet() {
      var draft = { op: F.op, conds: JSON.parse(JSON.stringify(live.length || !F.conds.length ? (live.length ? live : [{ k: '', op: 'eq', v: '' }]) : F.conds)) };
      sheetOpen('فلتر — ' + (e.title || key), function (b) {
        var df = fields.filter(function (f) { return f.t === 'date'; })[0];
        var t0 = new Date(); var segs = [['النهاردة', isoD(t0), isoD(t0)], ['آخر ٧ أيام', isoD(new Date(t0.getTime() - 6 * 86400000)), isoD(t0)], ['الشهر ده', isoD(new Date(t0.getFullYear(), t0.getMonth(), 1)), isoD(t0)]];
        function render() {
          b.innerHTML = '';
          if (df) {
            var pr = el('div', 'row'); pr.innerHTML = '<div class="row-k">فترة سريعة</div><div class="row-v" id="presets"></div>';
            b.appendChild(pr);
            var pv = pr.querySelector('#presets');
            segs.forEach(function (sg) {
              var btn = el('button', 'pill acc', esc(sg[0])); btn.type = 'button'; btn.style.margin = '2px 4px 2px 0';
              btn.onclick = function () {
                draft.conds = draft.conds.filter(function (c) { return !(c.k === df.k && c.op === 'between' && c.seg); });
                draft.conds.push({ k: df.k, op: 'between', v: sg[1], v2: sg[2], seg: 1 });
                render();
              };
              pv.appendChild(btn);
            });
          }
          var opRow = el('div', 'row'); opRow.innerHTML = '<div class="row-k">النتيجة</div><div class="row-v" id="opch"></div>';
          b.appendChild(opRow);
          var oc = opRow.querySelector('#opch');
          [['and', 'كل الشروط (و)'], ['or', 'أي شرط (أو)']].forEach(function (o) {
            var btn = el('button', 'pill' + (draft.op === o[0] ? ' acc' : ''), esc(o[1])); btn.type = 'button'; btn.style.margin = '2px 4px 2px 0';
            btn.onclick = function () { draft.op = o[0]; render(); };
            oc.appendChild(btn);
          });
          draft.conds.forEach(function (c, i) {
            var f = fields.filter(function (x) { return x.k === c.k; })[0] || null;
            var wrap = el('div', 'row');
            var sel = document.createElement('select');
            sel.innerHTML = '<option value="">اختار حقل…</option>' + fields.map(function (x) { return '<option value="' + esc(x.k) + '"' + (c.k === x.k ? ' selected' : '') + '>' + esc(x.l || x.k) + '</option>'; }).join('');
            sel.onchange = function () { c.k = sel.value; c.v = ''; c.v2 = ''; c.op = advOpsFor(fields.filter(function (x) { return x.k === c.k; })[0])[0][0]; render(); };
            var cell = el('div', 'row-v'); cell.appendChild(sel);
            if (!f) { cell.appendChild(el('span', 'note', ' مسودة — مش هيفلتر')); }
            else {
              var ops = advOpsFor(f);
              if (!ops.some(function (o) { return o[0] === c.op; })) c.op = ops[0][0];
              var os = document.createElement('select');
              os.innerHTML = ops.map(function (o) { return '<option value="' + o[0] + '"' + (c.op === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('');
              os.onchange = function () { c.op = os.value; render(); };
              cell.appendChild(os);
              if (c.op !== 'empty' && c.op !== 'notempty') {
                var v = document.createElement('input'); v.type = f.t === 'date' ? 'date' : 'text'; v.value = c.v == null ? '' : c.v; v.placeholder = 'القيمة';
                v.oninput = function () { c.v = v.value; };
                cell.appendChild(v);
                if (c.op === 'between') { var v2 = document.createElement('input'); v2.type = f.t === 'date' ? 'date' : 'text'; v2.value = c.v2 == null ? '' : c.v2; v2.placeholder = 'لحد'; v2.oninput = function () { c.v2 = v2.value; }; cell.appendChild(v2); }
              }
            }
            var x = el('button', 'btn btn-ghost', '✕'); x.type = 'button';
            x.onclick = function () { draft.conds.splice(i, 1); if (!draft.conds.length) draft.conds.push({ k: '', op: 'eq', v: '' }); render(); };
            wrap.appendChild(cell); wrap.appendChild(x);
            b.appendChild(wrap);
          });
          var add = el('button', 'btn btn-ghost btn-block', '+ شرط'); add.type = 'button';
          add.onclick = function () { draft.conds.push({ k: '', op: 'eq', v: '' }); render(); };
          b.appendChild(add);
          var go = el('button', 'btn btn-block', 'تطبيق'); go.type = 'button';
          go.onclick = function () { F.op = draft.op; F.conds = draft.conds; dropped = []; fltSet(key, F); sheetClose(); load(); };
          b.appendChild(go);
          var clr = el('button', 'btn btn-ghost btn-block', 'مسح الفلتر'); clr.type = 'button';
          clr.onclick = function () { F.op = 'and'; F.conds = []; F.q = ''; dropped = []; fltSet(key, F); sheetClose(); load(); };
          b.appendChild(clr);
        }
        render();
      });
    }
    load();
  }

  /* ---------- view: لوحة العمليات ---------- */
  function renderBoard() {
    var m = $('#main'); m.innerHTML = '';
    m.appendChild(el('div', 'spin'));
    loadOps().then(function () {
      m.innerHTML = '';
      var all = opsToday();
      var counts = {};
      all.forEach(function (o) { counts[o.status] = (counts[o.status] || 0) + 1; });
      var stats = el('div', 'stats');
      stats.innerHTML =
        '<div class="stat acc"><div class="n">' + num(all.length) + '</div><div class="k">نقلات النهاردة</div></div>' +
        '<div class="stat"><div class="n">' + num(counts['في الطريق'] || 0) + '</div><div class="k">في الطريق</div></div>' +
        '<div class="stat"><div class="n">' + num(counts['جاري التنفيذ'] || 0) + '</div><div class="k">جاري التنفيذ</div></div>' +
        '<div class="stat"><div class="n">' + num((counts['تم التسليم'] || 0) + (counts['مقفلة مالياً'] || 0)) + '</div><div class="k">خلصت</div></div>';
      m.appendChild(stats);

      var chips = el('div', 'chips');
      var list = el('div', 'rows');
      var order = ['all', 'في الطريق', 'جاري التنفيذ', 'تم التحميل', 'تم التسليم', 'مقفلة مالياً', 'ملغاة'];
      order.forEach(function (k) {
        if (k !== 'all' && !counts[k]) return;
        var c = el('button', 'chip' + (S.filter === k ? ' on' : ''), k === 'all' ? 'الكل (' + num(all.length) + ')' : esc(k) + ' (' + num(counts[k]) + ')');
        c.type = 'button';
        c.onclick = function () { S.filter = k; renderBoard(); };
        chips.appendChild(c);
      });
      m.appendChild(chips);
      m.appendChild(list);

      var rows = all.filter(function (o) { return S.filter === 'all' || o.status === S.filter; })
        .sort(function (a, b) { return String(b.code).localeCompare(String(a.code)); });
      if (!rows.length) { list.appendChild(el('div', 'empty', 'مفيش نقلات بالحالة دي النهاردة.')); return; }
      rows.forEach(function (o) {
        var c = el('div', 'op');
        c.innerHTML =
          '<div class="op-h"><div class="op-c">' + esc(o.code) + '</div>' + stPill(o.status) + '</div>' +
          '<div class="op-road"><span>' + esc(o.from_place || '—') + '</span><span class="ar">←</span><span>' + esc(o.to_place || '—') + '</span></div>' +
          '<div class="op-m">' +
          '<span>الحمولة: ' + esc(o.cargo || '—') + (o.tons != null ? ' · ' + num(o.tons) + ' طن' : '') + '</span>' +
          '<span>السواق: ' + esc(o.driver_name || 'غير مسند') + '</span>' +
          (o.plate ? '<span>العربية: ' + esc(o.plate) + '</span>' : '') +
          '</div>';
        c.onclick = function () { S.op = o; S.view = 'trip'; syncTabs(); renderTrip(); };
        list.appendChild(c);
      });
    }).catch(function (e) {
      m.innerHTML = ''; m.appendChild(el('div', 'note bad', esc(e.server ? e.message : 'مش قادر أحمّل النقلات — جرّب تحديث')));
    });
  }

  /* ---------- view: الرحلة ---------- */
  var STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
  function stageIdx(s) { var i = STAGES.indexOf(s); if (i >= 0) return i; if (s === 'مقفلة مالياً') return 3; if (s === 'ملغاة') return -1; return 0; }

  function renderTrip() {
    var m = $('#main'); m.innerHTML = '';
    if (!S.op) {
      m.appendChild(el('div', 'empty', 'اختار نقلة من لوحة العمليات الأول.'));
      return;
    }
    var o = S.op;
    var head = el('div', 'trip-h');
    var idx = stageIdx(o.status);
    head.innerHTML =
      '<div class="op-h"><div class="trip-code">' + esc(o.code) + '</div>' + stPill(o.status) + '</div>' +
      '<div class="road"><div class="side">' + esc(o.from_place || '—') + '</div><div class="ar">←</div><div class="side">' + esc(o.to_place || '—') + '</div></div>' +
      '<div class="rail">' + STAGES.map(function (s, i) {
        var cls = idx < 0 ? '' : (i < idx ? 'done' : (i === idx ? 'cur' : ''));
        return '<div class="step ' + cls + '"><div class="node">' + (i < idx ? '\u2713' : (i + 1)) + '</div><div class="lbl">' + esc(s) + '</div></div>';
      }).join('') + '</div>';
    m.appendChild(head);

    var det = el('div', 'card');
    det.appendChild(el('div', 'card-h', '<div class="card-t">تفاصيل النقلة</div>'));
    var rows = el('div', 'rows');
    var pairs = [
      ['التاريخ', dstr(o.start_date)],
      ['الحمولة', (o.cargo || '—') + (o.tons != null ? ' · ' + num(o.tons) + ' طن' : '')],
      ['السواق', o.driver_name || 'غير مسند'],
      ['الشاحنة', (o.plate || '—') + (o.truck ? ' · ' + o.truck : '')],
      ['المورد', o.supplier_name || '—'],
      ['موظف الأوبريشن', o.ops_emp_name || 'غير مسندة'],
      ['البوليصة', o.waybill_status || '—'],
      ['إثبات التسليم', o.pod ? o.pod : 'مفيش إثبات'],
      ['الاعتماد', o.approval || '—']
    ];
    pairs.forEach(function (p) {
      var r = el('div', 'row');
      r.innerHTML = '<div class="row-k">' + esc(p[0]) + '</div><div class="row-v">' + esc(p[1]) + '</div>';
      rows.appendChild(r);
    });
    det.appendChild(rows);
    m.appendChild(det);

    var logCard = el('div', 'card');
    logCard.appendChild(el('div', 'card-h', '<div class="card-t">سجل المراحل</div>'));
    logCard.appendChild(el('div', 'spin'));
    m.appendChild(logCard);
    api('/operations/' + encodeURIComponent(o.code) + '/events').then(function (j) {
      var ev = (j && (j.events || j.items)) || (Array.isArray(j) ? j : []);
      logCard.innerHTML = '';
      logCard.appendChild(el('div', 'card-h', '<div class="card-t">سجل المراحل</div><div class="xs muted">' + num(ev.length) + '</div>'));
      if (!ev.length) { logCard.appendChild(el('div', 'empty', 'مفيش أحداث مسجّلة على النقلة دي.')); return; }
      var lg = el('div', 'log');
      ev.forEach(function (e) {
        var i = el('div', 'log-i');
        i.innerHTML = '<div class="log-d"></div><div><div class="log-t">' + esc(e.text || e.kind || '') + '</div><div class="log-s">' + esc(dstr(e.at)) + (e.by ? ' · ' + esc(e.by) : '') + '</div></div>';
        lg.appendChild(i);
      });
      logCard.appendChild(lg);
    }).catch(function (e) {
      logCard.innerHTML = '';
      logCard.appendChild(el('div', 'note bad', esc(e.server ? e.message : 'مش قادر أجيب السجل — جرّب تحديث')));
    });
  }

  /* ---------- التنقل ---------- */
  function syncTabs() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
      b.classList.toggle('on', b.dataset.view === (S.view === 'entity' ? 'sections' : S.view));
    });
  }
  function render() {
    if (S.view === 'sections') renderSections();
    else if (S.view === 'board') renderBoard();
    else if (S.view === 'entity') renderEntity();
    else renderTrip();
  }
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (b) {
    b.addEventListener('click', function () { S.view = b.dataset.view; syncTabs(); render(); });
  });
  $('#btn-refresh').addEventListener('click', function () {
    S.ops = null; S.opsAt = 0;
    if (S.view === 'sections') return boot();
    render(); toast('بيحدّث…');
  });
  $('#sheet-x').addEventListener('click', sheetClose);
  $('#sheet').addEventListener('click', function (e) { if (e.target.id === 'sheet') sheetClose(); });

  function boot() {
    return api('/meta').then(function (j) {
      S.meta = j; paintHeader(); syncTabs(); render();
    }).catch(function (e) {
      var m = $('#main'); m.innerHTML = '';
      if (e.status === 401 || e.status === 403) {
        m.appendChild(el('div', 'note bad', esc(e.message || 'محتاج تسجيل دخول من شاشة الإدارة.')));
        /* EX-101: من غير جلسة كانت الكلمة ميتة ومفيش طريق للدخول — لينك لشاشة الدخول */
        var _a = el('a', '', 'افتح شاشة الدخول');
        _a.href = '/staff/';
        _a.setAttribute('style', 'display:block;margin-top:10px;text-align:center;padding:12px;border-radius:12px;background:#0F766E;color:#fff;text-decoration:none;font-size:14px;font-weight:700');
        m.appendChild(_a);
        return;
      }
      m.appendChild(el('div', 'note bad', esc(e.server ? e.message : 'مش قادر أحمّل بيانات المستخدم — جرّب تحديث')));
    });
  }
  boot();
})();
