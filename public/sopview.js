/* ==========================================================================
   sopview.js — شاشة «الالتزام بالإجراءات» (#/sop)
   UJ-SOP-10 تقرير الالتزام بالإجراءات (SOP).
   البيانات: /api/sop/* (الموديول sop.js). التركيب: <script> في index.html + سطر في راوتر app.js.
   ========================================================================== */
(function () {
  'use strict';
  if (window.pageSop) return;
  var MONTH = null;
  function css() {
    if (document.getElementById('sop-css')) return;
    var s = document.createElement('style'); s.id = 'sop-css';
    s.textContent = [
      '.sop-scroll{overflow-x:auto;max-width:100%}',
      '.sop-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:10px 0}',
      '.sop-c{background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;padding:12px 14px}',
      '.sop-c .l{font-size:12.5px;color:var(--mut,#667089);font-weight:700}',
      '.sop-c .n{font-size:24px;font-weight:800}',
      '.sop-c.ok{border-inline-start:4px solid #1a7f4b}.sop-c.warn{border-inline-start:4px solid #E6A700}.sop-c.bad{border-inline-start:4px solid #b3261e}',
      '.sop-tbl{width:100%;border-collapse:collapse;font-size:13px}',
      '.sop-tbl th,.sop-tbl td{border-bottom:1px solid var(--line);padding:7px 8px;text-align:right}',
      '.sop-tbl th{background:rgba(0,0,0,.03);font-size:12px;color:var(--mut,#667089)}',
      '.sop-tbl td.n{direction:ltr;text-align:left;font-variant-numeric:tabular-nums}',
      '.sop-bar{height:10px;background:rgba(0,0,0,.08);border-radius:99px;overflow:hidden;min-width:70px}',
      '.sop-bar i{display:block;height:100%;background:#00A3A3}',
      '.sop-ovl{position:fixed;inset:0;background:rgba(15,22,40,.5);z-index:9000;display:flex;align-items:flex-start;justify-content:center;padding:5vh 12px;overflow:auto}',
      '.sop-box{background:var(--card,#fff);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.3);width:min(600px,96vw);padding:18px;display:flex;flex-direction:column;gap:9px}',
      '.sop-box input,.sop-box select,.sop-box textarea{width:100%;border:1px solid var(--line);border-radius:8px;padding:8px 10px;font-family:inherit;font-size:13.5px;background:var(--surf,#fff);color:inherit}',
      '.sop-box textarea{min-height:110px;resize:vertical;font-family:monospace}',
      '.sop-msg{color:#b3261e;font-size:12.5px;min-height:16px}',
      '.sop-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}'
    ].join('\n');
    document.head.appendChild(s);
  }
  // ---- تواريخ بالعُرف المصري: dd/mm/yyyy (قرار Main 2026-12-20: ممنوع MM/DD/YYYY) ----
  function fmtD(v) { var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(v || '')); return m ? (m[3] + '/' + m[2] + '/' + m[1]) : (v ? String(v) : '—'); }
  function fmtM(v) { var m = /^(\d{4})-(\d\d)$/.exec(String(v || '')); return m ? (m[2] + '/' + m[1]) : String(v || ''); }
  function parseD(t) { var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim()); if (!m) return null; var d = +m[1], mo = +m[2], y = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null; return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
  function parseM(t) { var m = /^(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim()); if (!m) return null; var mo = +m[1], y = +m[2]; if (mo < 1 || mo > 12) return null; return y + '-' + String(mo).padStart(2, '0'); }
  function box(ph, val) { return h('input', { type: 'text', dir: 'ltr', placeholder: ph, value: val, style: 'padding:6px 8px;border:1px solid var(--line);border-radius:8px;font-family:inherit;width:110px;text-align:center' }); }
  function dateInput(iso, onchange) {
    var i = box('dd/mm/yyyy', fmtD(iso));
    i.onchange = function () { var v = parseD(i.value); if (!v) { i.style.borderColor = '#b3261e'; return; } i.style.borderColor = ''; onchange(v); };
    return i;
  }
  function monthInput(ym, onchange) {
    var i = box('mm/yyyy', fmtM(ym));
    i.onchange = function () { var v = parseM(i.value); if (!v) { i.style.borderColor = '#b3261e'; return; } i.style.borderColor = ''; onchange(v); };
    return i;
  }
  var nf = function (v, d) { return v == null || v === '' ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d == null ? 1 : d }); };
  function table(head, rows) { return h('div', { class: 'sop-scroll' }, tableRaw(head, rows)); }
  function tableRaw(head, rows) { return h('table', { class: 'sop-tbl' }, h('thead', {}, h('tr', {}, head.map(function (x) { return h('th', {}, x); }))), h('tbody', {}, rows)); }
  function overlay(build) {
    var box = h('div', { class: 'sop-box' });
    var ov = h('div', { class: 'sop-ovl', onclick: function (e) { if (e.target === ov) ov.remove(); } }, box);
    build(box, function () { ov.remove(); });
    document.body.appendChild(ov);
    return ov;
  }
  function cls(v) { return v == null ? '' : (v >= 90 ? 'ok' : v >= 70 ? 'warn' : 'bad'); }

  window.pageSop = async function (main) {
    css();
    if (!MONTH) MONTH = new Date().toISOString().slice(0, 7);
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'الالتزام بالإجراءات'), h('span', { class: 'sp' }),
      h('span', { class: 'muted' }, 'الشهر'), monthInput(MONTH, function (v) { MONTH = v; window.pageSop(main); })));
    var body = h('div', {}); main.append(body);
    try { await draw(body, main); } catch (e) { body.append(h('div', { class: 'sop-msg' }, e.message)); }
  };

  async function draw(body, main) {
    var r = await api('sop/compliance?month=' + encodeURIComponent(MONTH));
    body.replaceChildren();
    body.append(h('div', { class: 'sop-grid' },
      h('div', { class: 'sop-c ' + cls(r.overall_pct) }, h('div', { class: 'l' }, 'الالتزام الكلي'), h('div', { class: 'n' }, r.overall_pct == null ? '—' : nf(r.overall_pct, 1) + '%')),
      h('div', { class: 'sop-c' }, h('div', { class: 'l' }, 'إجراءات فعّالة'), h('div', { class: 'n' }, r.sops)),
      h('div', { class: 'sop-c' }, h('div', { class: 'l' }, 'نقلات في الشهر'), h('div', { class: 'n' }, r.ops))));
    r.rows.forEach(function (s) {
      body.append(h('div', { class: 'panel', style: 'margin-top:10px' },
        h('div', { class: 'sop-row', style: 'justify-content:space-between' },
          h('h4', { style: 'margin:0' }, s.name + ' · ' + s.code),
          h('div', { class: 'sop-row' }, h('span', { class: 'muted' }, s.compliant + ' / ' + s.ops + ' نقلة مكتملة'), h('div', { class: 'sop-bar' }, h('i', { style: 'width:' + (s.pct || 0) + '%;background:' + (s.pct >= 90 ? '#1a7f4b' : s.pct >= 70 ? '#E6A700' : '#b3261e') })))),
        table(['الخطوة', 'النوع', 'ناقصة على كام نقلة'], s.steps_detail.map(function (st) {
          return h('tr', {}, h('td', {}, st.label), h('td', {}, st.auto ? 'تلقائية من البيانات' : 'يدوية'), h('td', { class: 'n' }, st.missing));
        })),
        h('div', { style: 'margin-top:8px' }, h('b', {}, 'لكل موظف أوبريشن: '),
          table(['الموظف', 'نقلات', 'ملتزم', 'النسبة'], s.by_employee.map(function (e) { return h('tr', {}, h('td', {}, e.name), h('td', { class: 'n' }, e.ops), h('td', { class: 'n' }, e.ok), h('td', { class: 'n' }, nf(e.pct, 1) + '%')); }))),
        s.breaches && s.breaches.length ? h('details', { style: 'margin-top:8px' }, h('summary', {}, 'نقلات ناقصة (' + s.breaches.length + ')'),
          table(['النقلة', 'الموظف', 'العميل', 'الناقص'], s.breaches.map(function (b) {
            return h('tr', {}, h('td', {}, h('a', { href: '#/operations/' + encodeURIComponent(b.code) }, b.code)), h('td', {}, b.emp || '—'), h('td', {}, b.client || '—'), h('td', { style: 'font-size:12px' }, b.missing.map(function (m) { return m.label; }).join(' · ')));
          }))) : null));
    });
    var add = h('button', { class: 'btn gold sm' }, '+ إجراء جديد');
    add.onclick = function () { defModal(function () { draw(body, main); }); };
    body.append(h('div', { class: 'panel', style: 'margin-top:10px' },
      h('div', { class: 'sop-row', style: 'justify-content:space-between;margin-bottom:6px' }, h('h4', { style: 'margin:0' }, 'الإجراءات المعرّفة'), add),
      h('p', { class: 'muted', style: 'margin-top:0' }, 'الخطوة «التلقائية» بتتقري من بيانات النقلة نفسها (بوليصة · إثبات تسليم · تحديد الميعاد · فاتورة · تسوية) — مفيش تقييم من غير دليل. الخطوة اليدوية بتتعلّم من الشاشة.'),
      table(['الكود', 'الإجراء', 'القسم', 'خطوات', 'الحالة'], r.rows.map(function (s) { return h('tr', {}, h('td', {}, s.code), h('td', {}, s.name), h('td', {}, s.dept || '—'), h('td', { class: 'n' }, s.steps.length), h('td', {}, s.pct == null ? '—' : nf(s.pct, 1) + '%')); }))));
  }

  async function defModal(done) {
    var meta = await api('sop/defs');
    overlay(function (box, close) {
      var name = h('input', { type: 'text', placeholder: 'اسم الإجراء', maxlength: '160' });
      var dept = h('select', {}, ['operations', 'sales', 'accountant', 'hr', 'data', 'it', 'admin', 'executive'].map(function (x) { return h('option', { value: x }, x); }));
      var help = meta.auto_keys.map(function (k) { return k.key + ' = ' + k.label; }).join(' · ');
      var steps = h('textarea', { placeholder: 'كل خطوة في سطر: اسم الخطوة | مفتاح تلقائي (اختياري)\nمثال:\nبوليصة عميل صادرة | bol\nاتصال بالعميل |' });
      var msg = h('div', { class: 'sop-msg' });
      var save = h('button', { class: 'btn gold' }, 'حفظ الإجراء');
      save.onclick = async function () {
        msg.textContent = ''; save.disabled = true;
        var arr = String(steps.value || '').split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) {
          var p = l.split('|'); return { label: (p[0] || '').trim(), key: (p[1] || '').trim() || null };
        });
        try { await api('sop/defs', { method: 'POST', body: { name: name.value, dept: dept.value, steps: arr } }); toast('اتحفظ الإجراء'); close(); done && done(); }
        catch (e) { msg.textContent = e.message; } finally { save.disabled = false; }
      };
      box.append(h('h3', {}, 'إجراء جديد'), h('label', {}, 'الاسم'), name, h('label', {}, 'القسم'), dept,
        h('label', {}, 'الخطوات'), steps, h('div', { class: 'muted', style: 'font-size:11.5px' }, 'المفاتيح التلقائية المتاحة: ' + help),
        msg, h('div', { class: 'sop-row' }, save, h('button', { class: 'btn ghost', onclick: close }, 'إلغاء')));
    });
  }
})();
