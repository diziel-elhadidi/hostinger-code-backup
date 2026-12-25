/* ديزل — غرفة تحكم المالك: نظرة عامة · إدارة · تخزين · سجل · مراقبة · فتح شاشة
   كل القراءة من APIs موجودة. الإجراءات الحساسة (نسخة احتياطية، صلاحيات، حذف) للمالك بس وبتسجّل في التدقيق. */
(function () {
  'use strict';
/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

  var S = { me: null, meta: null, health: null, hq: null, audit: [], depts: null, devices: null, docs: null, sessions: null, tab: 'overview', err: {} };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  function el(t, cls, txt) { var e = document.createElement(t); if (cls) { if (cls.indexOf(':') >= 0) e.style.cssText = cls; else e.className = cls; } if (txt != null) e.textContent = String(txt); return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function api(path, opts) {
    return fetch(path, Object.assign({ credentials: 'same-origin', headers: { 'X-Requested-With': 'app', 'X-App-Area': 'staff', accept: 'application/json' } }, opts || {}))
      .then(function (r) { return r.text().then(function (t) { var j = null; try { j = JSON.parse(t); } catch (e) {} if (!r.ok) throw new Error(dzErrOf(j) || ('HTTP ' + r.status)); return j; }); });
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  /* التاريخ بصيغة ثابتة من الشمال إلى اليمين حتى لا يختلط في النص العربي */
  function when(s) {
    if (!s) return '—';
    var d = s instanceof Date ? s : new Date(String(s).replace(' ', 'T'));
    if (isNaN(d.getTime())) return String(s);
    return '\u200e' + p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear() + ' · ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + '\u200e';   // UI-278: dd/mm/yyyy باصفار زي باقي الشاشات
  }
  function ago(s) {
    if (!s) return '—'; var d = new Date(String(s).replace(' ', 'T')); if (isNaN(d.getTime())) return '—';
    var m = Math.round((Date.now() - d.getTime()) / 60000);
    if (m < 1) return 'الآن'; if (m < 60) return 'من ' + m + ' دقيقة'; var h = Math.round(m / 60); if (h < 24) return 'من ' + h + ' ساعة'; return 'من ' + Math.round(h / 24) + ' يوم';
  }
  function card(title, sub) { var c = el('div', 'card'); if (title) c.appendChild(el('h3', '', title)); if (sub) c.appendChild(el('div', 'muted', sub)); return c; }
  function kpi(n, l, x, cls) { var b = el('div', 'kpi'); b.appendChild(el('div', 'n ' + (cls || ''), n)); b.appendChild(el('div', 'l', l)); if (x) b.appendChild(el('div', 'x', x)); return b; }
  function table(cols, rows, empty) {
    var t = el('table'); var head = el('thead'); var tr = el('tr');
    cols.forEach(function (c) { tr.appendChild(el('th', '', c)); });
    head.appendChild(tr); t.appendChild(head);
    var body = el('tbody');
    if (!rows.length) { var e = el('tr'); var td = el('td', 'muted', empty || 'لا بيانات'); td.colSpan = cols.length; e.appendChild(td); body.appendChild(e); }
    rows.forEach(function (r) { var tr2 = el('tr'); r.forEach(function (c) { var td = el('td'); if (c && c.nodeType) td.appendChild(c); else td.innerHTML = String(c == null ? '' : c); tr2.appendChild(td); }); body.appendChild(tr2); });
    t.appendChild(body);
    return t;
  }
  function notice(msg, href, label) {
    var n = el('div', 'notice'); n.appendChild(el('span', '', msg));
    if (href) { var a = el('a', 'btn', label || 'افتح'); a.href = href; n.appendChild(a); }
    return n;
  }

  var TABS = [['overview', 'نظرة عامة'], ['manage', 'إدارة'], ['storage', 'تخزين'], ['log', 'سجل'], ['monitor', 'مراقبة'], ['open', 'فتح شاشة']];
  var ROUTES = [
    ['لوحة التحكم', '#/dashboard'], ['المقر', '#/hq'], ['الأقسام', '/staff/#/depts'], ['الموافقات', '#/approvals'], ['المهام', '#/tasks'],
    ['تقييم الأطراف', '#/reviews'], ['الطلبات', '#/requests'], ['غرفة المحرك', '#/aihq'], ['المستندات', '#/documents'],
    ['التشغيل', '#/operations'], ['المبيعات والعملاء', '#/parties'], ['العروض والتسعير', '#/quotes'], ['الملاك والأسطول', '#/trucks'],
    ['الحسابات', '#/ledger'], ['التقارير والضرائب', '#/reports'], ['بوابات التحقق', '/gates.html'], ['مستلم بدون فاتورة', '/invoice-queue.html'], ['الموظفين', '#/employees'], ['الإدارة', '#/users'],
    ['الإعدادات', '#/settings'], ['سجل التدقيق', '#/audit'], ['سجل النشاط', '#/actlog'], ['صلاحيات التقنية', '#/itperms'],
    ['خطة التطوير', '#/devplan'], ['القرارات', '#/decisions'], ['الأماكن', '#/places'], ['خريطة الأجهزة', '#/devicesmap'],
    ['سجل العمليات', '#/opslog'], ['أنواع البضائع', '#/cargotypes'], ['فواتير الإيجار', '#/rent_bills'], ['المشاريع', '#/projects'],
    ['المصروفات', '#/expenses'], ['العهد', '#/custody'], ['بلاغات العجز', '#/shortages'], ['النزاعات والحوادث', '#/incidents'],
    ['السائقين', '#/drivers'], ['المقطورات', '#/trailers'], ['الموردين', '#/suppliers'], ['غرفة التحكم', '/room.html']
  ];

  function tabs() {
    var box = $('#tabs'); box.innerHTML = '';
    TABS.forEach(function (t) {
      var b = el('button', 'btn' + (S.tab === t[0] ? ' on' : ''), t[1]);
      b.onclick = function () { S.tab = t[0]; tabs(); render(); };
      box.appendChild(b);
    });
  }

  /* ---------- نظرة عامة ---------- */
  function vOverview() {
    var f = el('div');
    var g = el('div', 'grid');
    var h = S.health && S.health.ok;
    g.appendChild(kpi(h ? 'شغال' : 'غير متاح', 'حالة النظام', h ? 'الخدمة بترد على /api/health' : (S.err.health || 'لا رد'), h ? 'ok' : 'bad'));
    var hq = S.hq || {}; var c = hq.counts || {};
    g.appendChild(kpi((hq.live_agents != null ? hq.live_agents : '—'), 'وكلاء بنبض حالي', 'شغال ' + (c.working || 0) + ' · مستني ' + (c.waiting || 0) + ' · بدون نبض ' + (c.no_pulse || 0)));
    g.appendChild(kpi((c.tasks || 0), 'مهام مفتوحة عند الوكلاء', 'من ' + ((hq.agents || []).length) + ' وكيل'));
    var proj = hq.project;
    g.appendChild(kpi(proj ? (proj.pct + '%') : '—', 'نسبة إنجاز المشروع', proj ? ('خلص ' + proj.done + ' من ' + proj.total) : 'غير متاح', ''));
    var users = {}; var logins = 0;
    S.audit.forEach(function (r) { if (String(r.action || '') === 'login') { logins++; users[String(r.user || '')] = 1; } });
    g.appendChild(kpi(Object.keys(users).length, 'حسابات دخلت (آخر ٣٠٠ حدث)', logins + ' تسجيل دخول'));
    g.appendChild(kpi(S.audit.length ? ago(S.audit[0].at) : '—', 'آخر حدث مسجّل', S.audit[0] ? (String(S.audit[0].user || '') + ' · ' + String(S.audit[0].action || '')) : ''));
    f.appendChild(g);

    var errs = S.audit.filter(function (r) { return /error|fail|reject|blocked|denied|forbid/i.test(String(r.action || '') + ' ' + String(r.note || '')); }).slice(0, 8);
    var ce = card('آخر الأخطاء والرفض', errs.length ? 'أحدث ٨ من آخر ٣٠٠ حدث' : 'لا أخطاء مسجلة في آخر ٣٠٠ حدث');
    if (errs.length) ce.appendChild(table(['الوقت', 'المستخدم', 'الحدث', 'التفاصيل'], errs.map(function (r) { return [ago(r.at), esc(r.user), esc(r.action), esc(r.note || r.code || '')]; })));
    f.appendChild(ce);

    var cp = card('آخر النشر', '');
    var ver = (S.meta && (S.meta.version || S.meta.build)) || (hq.version ? ('v' + hq.version) : '—');
    cp.appendChild(el('div', 'muted', 'نسخة الشاشة: ' + esc(ver) + ' · آخر تحديث للبيانات: ' + when(hq.served_at || hq.updated_at)));
    var b = el('a', 'btn', 'صفحة الإصدارات'); b.href = '/staff/#/actlog'; b.style.marginTop = '8px'; cp.appendChild(b);
    f.appendChild(cp);
    return f;
  }

  /* ---------- إدارة ---------- */
  function vManage() {
    var f = el('div');
    var links = el('div', 'links');
    [['المستخدمين والأدوار', '/staff/#/users'], ['صلاحيات التقنية', '/staff/#/itperms'], ['الموظفين', '/staff/#/employees'], ['الإعدادات', '/staff/#/settings'], ['الموافقات', '/staff/#/approvals'], ['الأقسام', '/staff/#/depts']].forEach(function (x) {
      var a = el('a', '', x[0]); a.href = x[1]; links.appendChild(a);
    });
    var c1 = card('إدارة النظام', 'الشاشات التي تدير المستخدمين والأدوار والصلاحيات'); c1.appendChild(links); f.appendChild(c1);

    var d = S.depts; var rows = [];
    if (d) {
      var arr = Array.isArray(d) ? d : (d.rows || d.depts || []);
      rows = arr.map(function (x) {
        return [esc(x.label || x.name || x.title || x.dept || x.key || x.id),
          esc(x.staff != null ? x.staff : (x.employees != null ? x.employees : '')),
          esc(x.tasks != null ? x.tasks : ''),
          esc(x.decisions != null ? x.decisions : ''),
          esc(x.plan_name || (x.plan ? ('خطة ' + x.plan) : '')),
          esc(String(x.last_dec || '').slice(0, 100))];
      });
    }
    var c2 = card('الأقسام', rows.length ? (rows.length + ' قسم · من /api/depts-overview') : (S.err.depts ? ('تعذّرت قراءة الأقسام: ' + S.err.depts) : 'لا أقسام'));
    if (rows.length) c2.appendChild(table(['القسم', 'موظفين', 'مهام', 'قرارات', 'الخطة', 'آخر قرار'], rows));
    f.appendChild(c2);
    return f;
  }

  /* ---------- تخزين ---------- */
  function vStorage() {
    var f = el('div');
    var g = el('div', 'grid');
    var docs = S.docs || {}; var drows = docs.rows || [];
    var bytes = drows.reduce(function (a, x) { return a + (+x.size || 0); }, 0);
    g.appendChild(kpi(drows.length, 'مستندات النظام (markdown)', (bytes / 1024).toFixed(0) + ' كيلوبايت'));
    var bks = S.audit.filter(function (r) { return /backup/i.test(String(r.action || '')); });
    g.appendChild(kpi(bks.length, 'عمليات نسخ احتياطي مسجلة', bks.length ? ('آخرها ' + ago(bks[0].at)) : 'آخر ٣٠٠ حدث'));
    f.appendChild(g);

    var c1 = card('المستودع', 'مستودع المستندات (المرفقات) له شاشته وحدها');
    var a1 = el('a', 'btn', 'افتح المستودع'); a1.href = '/staff/#/documents'; a1.style.marginTop = '4px'; c1.appendChild(a1);
    f.appendChild(c1);

    var c2 = card('ملفات التوثيق', '');
    c2.appendChild(table(['الملف', 'الحجم', 'آخر تعديل'], drows.map(function (x) { return [esc(x.title || x.slug) + (x.missing ? ' <span class="pill bad">ناقص</span>' : ''), ((+x.size || 0) / 1024).toFixed(0) + ' KB', when(x.mtime)]; }), 'لا ملفات'));
    f.appendChild(c2);

    var c3 = card('النسخ الاحتياطي', S.me && S.me.is_owner ? 'النسخة المشفرة للمالك/الأدمن — بتطلب كلمة مرور الحساب وبتتسجل في التدقيق' : 'النسخ الاحتياطي للمالك بس');
    if (S.me && S.me.is_owner) {
      var row = el('div', 'row');
      var pw = el('input'); pw.type = 'password'; pw.placeholder = 'كلمة مرور الحساب';
      var b = el('button', 'btn danger', 'نسخة احتياطية الآن');
      var msg = el('div', 'muted');
      b.onclick = function () {
        if (!pw.value) { msg.textContent = 'اكتب كلمة مرور حسابك الأول.'; return; }
        if (!confirm('تعمل نسخة احتياطية مشفرة الآن؟')) return;
        b.disabled = true; msg.textContent = 'بيتعمل…';
        api('/api/backup-x', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app', 'X-App-Area': 'staff' }, body: JSON.stringify({ account_password: pw.value }) })
          .then(function (j) { msg.textContent = 'تم: ' + ((j && (j.file || j.name)) || 'النسخة اتعملت'); })
          .catch(function (e) { msg.textContent = 'فشل: ' + e.message; })
          .then(function () { b.disabled = false; pw.value = ''; });
      };
      row.appendChild(pw); row.appendChild(b); c3.appendChild(row); c3.appendChild(msg);
    }
    f.appendChild(c3);
    return f;
  }

  /* ---------- سجل ---------- */
  var logQ = { q: '', type: '' };
  function vLog() {
    var f = el('div');
    var types = {}; S.audit.forEach(function (r) { types[String(r.action || '')] = (types[String(r.action || '')] || 0) + 1; });
    var row = el('div', 'row');
    var q = el('input'); q.type = 'search'; q.placeholder = 'بحث: مستخدم / حدث / كود / تفاصيل'; q.value = logQ.q;
    q.oninput = function () { logQ.q = q.value; draw(); };
    var sel = el('select'); var o0 = el('option', '', 'كل الأنواع'); o0.value = ''; sel.appendChild(o0);
    Object.keys(types).sort(function (a, b) { return types[b] - types[a]; }).forEach(function (t) { var o = el('option', '', t + ' (' + types[t] + ')'); o.value = t; sel.appendChild(o); });
    sel.value = logQ.type; sel.onchange = function () { logQ.type = sel.value; draw(); };
    row.appendChild(q); row.appendChild(sel);
    f.appendChild(row);
    var box = el('div'); f.appendChild(box);
    function draw() {
      var rows = S.audit.filter(function (r) {
        if (logQ.type && String(r.action || '') !== logQ.type) return false;
        if (!logQ.q) return true;
        var s = (String(r.user || '') + ' ' + String(r.action || '') + ' ' + String(r.code || '') + ' ' + String(r.note || '') + ' ' + String(r.entity || '')).toLowerCase();
        return s.indexOf(logQ.q.toLowerCase()) >= 0;
      }).slice(0, 200);
      box.innerHTML = '';
      var c = card('سجل التدقيق', rows.length + ' من ' + S.audit.length + ' حدث (آخر ٣٠٠)');
      c.appendChild(table(['الوقت', 'المستخدم', 'الحدث', 'الجدول', 'الكود', 'تفاصيل'], rows.map(function (r) {
        return [ago(r.at), esc(r.user), esc(r.action), esc(r.entity || ''), esc(r.code || ''), esc(r.note || '')];
      }), S.err.audit ? 'السجل غير مقروء لهذا الحساب — الصلاحيات أعلى' : 'لا أحداث مطابقة'));
      var a = el('a', 'btn', 'تصدير التدقيق'); a.href = '/api/audit-export'; a.style.marginTop = '10px'; c.appendChild(a);
      box.appendChild(c);
    }
    draw();
    return f;
  }

  /* ---------- مراقبة ---------- */
  function vMonitor() {
    var f = el('div');
    var ses = S.sessions || {};
    var accts = ses.accounts || [];
    var pins = (S.devices && (S.devices.pins || [])) || [];
    var live = pins.filter(function (p) { return p.age_min != null && p.age_min < 30; });
    var g = el('div', 'grid');
    g.appendChild(kpi(ses.open_sessions != null ? ses.open_sessions : '—', 'جلسات مفتوحة الآن', ses.served_at ? ('آخر قراءة ' + ago(ses.served_at)) : (S.err.sessions || 'غير متاح')));
    g.appendChild(kpi(ses.accounts_count != null ? ses.accounts_count : '—', 'حسابات داخلة', 'مستخدم فاتح جلسة'));
    g.appendChild(kpi(pins.length, 'أجهزة مسجلة', 'من خريطة الأجهزة'));
    g.appendChild(kpi(live.length, 'أجهزة بنبض آخر ٣٠ دقيقة', ''));
    f.appendChild(g);

    var c1 = card('من داخل الآن', 'الجلسات المفتوحة من جدول الجلسات — من فاتح الآن وعلى أي جهاز');
    c1.appendChild(table(['الحساب', 'الدور', 'جلسات', 'الأجهزة', 'آخر نشاط'], accts.slice(0, 60).map(function (a) {
      var u = a.user || {};
      return [esc(u.name || u.username || '—'), esc(u.role || ''), esc(a.sessions || 0), esc((a.devices || []).join(' · ')), a.last_seen ? ago(a.last_seen) : '—'];
    }), S.err.sessions ? ('تعذّرت قراءة الجلسات: ' + S.err.sessions) : 'لا جلسات مفتوحة'));
    var a1 = el('a', 'btn', 'خريطة الأجهزة'); a1.href = '/staff/#/devicesmap'; a1.style.marginTop = '10px'; c1.appendChild(a1);
    f.appendChild(c1);

    var c2 = card('الأجهزة', pins.length ? (pins.length + ' جهاز مسجل · بنعرض ' + Math.min(pins.length, 40) + ' منهم') : (S.err.devices ? ('تعذّرت قراءة الأجهزة: ' + S.err.devices) : 'لا أجهزة'));
    if (pins.length) c2.appendChild(table(['الجهاز', 'المستخدم', 'الدور', 'آخر ظهور', 'الموقع'], pins.slice(0, 40).map(function (p) {
      var u = p.user || {};
      return [esc(p.label || p.did || '—'), esc(u.name || u.username || '—'), esc(u.role || ''), p.age_min != null ? (p.age_min + ' دقيقة') : '—', (p.lat != null ? (p.lat.toFixed(3) + ', ' + p.lng.toFixed(3)) : 'لا موقع')];
    })));
    f.appendChild(c2);
    return f;
  }

  /* ---------- فتح شاشة ---------- */
  function vOpen() {
    var f = el('div');
    var c0 = card('افتح أي شاشة', ROUTES.length + ' شاشة — اكتب جزء من الاسم');
    var q = el('input'); q.type = 'search'; q.placeholder = 'اكتب اسم الشاشة…'; q.style.width = '100%';
    c0.appendChild(q);
    var box = el('div'); box.style.marginTop = '12px';
    function draw() {
      box.innerHTML = '';
      var t = q.value.trim();
      var list = ROUTES.filter(function (r) { return !t || r[0].indexOf(t) >= 0; });
      var links = el('div', 'links');
      list.forEach(function (r) { var a = el('a', '', r[0]); a.href = r[1]; links.appendChild(a); });
      if (!list.length) links.appendChild(el('div', 'muted', 'لا شاشة بهذا الاسم'));
      box.appendChild(links);
    }
    q.oninput = draw;
    c0.appendChild(box); f.appendChild(c0); draw();
    return f;
  }

  function view() {
    if (S.tab === 'manage') return vManage();
    if (S.tab === 'storage') return vStorage();
    if (S.tab === 'log') return vLog();
    if (S.tab === 'monitor') return vMonitor();
    if (S.tab === 'open') return vOpen();
    return vOverview();
  }

  function render() {
    var v = $('#view'); v.innerHTML = '';
    if (S.err.audit && ['overview', 'log', 'monitor', 'storage'].indexOf(S.tab) >= 0) v.appendChild(notice('سجل التدقيق مقفول لهذا الحساب — السجل وأرقام الدخول ناقصة.', '/staff/#/itperms', 'صلاحيات التقنية'));
    try { v.appendChild(view()); }
    catch (e) { v.appendChild(el('div', 'card err', 'خطأ في العرض: ' + e.message)); console.error('control render', e); }
  }

  function load() {
    var jobs = [
      ['meta', api('/api/meta').then(function (m) { S.meta = m; var u = (m && m.user) || {}; S.me = { username: u.username, name: u.name, role: u.role_name || u.role, role_key: u.role, is_owner: !!(u.is_owner || u.hq_owner || ['admin', 'executive'].indexOf(u.role) >= 0) }; })],
      ['sessions', api('/api/aihq/ctl-sessions').then(function (j) { S.sessions = j; })],
      ['health', api('/api/health').then(function (j) { S.health = j; })],
      ['hq', api('/api/aihq/hq').then(function (j) { S.hq = j; })],
      ['audit', api('/api/audit').then(function (j) { S.audit = Array.isArray(j) ? j : []; })],
      ['depts', api('/api/depts-overview').then(function (j) { S.depts = j; })],
      ['devices', api('/api/devicesmap').then(function (j) { S.devices = j; })],
      ['docs', api('/api/docs').then(function (j) { S.docs = j; })]
    ];
    S.err = {};
    return Promise.all(jobs.map(function (j) { return j[1].catch(function (e) { S.err[j[0]] = e.message; }); }));
  }

  function sub(txt) {
    var me = S.me || {};
    $('#sub').textContent = (txt || '') + 'أهلاً ' + (me.name || me.username || '') + ' · ' + (me.role || '') + ' · ' + (S.health && S.health.ok ? 'النظام شغال' : 'النظام غير متاح') + ' · ' + when(new Date());
  }

  function boot() {
    tabs(); render();
    load().then(function () {
      sub('');
      if (!S.me || !S.me.is_owner) {
        $('#view').innerHTML = '';
        var c = el('div', 'card'); c.appendChild(el('div', '', 'هذه الشاشة للمالك والإدارة التنفيذية فقط.')); c.appendChild(el('div', 'muted', 'حسابك: ' + ((S.me && S.me.username) || '—')));
        $('#view').appendChild(c); return;
      }
      tabs(); render();
    });
    $('#refresh').onclick = function () {
      $('#sub').textContent = 'بيحدّث…';
      load().then(function () { render(); sub('حُدّث · '); });
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
