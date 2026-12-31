'use strict';
// workflow.js (واجهة) — شاشة «سير العمل»: كل بند وحالته من الدليل.
// قراءة فقط من dev_plan وdev_plan_proof. الحالة من الدليل: إثبات معتمد = مقفول بدليل · إثبات بانتظار المراجعة = مستني مراجعة · غير كده = مفتوح.
// كل البنود بتتعرض، والتحميل على دفعات (١٠٠ صف في المرة) عشان الصفحة تفضل سريعة.
// ممنوع تعرض أي تفاصيل عن طريقة تشغيل الوكيل: البند والدليل وبس.
(function () {
  const PAGE = 100;
  const ST = {
    closed: { t: 'مقفول بدليل', c: '#0b6b5b', b: '#e2f4ef' },
    waiting: { t: 'مستني مراجعة', c: '#8a5300', b: '#fff3dc' },
    open: { t: 'مفتوح', c: '#4b5563', b: '#edf1f5' },
  };
  // قالب ترجمة: المفتاح فيه {} والجزء المتغير بيتحط مكانه (نفس كتالوج i18n-en.js)
  const T = (k, ...v) => { let out = String(tr(k)), i = 0; return out.replace(/\{\d*\}/g, () => (v[i++] == null ? '' : v[i - 1])); };
  const badge = (t, c, b) => h('span', { style: 'display:inline-block;padding:2px 9px;border-radius:10px;font-size:12px;font-weight:600;color:' + c + ';background:' + b + ';white-space:nowrap' }, t);
  const fmtD = (s) => { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? String(s).slice(0, 16) : d.toLocaleString('sv-SE', { timeZone: 'Africa/Cairo' }).slice(0, 16); };

  async function proofModal(item) {
    let d;
    try { d = await api('workflow/' + item.id + '/proofs'); } catch (e) { (e && e.cancelled) || toast(tr(e.message), true); return; }
    const rows = (d.rows || []).map((f) => h('div', { class: 'card', style: 'padding:8px;margin:6px 0' },
      h('div', {}, f.kind === 'link'
        ? h('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, '🔗 ' + (f.title || f.url))
        : h('a', { href: '/api/workflow/proof/' + f.id, target: '_blank', rel: 'noopener' }, '📎 ' + (f.title || f.name))),
      h('div', { class: 'muted', style: 'font-size:.85em' }, f.review_status + (f.review_by ? ' · ' + f.review_by : '') + ' · ' + (f.at || '').slice(0, 10))));
    modal(T('دليل {}: {}', item.code, item.title), h('div', {}, rows.length ? rows : h('p', { class: 'muted' }, 'مفيش دليل مسجل للبند ده.')), [], 760);
  }

  async function pageWorkflow(main) {
    const st = { filter: 'all', q: '', rows: [], offset: 0, matched: 0, next: null, busy: false, counts: {} };
    const err = h('div', { class: 'err' });
    const counter = h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:8px 0' });
    const tbody = h('tbody', {});
    const foot = h('div', { style: 'display:flex;gap:8px;align-items:center;margin-top:10px;flex-wrap:wrap' });
    const chipBar = h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap;align-items:center' });
    const qIn = h('input', { type: 'search', placeholder: 'ابحث بالرقم أو اسم البند', 'aria-label': 'بحث', style: 'min-width:240px' });
    qIn.oninput = () => { st.q = qIn.value.trim(); clearTimeout(qIn._t); qIn._t = setTimeout(() => load(true), 250); };

    const CHIPS = [['nodoc', 'بلا دليل'], ['waiting', 'بانتظار مراجعة'], ['closed', 'مقفول بدليل'], ['blocking', 'بيمنع الإطلاق'], ['all', 'الكل']];
    const setChips = () => chipBar.replaceChildren(...CHIPS.map(([k, t]) => h('button', { class: 'btn sm' + (st.filter === k ? ' gold' : ' ghost'), onclick: () => { if (st.filter !== k) { st.filter = k; setChips(); load(true); } } }, t)), h('span', { style: 'flex:1' }), qIn);

    const proofCell = (r) => {
      if (!r.has_proof) return h('span', { style: 'color:#8a1c14;font-weight:600' }, 'بلا دليل');
      const lp = r.last_proof || {};
      const isLink = lp.kind === 'link';
      const label = (isLink ? '🔗 ' : '📎 ') + (lp.title || lp.name || lp.url || '');
      return h('div', { style: 'max-width:100%' },
        h('a', { href: isLink ? lp.url : '/api/workflow/proof/' + lp.id, target: '_blank', rel: 'noopener', style: 'display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, label),
        h('small', { class: 'muted', style: 'display:block;font-size:11px;line-height:1.4' }, lp.review_status || ''),
        r.proofs.n > 1 ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); proofModal(r); }, style: 'display:inline-block;font-size:11px;margin-top:1px' }, T('كل الأدلة ({})', r.proofs.n)) : null);
    };

    const WRAP = 'white-space:normal;overflow-wrap:anywhere';
    const rowEl = (r) => h('tr', {},
      h('td', { dir: 'ltr', style: 'white-space:nowrap;font-variant-numeric:tabular-nums;font-size:12px' }, r.code),
      h('td', { style: WRAP }, h('div', {}, r.title), r.gate_label ? h('small', { class: 'muted' }, T('بوابة: {}', tr(r.gate_label))) : null),
      h('td', { style: 'white-space:normal' }, badge(ST[r.status].t, ST[r.status].c, ST[r.status].b)),
      h('td', { style: WRAP }, h('div', {}, r.owner || '—'), r.owner_kind && r.owner_kind !== '—' ? h('small', { class: 'muted' }, r.owner_kind) : null),
      h('td', { dir: 'ltr', style: 'white-space:nowrap;font-size:12px' }, fmtD(r.updated_at)),
      h('td', { style: WRAP }, proofCell(r)));

    const setCounters = () => {
      const c = st.counts || {};
      counter.replaceChildren(
        badge(T('إجمالي {}', c.total || 0), '#1f3b4d', '#e8eef3'),
        badge(T('بدليل {}', c.with_proof || 0), '#0b6b5b', '#e2f4ef'),
        badge(T('بلا دليل {}', c.no_proof || 0), '#8a1c14', '#fdecea'),
        badge(T('بانتظار مراجعة {}', c.waiting || 0), '#8a5300', '#fff3dc'),
        badge(T('مقفول بدليل {}', c.closed || 0), '#0b6b5b', '#e2f4ef'),
        badge(T('بيمنع الإطلاق {}', c.blocking || 0), '#8a1c14', '#fdecea'));
    };

    async function load(reset) {
      if (st.busy) return;
      st.busy = true; err.textContent = '';
      if (reset) { st.rows = []; st.offset = 0; st.next = null; tbody.replaceChildren(h('tr', {}, h('td', { colspan: 6, class: 'muted' }, 'بيتحمل…'))); }
      try {
        const d = await api('workflow?filter=' + encodeURIComponent(st.filter) + '&limit=' + PAGE + '&offset=' + st.offset + (st.q ? '&q=' + encodeURIComponent(st.q) : ''));
        st.counts = d.counts || {}; st.matched = d.matched || 0; st.next = d.next_offset;
        st.rows = st.rows.concat(d.rows || []);
        st.offset = st.offset + (d.rows || []).length;
        tbody.replaceChildren(...(st.rows.length ? st.rows.map(rowEl) : [h('tr', {}, h('td', { colspan: 6, class: 'muted' }, 'مفيش بنود بالفلتر ده.'))]));
        setCounters();
        foot.replaceChildren(
          h('span', { class: 'muted' }, T('المعروض {} من {} بند', st.rows.length, st.matched)),
          st.next != null ? h('button', { class: 'btn sm', onclick: () => load(false) }, 'عرض المزيد') : null);
      } catch (e) { err.textContent = tr(e.message || 'تعذر التحميل'); }
      finally { st.busy = false; }
    }

    main.replaceChildren(
      h('div', { class: 'head' }, h('h2', {}, 'سير العمل'),
        h('span', { class: 'sp' }),
        h('button', { class: 'btn ghost sm', onclick: () => load(true) }, 'تحديث')),
      h('p', { class: 'muted', style: 'margin:0 0 6px' }, 'كل بنود الخطة، وحالة كل بند من الدليل: إثبات معتمد = مقفول بدليل · إثبات بانتظار المراجعة = مستني مراجعة · مفيش إثبات = بلا دليل. والبنود اللي بتمنع الإطلاق هي بنود بوابات الإطلاق اللي لسه مش مقفولة بدليل.'),
      counter,
      h('div', { class: 'panel', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:8px 0' }, chipBar),
      err,
      h('div', { class: 'panel' }, h('div', { class: 'tbl' }, h('table', { style: 'width:100%;table-layout:fixed' },
        h('colgroup', {}, [['96px', 'الرقم'], [null, 'البند'], ['110px', 'الحالة'], ['168px', 'المسؤول'], ['142px', 'آخر تحديث'], ['252px', 'التوثيق']].map(([w, t]) => h('col', w ? { style: 'width:' + w } : {}))),
        h('thead', {}, h('tr', {}, ['الرقم', 'البند', 'الحالة', 'المسؤول', 'آخر تحديث', 'التوثيق'].map((x) => h('th', {}, x)))),
        tbody)), foot));
    setChips();
    await load(true);
  }

  window.pageWorkflow = pageWorkflow;
})();
