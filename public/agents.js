// شاشة أساس منصة الوكلاء (البند ٢٠ و٢٢ و٢٤) — طلب المالك ١٣ ديسمبر ٢٠٢٦.
// بتتحمّل من app.js عند فتح #/agents-registry. بتقرا من السيرفر، ولو الراوت لسه مش مرفوع بتقول «قيد التجهيز».
// الأدوار الأربعة معتمدة بأسمائها من ورقة تعيين الوكلاء (١٠ ديسمبر) — ممنوع تغييرها أو اختراع غيرها.
var AGENTS = (function () {
  'use strict';

  var ROLES = [
    { code: 'AG-001', name: 'مدير تنفيذي', scope: 'يستلم كل تقرير قبل المالك، يرتب الأولويات، يوزّع الشغل، ويقف على بوابات أول نقلة مدفوعة', stops: 'أي حاجة ملزمة أو فلوس أو صلاحية كتابة أو محتاجة محامي' },
    { code: 'AG-002', name: 'مراجع مستقل', scope: 'يراجع شغل كل وحدة قبل التسليم', stops: 'دليل مش موجود · معيار مصري مش متطبق · تعارض قانوني · مفيش مرجع للوظيفة' },
    { code: 'AG-003', name: 'مبيعات', scope: 'عروض الأسعار، متابعة العملاء، تحويل العرض لفاتورة، وقمع المبيعات على أرقام التشغيل', stops: 'سعر مش معتمد · بيانات عميل ناقصة · عرض السعر المرقم مش مقفول' },
    { code: 'AG-004', name: 'استوديو', scope: 'المحتوى والتصميم والفيديو على الهوية المعتمدة', stops: 'مواد مش جاهزة · نشر باسم المالك · اعتماد الهوية' }
  ];

  async function jget(path) {
    try {
      var r = await fetch('/api/' + path, { headers: { 'X-Requested-With': 'app' }, credentials: 'same-origin' });
      if (r.status === 404) return { notReady: true };
      if (r.status === 403 || r.status === 401) return { forbidden: true };
      if (!r.ok) return { error: 'خطأ ' + r.status };
      return { data: await r.json() };
    } catch (e) { return { error: 'تعذّر الاتصال بالسيرفر.' }; }
  }

  var TABS = [['roles', 'الأدوار'], ['actions', 'سجل الأفعال'], ['proof', 'مستني إثبات']];

  async function render(main) {
    var ui = (AGENTS._ui = AGENTS._ui || { tab: 'roles' });
    var body = h('div', {});
    var draw = async function () {
      main.replaceChildren(
        h('div', { class: 'head' }, h('h2', {}, 'أساس منصة الوكلاء'), h('span', { class: 'sp' }),
          h('span', { class: 'chip', title: 'أربعة أدوار معتمدة من المالك ١٣ ديسمبر ٢٠٢٦' }, '٤ أدوار معتمدة')),
        h('div', { class: 'tabs' }, TABS.map(function (t) {
          return h('button', { class: 'btn' + (ui.tab === t[0] ? ' on' : ''), onclick: function () { ui.tab = t[0]; draw(); } }, t[1]);
        })),
        body
      );
      await { roles: tabRoles, actions: tabActions, proof: tabProof }[ui.tab](body);
    };
    await draw();
  }

  // ---------- الأدوار ----------
  async function tabRoles(box) {
    var live = await jget('agents');
    var byCode = {};
    if (live.data && live.data.agents) live.data.agents.forEach(function (a) { byCode[a.code] = a; });
    var rows = ROLES.map(function (r) {
      var a = byCode[r.code] || {};
      var status = a.status || (live.notReady ? 'السجل لسه مش مرفوع' : 'مش مسجل في السجل');
      var chip = a.status === 'شغال' ? h('span', { class: 'chip', style: 'background:#C6EFCE' }, 'شغال')
        : a.status === 'موقوف' ? h('span', { class: 'chip', style: 'background:#F8CBAD' }, 'موقوف')
          : h('span', { class: 'chip' }, status);
      return h('tr', {},
        h('td', { dir: 'ltr' }, r.code),
        h('td', {}, h('b', {}, r.name)),
        h('td', { style: 'white-space:normal' }, r.scope),
        h('td', { style: 'white-space:normal' }, r.stops),
        h('td', {}, chip),
        h('td', { dir: 'ltr' }, a.actions_count == null ? '—' : String(a.actions_count)),
        h('td', { dir: 'ltr' }, a.cost == null ? '—' : String(a.cost)));
    });
    box.replaceChildren(h('div', { class: 'card' },
      h('h3', {}, 'الأدوار الأربعة'),
      h('p', { class: 'muted' }, live.notReady ? 'سجل الوكلاء المركزي (البند ٢٠) لسه مش مرفوع على السيرفر — الجدول تحت بيعرض الأدوار المعتمدة من ورقة التعيين، وأعمدة العداد والتكلفة هتفضل فاضية لحد ما السجل يشتغل.' : 'أرقام الأفعال والتكلفة من سجل الوكلاء المركزي.'),
      live.error ? h('div', { class: 'err', style: 'margin-bottom:10px' }, live.error) : null,
      h('div', { class: 'tblin' }, h('table', {},
        h('thead', {}, h('tr', {}, ['الكود', 'الدور', 'النطاق', 'بيوقف على', 'الحالة', 'عدد الأفعال', 'التكلفة'].map(function (x) { return h('th', {}, x); }))),
        h('tbody', {}, rows)))));
  }

  // ---------- سجل الأفعال ----------
  async function tabActions(box) {
    var r = await jget('agents/actions');
    if (r.forbidden) return box.replaceChildren(h('div', { class: 'card' }, h('h3', {}, 'سجل الأفعال'), h('p', { class: 'muted' }, 'مش مسموح لحسابك.')));
    if (r.notReady) return box.replaceChildren(h('div', { class: 'card' }, h('h3', {}, 'سجل الأفعال'),
      h('p', { class: 'muted' }, 'سجل أفعال الوكلاء (البند ٢٢) لسه مش مرفوع. لما يشتغل هيظهر هنا كل فعل — المسموح والمرفوض — وعمود «المصدر» إجباري، والصفوف المرفوضة بالأحمر لأن رفض محدش شافه زي حاجة محصلتش.')));
    if (r.error) return box.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'err' }, r.error)));
    var rows = (r.data && r.data.actions) || [];
    var trs = rows.length ? rows.map(function (x) {
      var noSource = !x.source;
      return h('tr', { style: (x.allowed ? '' : 'background:#FDE7E4') + (noSource ? ';outline:2px solid #E2574C' : '') },
        h('td', { dir: 'ltr' }, String(x.at || '').slice(0, 16).replace('T', ' ')),
        h('td', { dir: 'ltr' }, x.agent_code || ''),
        h('td', {}, x.action || ''),
        h('td', {}, x.entity || ''),
        h('td', {}, x.allowed ? 'مسموح' : 'مرفوض'),
        h('td', { style: 'white-space:normal' }, x.reason || ''),
        h('td', {}, noSource ? h('b', { style: 'color:#E2574C' }, 'مفيش مصدر') : x.source));
    }) : [h('tr', {}, h('td', { colspan: 7, class: 'muted' }, 'مفيش أفعال مسجلة.'))];
    var tbl = h('div', { class: 'tblin' }, h('table', {}, h('thead', {}, h('tr', {}, ['الوقت', 'الوكيل', 'الفعل', 'الكيان', 'السماح', 'السبب', 'المصدر'].map(function (x) { return h('th', {}, x); }))), h('tbody', {}, trs)));
    box.replaceChildren(h('div', { class: 'card' },
      h('h3', {}, 'سجل الأفعال'),
      h('p', { class: 'muted' }, 'كل فعل وكيل — مسموح ومرفوض. الصفوف المرفوضة بالأحمر، والصف اللي مالهوش مصدر متعلّم بإطار أحمر.'),
      tbl));
  }

  // ---------- مستني إثبات ----------
  async function tabProof(box) {
    var r = await jget('dec-log');
    if (r.forbidden) return box.replaceChildren(h('div', { class: 'card' }, h('h3', {}, 'مستني إثبات'), h('p', { class: 'muted' }, 'مش مسموح لحسابك.')));
    if (r.error || r.notReady) return box.replaceChildren(h('div', { class: 'card' }, h('h3', {}, 'مستني إثبات'),
      h('p', { class: 'muted' }, 'تعذّر قراءة سجل القرارات.')));
    var rows = [];
    if (Array.isArray(r.data)) rows = r.data;
    else if (r.data) {
      var keys = Object.keys(r.data);
      for (var i = 0; i < keys.length; i++) { if (Array.isArray(r.data[keys[i]])) { rows = r.data[keys[i]]; break; } }
    }
    var closed = rows.filter(function (x) { return String(x.patch || '').trim() === '' || String(x.title || '').indexOf('') >= 0; });
    // القرارات اللي حالتها «اتنفذ» أو «منفذ» — من غير تغيير أي حاجة، عرض بس
    var executed = rows.filter(function (x) { var s = String(x.status || ''); return s.indexOf('اتنفذ') >= 0 || s.indexOf('منفذ') >= 0; });
    var ptrs = executed.length ? executed.slice(0, 40).map(function (x) {
      return h('tr', {}, h('td', { dir: 'ltr' }, 'DEC-' + x.id), h('td', { style: 'white-space:normal' }, String(x.title || '').slice(0, 90)), h('td', {}, String(x.status || '')), h('td', {}, x.patch ? String(x.patch) : h('b', { style: 'color:#E2574C' }, '٠ دليل')));
    }) : [h('tr', {}, h('td', { colspan: 4, class: 'muted' }, 'مفيش بيانات.'))];
    box.replaceChildren(h('div', { class: 'card' },
      h('h3', {}, 'مستني إثبات — عرض بس، مفيش تغيير حالة'),
      h('p', { class: 'muted' }, 'القرارات اللي حالتها «اتنفذ» من غير عمود توثيق. القايمة دي للعرض والقرار، ومش بترجّع أي حالة لوحدها.'),
      h('div', { class: 'grid' },
        h('div', { class: 'kpi' }, h('div', { class: 'n' }, String(rows.length)), h('div', { class: 'muted' }, 'قرار في السجل')),
        h('div', { class: 'kpi' }, h('div', { class: 'n bad' }, String(executed.length)), h('div', { class: 'muted' }, 'حالتها «اتنفذ»'))),
      h('div', { class: 'tblin' }, h('table', {}, h('thead', {}, h('tr', {}, ['الرقم', 'القرار', 'الحالة', 'التوثيق'].map(function (x) { return h('th', {}, x); }))), h('tbody', {}, ptrs))),
      h('p', { class: 'muted' }, 'سجل البنود (٥٣٣ صف) بره النظام ومش مقروء من هنا؛ الـ٤٢ صف «خلص» بلا دليل متسجلين في ملف منفصل عند غرفة العمليات.')));
  }

  return { render: render };
})();
