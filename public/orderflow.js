// /public/orderflow.js — شاشة مسار الطلبات (ORDER-FLOW-2026-12-29)
// الهوك في app.js:  else if (k === 'orderflow' && window.DZ_ORDERFLOW) { await window.DZ_ORDERFLOW(main); return; }
// + NAV.push(['orderflow', 'مسار الطلبات']);
// الشاشة بتعتمد على طوابير السيرفر (/api/orderflow/queues) — كل دور بياخد طوابيره هو بس.
// ORDER-FLOW-NAV: البند بيتضاف من هنا مش من app.js — لو الملف ده مش محمّل (الفلاج مقفول)
// يبقى مفيش بند في القايمة أصلًا، ومفيش شاشة ميتة.
(function () {
  const add = () => { try { if (typeof NAV !== 'undefined' && !NAV.some((x) => x[0] === 'orderflow')) NAV.push(['orderflow', 'مسار الطلبات']); } catch (e) {} };
  if (typeof NAV !== 'undefined') add(); else document.addEventListener('DOMContentLoaded', add);
})();

window.DZ_ORDERFLOW = async function (main) {
  main.textContent = '';
  const me = (S.meta && S.meta.user) || {};
  const box = h('div', {});
  let queues = [];
  let active = '';
  // ORDER-FLOW-POOL (١ يناير ٢٠٢٧ — أمر محمد): قايمة مندوبي المبيعات كانت موجودة على السيرفر
  // (GET /api/orderflow/pool) والشاشة ما بتستدعيهاش خالص — فالتوزيع الوحيد كان «خده لنفسي».
  let salesPool = null, poolErr = null;

  main.append(
    h('h2', {}, 'مسار الطلبات'),
    h('p', { class: 'muted' }, 'الطلب بيمشي: مراجعة ← توزيع مبيعات ← مراجعة وثائق ← تسعير. كل دور بيشوف طابوره هو فقط.'),
    box
  );

  const tabsBox = h('div', { class: 'dz-acts', style: 'display:flex;gap:8px;flex-wrap:wrap;margin:0 0 10px' });
  const pane = h('div', {});
  box.append(tabsBox, pane);

  const originPick = {};   // UJ-ORDER-20: فلتر مصدر الطلب لكل طابور — بيقرا origin مش العمود الخام
  const reload = async () => {
    let d = null;
    try { d = await api('orderflow/queues'); } catch (e) { pane.replaceChildren(h('div', { class: 'err' }, tr(e.message))); return; }
    queues = (d && d.queues) || [];
    // حساب طرف (عميل/مالك/وكيل/سواق/مزود خدمة): طابوره الشخصي
    try {
      const mine = await api('orderflow/my-queue');
      if (mine && mine.kind && ['staff', 'none'].indexOf(mine.kind) < 0) {
        pane.replaceChildren(partyPane(mine));
        tabsBox.replaceChildren(h('span', { class: 'badge' }, (mine.kind_ar || '') + ' — ' + (mine.party || '')));
        return;
      }
    } catch (e) { /* حساب ستاف: مفيش طابور طرف */ }
    // قايمة المبيعات: مرة واحدة، وقبل رسم طابور التوزيع عشان الاختيار يبقى جاهز
    if (queues.some((q) => q.key === 'sales') && salesPool === null) {
      try { const d = await api('orderflow/pool'); salesPool = (d && d.pool) || []; }
      catch (e) { salesPool = []; poolErr = tr(e.message); }
    }
    drawTabs();
  };

  const drawTabs = () => {
    if (!active && queues.length) active = queues[0].key;
    tabsBox.replaceChildren(...queues.map((q) => h('button', {
      class: 'btn sm' + (q.key === active ? ' gold' : ' ghost'),
      onclick: () => { active = q.key; drawTabs(); }
    }, q.title + ' (' + q.count + ')')));
    const q = queues.find((x) => x.key === active);
    if (!q) { pane.replaceChildren(h('div', { class: 'panel muted' }, 'مفيش طابور متاح لحسابك.')); return; }
    pane.replaceChildren(drawQueue(q));
  };

  function docsBadge(state, by, at) {
    const color = state === 'معتمد' ? '#C6EFCE' : state === 'مرفوض' ? '#F4CCCC' : state === 'مستني' ? '#FFE699' : '#F2F2F2';
    return h('span', { class: 'badge', style: 'background:' + color + ';color:#1f2a44;display:inline-block;min-width:64px;text-align:center;padding:2px 8px;white-space:nowrap', title: (by ? ('راجعها: ' + by + ' — ' + (at || '')) : '') }, state || '—');
  }

  function rowActions(r, q) {
    const acts = h('div', { class: 'actions' });
    if (q.key === 'sales') {
      // (أ) التوزيع على مندوب تاني — من orderflow/pool. لو القايمة فاضية، السبب مكتوب مش قايمة ساكتة.
      const pool = salesPool || [];
      const sel = h('select', { 'aria-label': 'مندوب التوزيع', style: 'max-width:210px' },
        h('option', { value: '' }, pool.length ? '— اختار مندوب —' : 'مفيش مندوبين متاحين للتوزيع'));
      pool.forEach((x) => sel.append(h('option', { value: String(x.code || '') }, String(x.name || x.code || ''))));
      const go = h('button', { class: 'btn gold sm', disabled: pool.length ? null : true }, 'وزّع');
      go.onclick = async () => {
        if (!sel.value) { toast('اختار مندوب الأول', true); return; }
        const nm = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : sel.value;
        try { await api('orderflow/assign/' + encodeURIComponent(r.code), { method: 'POST', body: { to: sel.value } }); toast(trf('الطلب اتوزّع على {n}', { n: nm })); await reload(); }
        catch (e) { toast(tr(e.message), true); }
      };
      acts.append(sel, go);
      if (!pool.length) acts.append(h('span', { class: 'muted', style: 'font-size:12px' }, poolErr ? trf('مفيش مندوبين متاحين للتوزيع — {e}', { e: poolErr }) : 'مفيش مندوبين متاحين للتوزيع (مفيش موظف مبيعات نشط في قايمة الموظفين)'));
      // (ب) «خده لنفسي» — ٤٠٠ «حسابك مش مربوط بموظف مبيعات» بتتشرح، مش بتترمي خام
      acts.append(h('button', {
        class: 'btn ghost sm', onclick: async () => {
          try { await api('orderflow/assign/' + encodeURIComponent(r.code), { method: 'POST', body: {} }); toast('الطلب بقى عليك'); await reload(); }
          catch (e) {
            const msg = String((e && e.message) || '');
            toast(/مش مربوط بموظف مبيعات/.test(msg)
              ? 'حسابك مش مربوط بموظف مبيعات — اطلب من الإدارة تربطه، أو وزّع الطلب على مندوب من القايمة اللي جنب الزرار'
              : tr(msg), true);
          }
        }
      }, 'خده لنفسي'));
      // (ج) سجل الأحداث — قراءة بس، الأحدث الأول
      acts.append(h('button', { class: 'btn ghost sm', onclick: () => showEvents(r) }, 'سجل الأحداث'));
    }
    if (q.key === 'docs') {
      acts.append(
        h('button', { class: 'btn gold sm', onclick: () => docsAct(r, 'approve') }, 'اعتماد الوثائق'),
        h('button', {
          class: 'btn ghost sm', onclick: async () => {
            const why = await askText('سبب رفض الوثائق (العميل بيشوفه):', '', { required: true });
            if (!why) return; await docsAct(r, 'reject', why);
          }
        }, 'رفض'));
    }
    if (q.key === 'pricing') {
      const price = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'سعر العميل', style: 'width:110px', 'aria-label': 'سعر العميل' });
      const reason = h('input', { type: 'text', placeholder: 'سبب التسعير', style: 'width:150px', 'aria-label': 'سبب التسعير' });
      acts.append(price, reason, h('button', {
        class: 'btn gold sm', onclick: async () => {
          const v = arDigits(price.value).replace(/[^\d.]/g, '');
          if (!(Number(v) > 0)) { toast('اكتب سعر أكبر من صفر', true); return; }
          if (String(reason.value || '').trim().length < 5) { toast('اكتب سبب التسعير (٥ حروف على الأقل)', true); return; }
          try { await api('orderflow/price/' + encodeURIComponent(r.code), { method: 'POST', body: { price: Number(v), reason: reason.value.trim() } }); toast('تم تسعير الطلب'); await reload(); }
          catch (e) { toast(tr(e.message), true); }
        }
      }, 'سعّر'));
    }
    if (q.key === 'review') {
      acts.append(h('a', { class: 'btn ghost sm', href: '#/approvals' }, 'افتح المراجعة'));
    }
    return acts;
  }

  // سجل أحداث الطلب (GET /api/orderflow/events/<code>) — عرض بس، مرتّب بالأحدث
  async function showEvents(r) {
    let rows = [];
    try { rows = await api('orderflow/events/' + encodeURIComponent(r.code)); }
    catch (e) { toast(tr(e.message), true); return; }
    const list = (Array.isArray(rows) ? rows : (rows && rows.rows) || []).slice().reverse();
    const body = h('div', { style: 'max-height:60vh;overflow:auto' },
      list.length ? list.map((x) => h('div', { style: 'padding:7px 0;border-bottom:1px solid var(--line,#eee);font-size:13px' },
        h('b', {}, String(x.kind || '')),
        h('span', { class: 'muted' }, ' · ' + String(x.at || '').slice(0, 16) + (x.actor ? ' · ' + x.actor : '') + (x.queue_to ? ' · ← ' + x.queue_to : '') + (x.note ? ' · ' + x.note : ''))))
        : h('div', { class: 'muted' }, 'مفيش أحداث مسجّلة على الطلب ده.'));
    if (typeof modal === 'function') modal(trf('سجل أحداث الطلب {c}', { c: r.code }), body);
    else toast('مفيش نافذة لعرض السجل', true);
  }

  async function truckAct(code, kind) {
    try {
      if (kind === 'accept') { await api('orderflow/truck-accept/' + encodeURIComponent(code), { method: 'POST', body: {} }); toast('الشاحنة اتقبلت'); }
      else {
        const why = await askText('سبب رفض الشاحنة:', '', { required: true }); if (!why) return;
        await api('orderflow/truck-reject/' + encodeURIComponent(code), { method: 'POST', body: { reason: why } }); toast('الشاحنة اترفضت');
      }
      await reload();
    } catch (e) { toast(tr(e.message), true); }
  }

  async function docsAct(r, decision, reason) {
    try { await api('orderflow/docs-review/' + encodeURIComponent(r.code), { method: 'POST', body: { decision: decision, reason: reason } }); toast(decision === 'approve' ? 'الوثائق اتاعتمدت — الطلب راح طابور التسعير' : 'الوثائق اترفضت'); await reload(); }
    catch (e) { toast(tr(e.message), true); }
  }

  function drawQueue(q) {
    if (q.key === 'trucks') {
      const rows = q.rows.map((t) => h('tr', {},
        h('td', {}, t.plate || t.code),
        h('td', {}, t.type || '—'),
        h('td', {}, t.supplier || '—'),
        h('td', {}, t.state || '—'),
        h('td', {}, (t.issues && t.issues.length) ? t.issues.join(' · ') : '—'),
        h('td', {}, t.reviewed_by ? (t.reviewed_by + ' — ' + (t.reviewed_at || '')) : '—'),
        h('td', {}, h('div', { class: 'actions' },
          h('button', { class: 'btn gold sm', onclick: () => truckAct(t.code, 'accept') }, 'قبول'),
          h('button', { class: 'btn ghost sm', onclick: () => truckAct(t.code, 'reject') }, 'رفض')))));
      return h('div', { class: 'card' },
        h('h3', { style: 'margin:0 0 8px' }, q.title + ' (' + q.count + ')'),
        q.rows.length
          ? h('table', { class: 'tbl' },
              h('thead', {}, h('tr', {}, ['الشاحنة', 'النوع', 'المالك', 'الحالة', 'الناقص', 'راجعها', ''].map((x) => h('th', {}, x)))),
              h('tbody', {}, rows))
          : h('p', { class: 'muted' }, 'الطابور فاضي.'));
    }
    // UJ-ORDER-20: الفلتر على originOf (requester_role ← source ← غير محدد)، مش على عمود فاضي
    const pick = originPick[q.key] || '';
    const shown = pick ? q.rows.filter((r) => String((r.origin && r.origin.key) || 'unknown') === pick) : q.rows;
    const originSel = h('select', {
      style: 'max-width:170px;margin:0 0 8px', onchange: (e) => { originPick[q.key] = e.target.value; drawTabs(); }
    }, [['', 'كل المصادر'], ['agent', 'وكيل'], ['owner', 'مالك'], ['client', 'عميل'], ['ops', 'تشغيل'], ['unknown', 'غير محدد']]
      .map(([v, t]) => h('option', { value: v, selected: v === pick ? true : null }, t)));
    const rows = shown.map((r) => h('tr', {},
      h('td', {}, h('a', { href: '#/offers/' + encodeURIComponent(r.code) }, r.code),
        (r.origin && r.origin.key !== 'ops') ? h('span', { class: 'badge', style: 'background:#EEF1F8;color:#5A6B7F;margin-inline-start:6px' }, r.origin.label) : null),
      h('td', {}, r.client_name || r.client || '—'),
      h('td', {}, r.route || '—'),
      h('td', {}, r.status || '—'),
      h('td', {}, docsBadge(r.docs_state, r.docs_reviewed_by, r.docs_reviewed_at)),
      h('td', {}, r.sales_name || '—'),
      h('td', {}, rowActions(r, q))));
    return h('div', { class: 'card' },
      h('h3', { style: 'margin:0 0 8px' }, q.title + ' (' + (pick ? shown.length + ' / ' + q.count : q.count) + ')'),
      originSel,
      shown.length
        ? h('table', { class: 'tbl' },
            h('thead', {}, h('tr', {}, ['الطلب', 'العميل', 'المسار', 'الحالة', 'الوثائق', 'مسؤول المبيعات', 'إجراء'].map((x) => h('th', {}, x)))),
            h('tbody', {}, rows))
        : h('p', { class: 'muted' }, pick ? 'مفيش طلبات بالمصدر ده.' : 'الطابور فاضي.'));
  }

  function partyPane(mine) {
    return h('div', { class: 'card' },
      h('h3', {}, 'طابوري — ' + (mine.kind_ar || mine.kind)),
      (mine.rows && mine.rows.length)
        ? h('table', { class: 'tbl' },
          h('thead', {}, h('tr', {}, ['الكود', 'التفاصيل', 'الحالة', 'التاريخ'].map((x) => h('th', {}, x)))),
          h('tbody', {}, mine.rows.map((r) => h('tr', {},
            h('td', {}, r.code || '—'), h('td', {}, r.label || '—'), h('td', {}, r.status || '—'), h('td', {}, r.date || '—')))))
        : h('p', { class: 'muted' }, mine.why || 'مفيش شغل في طابورك دلوقتي.'));
  }

  await reload();
};
