
/* بند «النهاردة» (١٨ ديسمبر ٢٠٢٦): يوم القاهرة في الواجهة بدل UTC */
if (typeof window !== 'undefined' && !window.dzToday) window.dzToday = function (when) { var d = when ? new Date(when) : new Date(); try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch (e) { return new Date(d.getTime() + 2 * 3600e3).toISOString().slice(0, 10); } };
/* «القرارات والمعلومات» و«الأقسام» — شاشات داخل الداشبورد (دارك / RTL) */
(function () {
  'use strict';
  var S = { tab: 'dec', rows: null, checks: null, rules: null, map: null, q: '', status: '', decider: '', from: '', to: '', redOnly: false, mq: '', mRedOnly: false, open: null };

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (!Object.prototype.hasOwnProperty.call(attrs, k)) continue;
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style') el.setAttribute('style', v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, kid) {
    if (kid == null || kid === false) return;
    if (Array.isArray(kid)) { kid.forEach(function (k) { add(el, k); }); return; }
    el.appendChild(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  function api(path, opt) {
    var o = Object.assign({ credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' } }, opt || {});
    if (o.body && typeof o.body !== 'string') o.body = JSON.stringify(o.body);
    return fetch('/api/' + path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error((d && (d.error || d.message)) || ('HTTP ' + r.status));
        return d;
      });
    });
  }
  function toast(t) { if (typeof window.toast === 'function') return window.toast(t); var d = h('div', { class: 'dz-toast', text: t }); document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2600); }
  function today() { return dzToday(); }

  function styleOnce() {
    if (document.getElementById('dz-dec-style')) return;
    var css = ''
      + '.dz-dec-h{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:0 0 10px}'
      + '.dz-dec-h h2{margin:0}'
      + '.dz-kpi{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 12px}'
      + '.dz-kpi .k{background:var(--surf);border:1px solid var(--line);border-radius:12px;padding:8px 14px;min-width:120px}'
      + '.dz-kpi .k b{display:block;font-size:22px;line-height:1.3}'
      + '.dz-kpi .k small{color:var(--mut);font-size:12px}'
      + '.dz-kpi .k.red{border-color:var(--bad);background:var(--bad-bg)}'
      + '.dz-kpi .k.red b{color:var(--bad)}'
      + '.dz-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px;border-bottom:1px solid var(--line);padding-bottom:8px}'
      + '.dz-tabs button{background:transparent;border:1px solid var(--line);color:var(--mut);border-radius:999px;padding:7px 16px;font:inherit;font-weight:600;cursor:pointer}'
      + '.dz-tabs button.on{background:var(--accent);border-color:var(--accent);color:var(--on-accent,#06202B)}'
      + '.dz-f{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 10px}'
      + '.dz-f input,.dz-f select{background:var(--surf);border:1px solid var(--line);color:var(--txt);border-radius:8px;padding:7px 10px;font:inherit}'
      + '.dz-f input[type=search]{min-width:240px}'
      + '.dz-chk{display:flex;gap:6px;align-items:center;color:var(--mut);font-size:13px}'
      + '.dz-tbl{background:var(--surf);border:1px solid var(--line);border-radius:12px;overflow:auto;max-height:calc(100vh - 300px)}'
      + '.dz-tbl table{width:100%;border-collapse:collapse;font-size:13px}'
      + '.dz-tbl th{position:sticky;top:0;background:var(--tint2);color:var(--txt);text-align:right;padding:9px 10px;white-space:nowrap;font-weight:700;z-index:2}'
      + '.dz-tbl td{padding:8px 10px;border-top:1px solid var(--line);vertical-align:top}'
      + '.dz-tbl tr.row{cursor:pointer}.dz-tbl tr.row:hover td{background:var(--tint)}'
      + '.dz-tbl tr.red td{background:var(--bad-bg)}'
      + '.dz-tbl tr.red:hover td{background:var(--bad-bg);filter:brightness(1.08)}'
      + '.dz-code{font-weight:700;color:var(--accent-ink,var(--accent));white-space:nowrap;direction:ltr;display:inline-block}'
      + '.dz-b{display:inline-block;border-radius:999px;padding:2px 10px;font-size:12px;white-space:nowrap;border:1px solid transparent}'
      + '.dz-b.open{background:var(--warn-bg);color:var(--warn-fg);border-color:var(--warn-fg)}'
      + '.dz-b.wip{background:var(--info-bg);color:var(--info-fg);border-color:var(--info-fg)}'
      + '.dz-b.done{background:var(--good-bg);color:var(--good);border-color:var(--good)}'
      + '.dz-b.cancel{background:var(--tint2);color:var(--mut);border-color:var(--line2)}'
      + '.dz-b.red{background:var(--bad-bg);color:var(--bad);border-color:var(--bad);font-weight:700}'
      + '.dz-b.proof{background:var(--good-bg);color:var(--good);border-color:var(--good)}'
      + '.dz-b.nop{background:var(--bad-bg);color:var(--bad);border-color:var(--bad);font-weight:700}'
      + '.dz-why{color:var(--bad);font-size:12px;display:block;margin-top:3px}'
      + '.dz-mut{color:var(--mut);font-size:12px}'
      + '.dz-empty{padding:26px;text-align:center;color:var(--mut)}'
      + '.dz-card{background:var(--surf);border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 10px}'
      + '.dz-card h3{margin:0 0 6px;font-size:15px}'
      + '.dz-card.red{border-color:var(--bad)}'
      + '.dz-ov{position:fixed;inset:0;background:rgba(3,12,18,.72);z-index:9998;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:34px 12px}'
      + '.dz-mod{background:var(--surf);border:1px solid var(--line2);border-radius:16px;max-width:900px;width:100%;padding:16px 18px;box-shadow:var(--sh3,0 20px 60px rgba(0,0,0,.5))}'
      + '.dz-mod h3{margin:0 0 4px}'
      + '.dz-mod .x{float:left;background:transparent;border:0;color:var(--mut);font-size:20px;cursor:pointer}'
      + '.dz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:10px 0}'
      + '.dz-grid .c{background:var(--tint);border:1px solid var(--line);border-radius:10px;padding:9px 11px}'
      + '.dz-grid .c small{display:block;color:var(--mut);font-size:11.5px;margin-bottom:2px}'
      + '.dz-form{display:grid;gap:8px;margin:8px 0}'
      + '.dz-form label{display:grid;gap:4px;font-size:13px;color:var(--mut)}'
      + '.dz-form input,.dz-form select,.dz-form textarea{background:var(--tint);border:1px solid var(--line);color:var(--txt);border-radius:8px;padding:8px 10px;font:inherit}'
      + '.dz-form textarea{min-height:70px;resize:vertical}'
      + '.dz-btn{background:var(--accent);color:var(--on-accent,#06202B);border:0;border-radius:8px;padding:8px 16px;font:inherit;font-weight:700;cursor:pointer}'
      + '.dz-btn.ghost{background:transparent;border:1px solid var(--line2);color:var(--txt)}'
      + '.dz-btn.sm{padding:5px 11px;font-size:12.5px}'
      + '.dz-list{display:grid;gap:6px;margin:6px 0}'
      + '.dz-list a,.dz-list .it{background:var(--tint);border:1px solid var(--line);border-radius:9px;padding:7px 10px;color:var(--txt);text-decoration:none;display:block;font-size:13px}'
      + '.dz-toast{position:fixed;inset-inline-start:50%;transform:translateX(-50%);bottom:24px;background:var(--tint2);color:var(--txt);border:1px solid var(--line2);border-radius:10px;padding:10px 18px;z-index:9999;box-shadow:var(--sh2,0 8px 24px rgba(0,0,0,.4))}'
      + '.dz-dept{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px;max-height:70vh;overflow-y:auto;padding:2px 6px 2px 2px}'
      // DEF-001 (٣١ ديسمبر ٢٠٢٦): الشاشة كانت بتعرض ١٢ قسم ومفيش scroll — الباقي بيتقص. القايمة بقت بتسكرول.
      + '.dz-ent{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;max-height:60vh;overflow-y:auto;padding:2px 6px 2px 2px}'
      + '.dz-ent .row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 8px;border-radius:8px;background:var(--card,rgba(0,0,0,.03))}'
      + '.dz-dept .card{display:flex;flex-direction:column;gap:6px}'
      + '.dz-dept .n{font-size:26px;font-weight:800;color:var(--accent-ink,var(--accent))}'
      + '.dz-bar{height:8px;background:var(--tint2);border-radius:999px;overflow:hidden}'
      + '.dz-bar i{display:block;height:100%;background:var(--accent)}';
    var st = document.createElement('style'); st.id = 'dz-dec-style'; st.textContent = css; document.head.appendChild(st);
  }

  function statusBadge(s) {
    var cls = s === 'اتنفذ' ? 'done' : s === 'شغال عليه' ? 'wip' : s === 'ملغي' ? 'cancel' : 'open';
    return h('span', { class: 'dz-b ' + cls, text: s || 'مفتوح' });
  }
  function proofBadge(n, red) {
    if (red) return h('span', { class: 'dz-b nop', text: 'توثيق ناقص' });
    return h('span', { class: 'dz-b proof', text: n + ' دليل' });
  }
  function tabBtn(key, label, n) {
    return h('button', { class: S.tab === key ? 'on' : '', onclick: function () { S.tab = key; render(); } }, label + (n != null ? ' (' + n + ')' : ''));
  }

  // ---------------- سجل القرارات ----------------
  function decPanel(box) {
    var rows = (S.rows || []).filter(function (r) {
      if (S.status && r.status !== S.status) return false;
      if (S.decider && r.decider !== S.decider) return false;
      if (S.from && String(r.date || '') < S.from) return false;
      if (S.to && String(r.date || '') > S.to) return false;
      if (S.redOnly && !r.flag) return false;
      if (S.q) { var t = S.q.toLowerCase(); var hay = [r.code, r.title, r.details, r.impact, r.source, r.msg, r.area, r.decider].join(' ').toLowerCase(); if (hay.indexOf(t) < 0) return false; }
      return true;
    });
    var f = h('div', { class: 'dz-f' },
      h('input', { type: 'search', placeholder: 'بحث في القرارات (نص / رقم / مصدر)', value: S.q, oninput: function (e) { S.q = e.target.value; render(); } }),
      h('select', { onchange: function (e) { S.status = e.target.value; render(); } }, ['', 'مفتوح', 'شغال عليه', 'معتمد', 'اتنفذ', 'ملغي'].map(function (s) { return h('option', { value: s, selected: S.status === s }, s || 'كل الحالات'); })),
      h('select', { onchange: function (e) { S.decider = e.target.value; render(); } }, ['', 'محمد', 'وكيل', 'فريق'].map(function (s) { return h('option', { value: s, selected: S.decider === s }, s || 'كل المقررين'); })),
      h('input', { type: 'date', value: S.from, title: 'من تاريخ', onchange: function (e) { S.from = e.target.value; render(); } }),
      h('input', { type: 'date', value: S.to, title: 'إلى تاريخ', onchange: function (e) { S.to = e.target.value; render(); } }),
      h('label', { class: 'dz-chk' }, h('input', { type: 'checkbox', checked: S.redOnly, onchange: function (e) { S.redOnly = e.target.checked; render(); } }), 'الأحمر بس'),
      h('span', { class: 'dz-mut', text: rows.length + ' من ' + (S.rows || []).length }),
      h('span', { style: 'flex:1' }),
      h('button', { class: 'dz-btn', onclick: function () { addDecModal(); } }, '+ قرار جديد')
    );
    var tb = h('tbody');
    if (!rows.length) tb.appendChild(h('tr', {}, h('td', { colspan: 11 }, h('div', { class: 'dz-empty', text: 'لا قرارات مطابقة للفلتر' }))));
    rows.forEach(function (r) {
      tb.appendChild(h('tr', { class: 'row' + (r.flag ? ' red' : ''), onclick: function () { openDec(r.code); } },
        h('td', {}, h('span', { class: 'dz-code', text: r.code })),
        h('td', { style: 'white-space:nowrap', text: r.date || '' }),
        h('td', {}, h('div', { text: r.title }), r.entry_type === 'تعديل' ? h('span', { class: 'dz-b wip', text: 'تعديل على ' + r.parent_code }) : null, r.amend_n ? h('span', { class: 'dz-b open', text: r.amend_n + ' تعديل' }) : null, r.flag ? h('span', { class: 'dz-why', text: '● ' + r.flag }) : null),
        h('td', { style: 'white-space:nowrap', text: r.decider || '—' }),
        h('td', {}, statusBadge(r.status)),
        h('td', { style: 'max-width:240px', text: r.impact || '—' }),
        h('td', { style: 'max-width:200px' }, h('span', { class: 'dz-mut', text: r.source || '—' }), r.msg ? h('div', { class: 'dz-mut', text: 'رسالة: ' + r.msg }) : null),
        h('td', { style: 'white-space:nowrap', dir: 'ltr', text: r.storage }),
        h('td', {}, proofBadge(r.proofs_n, r.status === 'اتنفذ' && !r.proofs_n)),
        h('td', { style: 'white-space:nowrap' }, r.tasks_n ? h('span', { class: 'dz-b wip', text: r.tasks_n + ' مهمة' }) : h('span', { class: 'dz-mut', text: '—' })),
        h('td', {}, h('button', { class: 'dz-btn ghost sm', onclick: function (e) { e.stopPropagation(); openDec(r.code); } }, 'تفاصيل'))
      ));
    });
    box.appendChild(f);
    box.appendChild(h('div', { class: 'dz-tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['الرقم', 'التاريخ', 'نص القرار', 'مين قرر', 'الحالة', 'الأثر', 'المصدر', 'مكان الحفظ', 'التوثيق', 'مهام', ''].map(function (x) { return h('th', {}, x); }))), tb)));
  }

  // ---------------- خريطة المعلومات ----------------
  function mapPanel(box) {
    var rows = (S.map || []).filter(function (r) {
      if (S.mRedOnly && r.verified) return false;
      if (S.mq) { var t = S.mq.toLowerCase(); var hay = [r.type, r.table, r.fields.join(' '), r.screen, r.access, r.note].join(' ').toLowerCase(); if (hay.indexOf(t) < 0) return false; }
      return true;
    });
    var bad = (S.map || []).filter(function (r) { return !r.verified; }).length;
    var f = h('div', { class: 'dz-f' },
      h('input', { type: 'search', placeholder: 'بحث في خريطة المعلومات (نوع / جدول / حقل / شاشة)', value: S.mq, oninput: function (e) { S.mq = e.target.value; render(); } }),
      h('label', { class: 'dz-chk' }, h('input', { type: 'checkbox', checked: S.mRedOnly, onchange: function (e) { S.mRedOnly = e.target.checked; render(); } }), 'الأحمر بس'),
      h('span', { class: 'dz-mut', text: rows.length + ' نوع' + (bad ? ' — ' + bad + ' محتاج مراجعة' : ' — كله مطابق للداتابيز') })
    );
    var tb = h('tbody');
    rows.forEach(function (r) {
      tb.appendChild(h('tr', { class: r.verified ? '' : 'red' },
        h('td', { style: 'white-space:nowrap;font-weight:700', text: r.type }),
        h('td', { dir: 'ltr', style: 'white-space:nowrap' }, h('span', { class: 'dz-code', text: r.table })),
        h('td', { dir: 'ltr', style: 'font-size:12px;max-width:300px', text: r.fields.join('، ') }),
        h('td', { style: 'white-space:nowrap', text: r.screen }),
        h('td', { style: 'max-width:260px', text: r.access }),
        h('td', { style: 'white-space:nowrap' }, r.rows >= 0 ? String(r.rows) : '—'),
        h('td', {}, r.verified ? h('span', { class: 'dz-b proof', text: 'مطابق' }) : h('span', { class: 'dz-b red', text: 'غير مطابق' }),
          !r.verified ? h('span', { class: 'dz-why', text: '● ' + (r.rows < 0 ? 'الجدول غير موجود في قاعدة البيانات' : 'حقل غير موجود: ' + r.missing.join('، ')) }) : null),
        h('td', { class: 'dz-mut', style: 'max-width:260px;font-size:12px', text: r.note || '' })
      ));
    });
    box.appendChild(f);
    box.appendChild(h('div', { class: 'dz-tbl' }, h('table', {}, h('thead', {}, h('tr', {}, ['نوع المعلومة', 'الجدول', 'الحقول', 'الشاشة', 'مين له حق يشوف', 'عدد الصفوف', 'الحالة', 'ملاحظة'].map(function (x) { return h('th', {}, x); }))), tb)));
  }

  // ---------------- الفحص ----------------
  function checkPanel(box) {
    var total = (S.checks || []).reduce(function (a, c) { return a + Math.max(0, c.count); }, 0);
    box.appendChild(h('div', { class: 'dz-card' }, h('h3', {}, 'طبقة الفحص'), h('div', { class: 'dz-mut' }, 'كل قاعدة تُقرأ من قاعدة البيانات الحقيقية. وهذه الصفوف ليست أخطاء برمجية — بل أمور تحتاج توثيقًا أو ربطًا.'), h('div', { style: 'margin-top:6px' }, h('b', { style: 'color:var(--bad)', text: total }), ' صف أحمر إجمالي')));
    (S.checks || []).forEach(function (c) {
      var card = h('div', { class: 'dz-card' + (c.count ? ' red' : '') },
        h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, h('h3', { style: 'margin:0;flex:1', text: c.name }), h('span', { class: 'dz-b ' + (c.count ? 'red' : 'done'), text: c.count < 0 ? 'خطأ في التنفيذ' : c.count + ' صف' })),
        h('div', { class: 'dz-mut', style: 'margin:4px 0 8px' }, 'الشرط: ' + c.cond + ' — الجدول: ' + c.tbl + ' — الحقل: ' + c.field + ' — السبب المعروض: «' + c.reason + '»'),
        c.error ? h('div', { class: 'dz-why', text: c.error }) : null,
        c.samples && c.samples.length ? h('div', { class: 'dz-list' }, c.samples.map(function (s) { return h('div', { class: 'it' }, h('span', { class: 'dz-code', text: s.ref }), ' — ' + s.label); })) : h('div', { class: 'dz-mut', text: 'لا صفوف' })
      );
      box.appendChild(card);
    });
  }

  // ---------------- نافذة تفاصيل القرار ----------------
  function openDec(code) {
    api('dec-log/one?code=' + encodeURIComponent(code)).then(function (d) { decModal(d); }).catch(function (e) { toast(e.message); });
  }
  function decModal(d) {
    var ov = h('div', { class: 'dz-ov', onclick: function (e) { if (e.target === ov) ov.remove(); } });
    var box = h('div', { class: 'dz-mod' });
    box.appendChild(h('button', { class: 'x', onclick: function () { ov.remove(); }, text: '✕' }));
    box.appendChild(h('h3', {}, h('span', { class: 'dz-code', text: d.code }), ' — ' + d.title));
    box.appendChild(h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:6px 0' }, statusBadge(d.status), h('span', { class: 'dz-b open', text: d.decider || '—' }), d.area ? h('span', { class: 'dz-b cancel', text: d.area }) : null));
    box.appendChild(h('div', { class: 'dz-grid' },
      cell('التاريخ', d.date), cell('المصدر', d.source + (d.msg ? ' — رسالة ' + d.msg : '')),
      cell('مكان الحفظ', d.storage), cell('مين له حق يشوف', 'المالك والأدمن'),
      cell('الأثر', d.impact || '—'), cell('الباتش', d.patch || '—')
    ));
    if (d.details) box.appendChild(h('div', { class: 'dz-card', style: 'white-space:pre-wrap' }, d.details));

    // التوثيق
    box.appendChild(h('h3', { style: 'margin:12px 0 4px' }, 'التوثيق (' + d.proofs.length + ')'));
    if (!d.proofs.length) box.appendChild(h('div', { class: 'dz-b red', text: 'ناقص — لا دليل مربوط بالقرار' }));
    var pl = h('div', { class: 'dz-list' });
    d.proofs.forEach(function (p) {
      var inner;
      if (p.kind === 'file') inner = h('a', { href: '/api/dec-proof/' + p.id, target: '_blank', rel: 'noopener' }, '📎 ' + (p.title || p.name) + ' (' + Math.round((p.size || 0) / 1024) + ' ك.ب)');
      else if (p.kind === 'link') inner = h('a', { href: p.url, target: '_blank', rel: 'noopener' }, '🔗 ' + p.title + ' — ' + p.url);
      else inner = h('div', {}, (p.kind === 'op' ? '🧾 ' : '📝 ') + p.title + (p.url ? ' — ' + p.url : '') + (p.note ? ' — ' + p.note : ''));
      pl.appendChild(h('div', { class: 'it' }, inner, h('div', { class: 'dz-mut', text: (p.by || '') + ' · ' + String(p.at || '').slice(0, 16).replace('T', ' ') })));
    });
    box.appendChild(pl);
    // إضافة دليل
    var kind = h('select', {}, [['link', 'لينك'], ['file', 'ملف / لقطة'], ['op', 'رقم عملية'], ['note', 'ملاحظة']].map(function (x) { return h('option', { value: x[0] }, x[1]); }));
    var pTitle = h('input', { placeholder: 'عنوان الدليل' });
    var pUrl = h('input', { placeholder: 'اللينك أو رقم العملية', dir: 'ltr' });
    var pFile = h('input', { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.docx,.xlsx' });
    var pNote = h('input', { placeholder: 'ملاحظة (اختياري)' });
    function syncKind() { pUrl.style.display = (kind.value === 'file' || kind.value === 'note') ? 'none' : ''; pFile.style.display = kind.value === 'file' ? '' : 'none'; }
    kind.onchange = syncKind;
    box.appendChild(h('div', { class: 'dz-form' },
      h('label', {}, 'إضافة توثيق', h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, kind, pTitle)),
      pUrl, pFile, pNote,
      h('div', {}, h('button', {
        class: 'dz-btn sm', onclick: function () {
          var body = { code: d.code, kind: kind.value, title: pTitle.value, url: pUrl.value, note: pNote.value };
          var go = function () {
            api('dec-log/proof', { method: 'POST', body: body }).then(function () { toast('التوثيق اتسجل'); ov.remove(); reload(); }).catch(function (e) { toast(e.message); });
          };
          if (kind.value === 'file') {
            var f = pFile.files && pFile.files[0]; if (!f) return toast('اختار ملف');
            var rd = new FileReader(); rd.onload = function () { body.filename = f.name; body.data = String(rd.result); go(); }; rd.readAsDataURL(f); return;
          }
          go();
        }
      }, 'حفظ التوثيق'))
    ));

    // المهام
    box.appendChild(h('h3', { style: 'margin:12px 0 4px' }, 'المهام المرتبطة (' + d.tasks.length + ')'));
    if (!d.tasks.length) box.appendChild(h('div', { class: 'dz-mut', text: 'لا مهام — وإن كان القرار يحتاج تنفيذًا فحوّله إلى مهمة.' }));
    var tl = h('div', { class: 'dz-list' });
    d.tasks.forEach(function (t) {
      tl.appendChild(h('div', { class: 'it' },
        h('span', { class: 'dz-code', text: t.code }), ' — ' + t.title,
        h('span', { class: 'dz-mut', text: ' · ' + (t.assignee || '') + ' · ' + (t.status || '') + (t.due ? ' · ' + t.due : '') }),
        t.proof_url ? h('a', { href: (window.dzSafeHref ? window.dzSafeHref(t.proof_url) : (/^https?:\/\//i.test(String(t.proof_url).trim()) ? String(t.proof_url).trim() : '')), target: '_blank', rel: 'noopener noreferrer', class: 'dz-mut', style: 'margin-inline-start:8px' }, 'توثيق المهمة') : h('span', { class: 'dz-why', style: 'margin-inline-start:8px', text: '● مهمة بدون توثيق' })
      ));
    });
    box.appendChild(tl);
    var tTitle = h('input', { placeholder: 'عنوان المهمة' }), tAsg = h('input', { placeholder: 'كود الموظف (EM-xxx)' }), tDue = h('input', { type: 'date', value: today() });
    box.appendChild(h('div', { class: 'dz-form' }, h('label', {}, 'تحويل القرار لمهمة', tTitle),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, tAsg, tDue),
      h('div', {}, h('button', {
        class: 'dz-btn sm ghost', onclick: function () {
          api('dec-log/task', { method: 'POST', body: { code: d.code, title: tTitle.value, assignee: tAsg.value, due: tDue.value } })
            .then(function (r) { toast('المهمة اتسجلت: ' + r.task); ov.remove(); reload(); }).catch(function (e) { toast(e.message); });
        }
      }, 'إنشاء مهمة مربوطة'))
    ));
    ov.appendChild(box); document.body.appendChild(ov);
  }
  function cell(k, v) { return h('div', { class: 'c' }, h('small', { text: k }), h('div', { text: v || '—' })); }

  function addDecModal() {
    var ov = h('div', { class: 'dz-ov', onclick: function (e) { if (e.target === ov) ov.remove(); } });
    var on = h('input', { type: 'date', value: today() }), ttl = h('textarea', { placeholder: 'نص القرار' }), imp = h('textarea', { placeholder: 'الأثر: ما الذي تغيّر في النظام أو الخطة' });
    var dec = h('select', {}, ['محمد', 'وكيل', 'فريق'].map(function (x) { return h('option', { value: x }, x); }));
    var st = h('select', {}, ['مفتوح', 'شغال عليه', 'اتنفذ', 'ملغي'].map(function (x) { return h('option', { value: x }, x); }));
    var src = h('input', { placeholder: 'المصدر (رقم رسالة تيليجرام / تقرير وكيل)' }), area = h('input', { placeholder: 'المجال (اختياري)' });
    var et = h('select', {}, [['قرار جديد', 'قرار جديد'], ['تعديل', 'تعديل على قرار موجود']].map(function (x) { return h('option', { value: x[0] }, x[1]); }));
    var pcode = h('input', { placeholder: 'DEC-155', dir: 'ltr' }), preason = h('textarea', { placeholder: 'سبب التعديل (إلزامي)' });
    var amendBox = h('div', {}, h('label', {}, 'رقم القرار الأصلي', pcode), h('label', {}, 'سبب التعديل', preason));
    function updType() { amendBox.style.display = et.value === 'تعديل' ? '' : 'none'; }
    et.addEventListener('change', updType);
    var box = h('div', { class: 'dz-mod' }, h('button', { class: 'x', onclick: function () { ov.remove(); }, text: '✕' }), h('h3', {}, 'قرار جديد'),
      h('div', { class: 'dz-form' }, h('label', {}, 'نوع الإدخال', et), h('label', {}, 'نص القرار', ttl), h('label', {}, 'الأثر', imp),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' }, h('label', {}, 'التاريخ', on), h('label', {}, 'مين قرر', dec), h('label', {}, 'الحالة', st)),
        h('label', {}, 'المصدر', src), h('label', {}, 'المجال', area), amendBox,
        h('div', {}, h('button', {
          class: 'dz-btn', onclick: function () {
            api('dec-log', { method: 'POST', body: { decided_on: on.value, title: ttl.value, impact: imp.value, decider: dec.value, status: st.value, source: src.value, area: area.value, entry_type: et.value, parent_code: pcode.value, amend_reason: preason.value } })
              .then(function (r) { toast('اتسجل: ' + r.code); ov.remove(); reload(); }).catch(function (e) { toast(e.message); });
          }
        }, 'حفظ القرار'))));
    updType(); ov.appendChild(box); document.body.appendChild(ov);
  }

  // ---------------- الشاشة ----------------
  function reload() {
    return Promise.all([api('dec-log'), api('info-map')]).then(function (r) {
      S.rows = r[0].rows; S.checks = r[0].checks; S.rules = r[0].rules; S.map = r[1].rows;
      if (r[1].checks) S.checks = r[1].checks;
      render();
    });
  }
  function render() {
    var host = document.getElementById('dz-dec-host'); if (!host) return;
    host.textContent = '';
    var red = (S.checks || []).reduce(function (a, c) { return a + Math.max(0, c.count); }, 0);
    var redDec = (S.rows || []).filter(function (r) { return r.flag; }).length;
    var redMap = (S.map || []).filter(function (r) { return !r.verified; }).length;
    host.appendChild(h('div', { class: 'dz-dec-h' }, h('h2', {}, 'القرارات والمعلومات'), h('span', { class: 'dz-mut', text: 'سجل قرارات بأرقام وحالات + توثيق من الشغل + خريطة معلومات من الداتابيز' })));
    host.appendChild(h('div', { class: 'dz-kpi' },
      h('div', { class: 'k' }, h('b', { text: (S.rows || []).length }), h('small', {}, 'قرار مسجل')),
      h('div', { class: 'k' }, h('b', { text: (S.rows || []).filter(function (r) { return r.status === 'اتنفذ'; }).length }), h('small', {}, 'اتنفذ')),
      h('div', { class: 'k' }, h('b', { text: (S.rows || []).filter(function (r) { return r.status === 'شغال عليه'; }).length }), h('small', {}, 'شغال عليه')),
      h('div', { class: 'k red' }, h('b', { text: red }), h('small', {}, 'كم أمرًا أحمر (كل القواعد)')),
      h('div', { class: 'k' + (redDec ? ' red' : '') }, h('b', { text: redDec }), h('small', {}, 'قرارات عليها علامة حمرا')),
      h('div', { class: 'k' + (redMap ? ' red' : '') }, h('b', { text: redMap }), h('small', {}, 'أنواع معلومات غير مطابقة'))
    ));
    host.appendChild(h('div', { class: 'dz-tabs' }, tabBtn('dec', 'سجل القرارات', (S.rows || []).length), tabBtn('map', 'خريطة المعلومات', (S.map || []).length), tabBtn('check', 'الفحص', red)));
    var box = h('div'); host.appendChild(box);
    if (S.tab === 'dec') decPanel(box); else if (S.tab === 'map') mapPanel(box); else checkPanel(box);
  }

  window.pageDecisions = function (main) {
    styleOnce();
    main.textContent = '';
    var host = h('div', { id: 'dz-dec-host' }, h('div', { class: 'dz-empty', text: 'يحمّل…' }));
    main.appendChild(host);
    return reload().catch(function (e) { host.textContent = ''; host.appendChild(h('div', { class: 'dz-card red' }, h('h3', {}, 'تعذّر تحميل الشاشة'), h('div', { class: 'dz-why', text: e.message }))); });
  };

  // ---------------- الأقسام ----------------
  window.pageDepts = function (main) {
    styleOnce();
    main.textContent = '';
    var host = h('div', {}, h('div', { class: 'dz-empty', text: 'يحمّل…' }));
    main.appendChild(host);
    return api('depts-overview').then(function (d) {
      host.textContent = '';
      host.appendChild(h('div', { class: 'dz-dec-h' }, h('h2', {}, 'الأقسام'), h('span', { class: 'dz-mut', text: 'أرقام حقيقية من الداتابيز: موظفين، بنود خطة، قرارات، ومهام مفتوحة' })));
      host.appendChild(h('div', { class: 'dz-kpi' },
        h('div', { class: 'k' }, h('b', { text: d.rows.length }), h('small', {}, 'قسم')),
        h('div', { class: 'k' }, h('b', { text: d.totals.staff }), h('small', {}, 'موظف')),
        h('div', { class: 'k' }, h('b', { text: d.totals.plan }), h('small', {}, 'بند خطة')),
        h('div', { class: 'k' }, h('b', { text: d.totals.decisions }), h('small', {}, 'قرار بمجال القسم')),
        h('div', { class: 'k' }, h('b', { text: d.totals.tasks }), h('small', {}, 'مهمة مفتوحة'))
      ));
      var grid = h('div', { class: 'dz-dept' });
      d.rows.forEach(function (r) {
        grid.appendChild(h('div', { class: 'card' },
          h('div', { style: 'display:flex;align-items:center;gap:8px;justify-content:space-between' }, h('h3', { style: 'margin:0', text: r.label }), h('span', { class: 'dz-b cancel', dir: 'ltr', text: r.key })),
          h('div', { style: 'display:flex;gap:16px;flex-wrap:wrap' },
            h('div', {}, h('div', { class: 'n', text: r.staff }), h('small', { class: 'dz-mut', text: 'موظف' })),
            h('div', {}, h('div', { class: 'n', text: r.plan }), h('small', { class: 'dz-mut', text: 'بند خطة' })),
            h('div', {}, h('div', { class: 'n', text: r.decisions }), h('small', { class: 'dz-mut', text: 'قرار' })),
            h('div', {}, h('div', { class: 'n', text: r.tasks }), h('small', { class: 'dz-mut', text: 'مهمة مفتوحة' }))
          ),
          h('div', {}, h('div', { class: 'dz-mut', style: 'display:flex;justify-content:space-between' }, h('span', {}, 'نسبة إنجاز بنود القسم'), h('span', {}, r.pct + '%')), h('div', { class: 'dz-bar' }, h('i', { style: 'width:' + Math.max(0, Math.min(100, r.pct)) + '%' }))),
          r.last_dec ? h('div', { class: 'dz-mut', style: 'margin-top:6px' }, 'آخر قرار: ' + r.last_dec) : h('div', { class: 'dz-mut', style: 'margin-top:6px' }, 'لا قرارات مسجلة للقسم'),
          h('div', { style: 'display:flex;gap:6px;margin-top:4px' }, h('a', { class: 'dz-btn ghost sm', href: '#/devdocs' }, 'خطط القسم'), h('a', { class: 'dz-btn ghost sm', href: '#/employees' }, 'الموظفين'))
        ));
      });
      if (!d.rows.length) {   // بند 231 (18 ديسمبر 2026): مفيش أقسام = رسالة، مش صفحة فيها أصفار وبس
        host.appendChild(h('div', { class: 'dz-empty' }, 'لا توجد بيانات بعد — الشاشة تعمل ولا يوجد أي سجل فيها حتى الآن. بمجرد تسجيل أول سجل سيظهر هنا فورًا.'));
        return;
      }
      host.appendChild(grid);
      // DEF-001 (٣١ ديسمبر ٢٠٢٦): «١٧ كيان من ٢٩ مالهمش شاشة» — الشاشة كانت بتعرض الأقسام التنظيمية بس،
      // والكيانات ماكانتش بتظهر خالص (لا اللي ليه شاشة ولا اللي مالوش). القسم ده بيعرض **كل** كيان من
      // meta (مش قايمة مكتوبة بالإيد) ومعاه حالته: لينك للشاشة لو موجودة، أو «بلا شاشة» بالنص.
      // DEF-001 (قرار main ٣١ ديسمبر): القسم مايختفيش لو حصل استثناء — بيقول إنه فشل ويعرض السبب.
      var _entBox = h('div', { class: 'dz-card', style: 'margin-top:12px' });
      host.appendChild(_entBox);
      try {
        var ENTS = (window.S && window.S.meta && window.S.meta.entities) || {};
        var navKeys = window.DZ_NAV_KEYS || [];
        var keys = Object.keys(ENTS);
        if (keys.length) {
          // كيانات ليها شاشة بمفتاح تاني أو بمسار مباشر — من غير الخريطة دي كانت بتظهر «بلا شاشة» وهي شغالة
        var SCREEN_AS = { parties: ['clients', 'suppliers'], tax_payments: ['tax'], partner_withdrawals: ['partner_withdrawals'] };
        var hasScr = function (k) { if (navKeys.indexOf(k) >= 0) return true; var al = SCREEN_AS[k] || []; for (var i = 0; i < al.length; i++) { if (al[i] === k || navKeys.indexOf(al[i]) >= 0) return true; } return false; };
        var withScr = keys.filter(hasScr);
          var box = h('div', { class: 'dz-card', style: 'margin-top:12px' },
            h('div', { class: 'dz-dec-h' }, h('h2', { style: 'font-size:16px;margin:0' }, 'كل الكيانات'),
              h('span', { class: 'dz-mut', text: keys.length + ' كيان · ' + withScr.length + ' ليه شاشة · ' + (keys.length - withScr.length) + ' بلا شاشة' })));
          var list = h('div', { class: 'dz-ent' });
          keys.sort().forEach(function (k) {
            var e = ENTS[k] || {}; var has = hasScr(k);
            list.appendChild(h('div', { class: 'row' },
              has ? h('a', { class: 'dz-btn ghost sm', href: '#/' + k }, (e.title || k))
                  : h('span', { class: 'dz-mut' }, (e.title || k) + ' — بلا شاشة'),
              h('span', { class: 'dz-b ' + (has ? 'ok' : 'cancel'), text: has ? 'شاشة' : 'بلا شاشة' })));
          });
          box.appendChild(list); _entBox.appendChild(box);
        } else {
          _entBox.appendChild(h('div', { class: 'dz-card red' }, h('h3', {}, 'كل الكيانات'),
            h('div', { class: 'dz-why', text: 'مفيش تعريف كيانات محمّل في الشاشة (meta.entities فاضي) — القسم مش قادر يعرض حاجة.' })));
        }
      } catch (e2) {
        _entBox.appendChild(h('div', { class: 'dz-card red' }, h('h3', {}, 'تعذّر عرض «كل الكيانات»'),
          h('div', { class: 'dz-why', text: String((e2 && e2.message) || e2) })));
      }
    }).catch(function (e) { host.textContent = ''; host.appendChild(h('div', { class: 'dz-card red' }, h('h3', {}, 'تعذّر تحميل الأقسام'), h('div', { class: 'dz-why', text: e.message }))); });
  };
})();
