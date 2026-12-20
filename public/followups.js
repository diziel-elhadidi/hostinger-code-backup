'use strict';
// شاشة المتابعات — بتتحمّل عند فتح #/followups (السيرفر بيرجّعها من /followups.js).
// الصلاحيات: نفس شاشات التشغيل — القراءة والكتابة محسوبة في السيرفر، والشاشة تخفي أزرار التعديل لو غير مسموح.
// بتستخدم نفس أدوات الواجهة (h / api / toast / modal / pageErr / fmtDate) من app.js.
(function () {
  if (window.pageFollowups) return;
  const ST_BG = { 'مفتوح': '#BDD7EE', 'مستني رد': '#FFE699', 'متعطل': '#F8CBAD', 'مقفول': '#C6EFCE' };
  const ST_DARK = { 'مفتوح': '#123', 'مستني رد': '#5a3d00', 'متعطل': '#7a1c12', 'مقفول': '#124d22' };
  const FLT = { status: '', party: '', q: '' };
  const p2 = (n) => (n < 10 ? '0' + n : '' + n);
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); };
  const fmtWhen = (v) => { if (!v) return ''; const t = String(v); if (t.length > 10 && t[10] === 'T') return fmtDate(t.slice(0, 10)) + ' · ' + t.slice(11, 16); return fmtDate(t); };
  const badge = (st) => h('span', { class: 'badge', style: 'background:' + (ST_BG[st] || '#eee') + ';color:' + (ST_DARK[st] || '#333') }, st || '—');

  function rowEdit(r, after) {
    const f = {};
    const field = (k, label, o) => {
      o = o || {};
      const el = o.area ? h('textarea', { rows: 3, value: r[k] || '' })
        : o.select ? h('select', {}, o.select.map((x) => h('option', { value: x, selected: (r[k] || o.def) === x }, x)))
        : h('input', { type: o.type || 'text', value: r[k] || '', dir: o.ltr ? 'ltr' : null, placeholder: o.ph || '' });
      f[k] = el;
      return h('div', { class: 'field' }, h('label', {}, label), el);
    };
    const body = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:0 14px' },
      field('title', 'البند *', { ph: 'ما يحتاج متابعة' }),
      field('party', 'الجهة', { ph: 'جوجل / أوراكل / مكتب محاماة…' }),
      field('owner', 'المسؤول', { ph: 'مين بيتابع' }),
      field('status', 'الحالة', { select: ['مفتوح', 'مستني رد', 'متعطل', 'مقفول'], def: 'مفتوح' }),
      field('due_date', 'تاريخ الاستحقاق', { type: 'date' }),
      field('last_action', 'آخر إجراء', { ph: 'آخر خطوة اتعملت' }),
      field('last_action_at', 'وقت آخر إجراء', { type: 'datetime-local', ltr: true }),
      field('next_step', 'الخطوة الجاية', { ph: 'الذي بعده' }),
      h('div', { style: 'grid-column:1/-1' }, field('evidence', 'الإثبات / المرجع', { area: true, ph: 'رقم قضية، رقم بلاغ، إيميل، لينك…' })));
    //     آخر إجراء محفوظ كنص حر، وinput datetime-local يحتاج yyyy-mm-ddThh:mm
    if (r.last_action_at && String(r.last_action_at).length > 16) f.last_action_at.value = String(r.last_action_at).slice(0, 16);
    const err = h('div', { class: 'err' });
    const save = async () => {
      const b = { id: r.id || 0, title: f.title.value.trim(), party: f.party.value.trim(), owner: f.owner.value.trim(), status: f.status.value, due_date: f.due_date.value || '', last_action: f.last_action.value.trim(), last_action_at: f.last_action_at.value || '', next_step: f.next_step.value.trim(), evidence: f.evidence.value.trim() };
      if (!b.title) { err.textContent = 'اكتب اسم البند'; return; }
      try { await api('followups', { method: 'POST', body: b }); closeModal(); toast('تم الحفظ'); after(); }
      catch (e) { err.textContent = (e && e.message) || 'ماحصلش الحفظ'; }
    };
    modal(r.id ? 'تعديل متابعة' : 'متابعة جديدة', h('div', {}, body, err), [h('button', { class: 'btn', onclick: save }, 'حفظ')], 720);
  }

  async function pageFollowups(main) {
    main.replaceChildren(h('p', { class: 'muted' }, 'جاري التحميل…'));
    let d;
    try { d = await api('followups'); } catch (e) { pageErr(main, e, () => pageFollowups(main)); return; }
    const can = d.can || {};   // الصلاحيات من السيرفر
    const ed = !!can.update;
    const all = d.rows || [];
    const today = d.today || todayISO();
    const statuses = d.statuses || ['مفتوح', 'مستني رد', 'متعطل', 'مقفول'];
    const parties = d.parties || [];
    const isLate = (r) => !!r.due_date && r.status !== 'مقفول' && r.due_date < today;
    const reload = () => pageFollowups(main);
    //     مربع البحث يبقى موجودًا بين الرسمات حتى لا تفقد الكتابة التركيز
    const srch = h('input', { type: 'search', placeholder: 'بحث في البند أو الجهة أو الإثبات', value: FLT.q, style: 'width:300px;flex:0 0 auto', oninput: (e) => { FLT.q = e.target.value; paint(); } });

    function paint() {
      const rows = all.filter((r) => (!FLT.status || r.status === FLT.status) && (!FLT.party || r.party === FLT.party) && (!FLT.q || (r.title + ' ' + r.party + ' ' + r.owner + ' ' + r.next_step + ' ' + r.evidence + ' ' + r.last_action).toLowerCase().includes(FLT.q.toLowerCase())));
      const lateN = all.filter(isLate).length;
      const counts = h('div', { class: 'chips', style: 'margin:0 0 12px' },
        h('span', { class: 'chip' }, h('small', {}, 'مفتوح'), all.filter((r) => r.status !== 'مقفول').length),
        h('span', { class: 'chip' }, h('small', {}, 'مستني رد'), all.filter((r) => r.status === 'مستني رد').length),
        h('span', { class: 'chip' }, h('small', {}, 'متعطل'), all.filter((r) => r.status === 'متعطل').length),
        h('span', { class: 'chip' }, h('small', {}, 'مقفول'), all.filter((r) => r.status === 'مقفول').length),
        h('span', { class: 'chip', style: lateN ? 'border-color:#b3261e;color:#b3261e' : '' }, h('small', {}, 'فات ميعاده'), lateN));
      const sel = (val, opts, onch) => h('select', { onchange: (e) => { onch(e.target.value); paint(); } }, opts.map((x) => h('option', { value: x[0], selected: val === x[0] }, x[1])));
      const filters = h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px' },
        sel(FLT.status, [['', 'كل الحالات']].concat(statuses.map((s) => [s, s])), (v) => { FLT.status = v; }),
        sel(FLT.party, [['', 'كل الجهات']].concat(parties.map((s) => [s, s])), (v) => { FLT.party = v; }),
        srch,
        h('span', { class: 'muted', style: 'margin-inline-start:auto' }, rows.length + ' من ' + all.length));
      const head = ['البند', 'الجهة', 'المسؤول', 'آخر إجراء', 'الخطوة الجاية', 'الاستحقاق', 'الحالة', 'الإثبات', ''];
      const table = h('div', { class: 'tbl' }, h('table', {},
        h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))),
        h('tbody', {}, rows.length ? rows.map((r) => h('tr', { style: r.status === 'مقفول' ? 'opacity:.62' : null },
          h('td', {}, h('b', {}, r.title), r.created_at ? h('div', { class: 'muted', style: 'font-size:11px' }, 'أضيفت ' + fmtDate(String(r.created_at).slice(0, 10))) : null),
          h('td', {}, r.party || '—'),
          h('td', {}, r.owner || '—'),
          h('td', {}, r.last_action || '—', r.last_action_at ? h('div', { class: 'muted', style: 'font-size:11px;white-space:nowrap' }, fmtWhen(r.last_action_at)) : null),
          h('td', {}, r.next_step || '—'),
          h('td', { style: 'white-space:nowrap' + (isLate(r) ? ';color:#b3261e;font-weight:700' : '') }, r.due_date ? fmtDate(r.due_date) + (isLate(r) ? ' ⚠' : '') : '—'),
          h('td', {}, ed ? h('select', { style: 'font-size:12px;padding:2px 4px', onchange: async (e) => { const v = e.target.value; try { await api('followups/status/' + r.id, { method: 'POST', body: { status: v } }); toast('اتغيرت الحالة إلى ' + v); reload(); } catch (er) { toast((er && er.message) || 'ماحصلش التغيير', true); reload(); } } }, statuses.map((s) => h('option', { value: s, selected: r.status === s }, s))) : badge(r.status)),
          h('td', { class: 'muted', title: r.evidence || '', style: 'max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;direction:ltr;text-align:start' }, r.evidence || '—'),
          h('td', {}, ed ? h('button', { class: 'btn ghost sm', onclick: () => rowEdit(r, reload) }, 'تعديل') : ''))) :
          h('tr', {}, h('td', { colspan: 9, class: 'muted', style: 'padding:18px;text-align:center' }, all.length ? 'لا صفوف بهذا الفلتر' : 'لا متابعات مسجلة بعد')))));
      main.replaceChildren(
        h('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px' },
          h('h2', { style: 'margin:0;font-size:20px' }, 'متابعات'),
          h('span', { class: 'muted', style: 'font-size:12.5px' }, 'كل ما ينتظر ردًا أو إجراءً — دون أن تتذكر'),
          h('span', { style: 'flex:1' }),
          can.create ? h('button', { class: 'btn', onclick: () => rowEdit({}, reload) }, '+ متابعة جديدة') : null),
        counts, filters, table);
    }
    paint();
  }

  window.pageFollowups = pageFollowups;
})();
