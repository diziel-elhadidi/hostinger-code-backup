/* contractplans.js — شاشات «خطط النقل المتعاقد عليها» (٢٦٥٧ · ٢٦٥٨ · ٢٦٥٩ · ٢٦٦٠ · ٢٦٦١ · ٢٦٦٢ · ٢٦٦٤)
   ملف مستقل زي plan.js: كل الشاشات هنا، والهوك في app.js بس (portalRoute · portalNav · راوتر الستاف · NAV).
   المواصفة: docs/contractplans-screens.md (فرع instinct/client-transport-plan-1228).
   الـAPI: العميل /api/portal/contract-plans · ديزل /api/contract-plans (serve / serveStaff في contractplans.js).

   قاعدة محمد الحاكمة (282016341 + قرار ٢٨ ديسمبر): شاشة العميل ما بتعرضش سعر العربية ولا التأمين ولا
   تليفون السواق ولا هامش ديزل ولا عمولته — ومفيش خانة سعر على مستوى الطلب (السعر من الخطة بس).
   كل الأرقام لاتينية والتاريخ dd/mm/yyyy. لغة واحدة على الشاشة. */
(function () {
  'use strict';

  const num = (v, d) => (v == null || v === '' || isNaN(Number(v))) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: 2 });
  const dmy = (v) => { const t = String(v == null ? '' : v).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return '—'; const a = t.split('-'); return a[2] + '/' + a[1] + '/' + a[0]; };
  const money = (v, cur) => v == null ? '—' : num(v) + ' ' + (cur || 'EGP');
  const today = () => { const d = new Date(); const z = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()); };

  const STATE_BG = { 'مسودة': '#EDEDED', 'معتمدة': '#BDD7EE', 'شغالة': '#C6EFCE', 'مقفلة': '#D9D2E9', 'ملغاة': '#F4CCCC' };
  const badge = (st) => h('span', { class: 'badge', style: 'background:' + (STATE_BG[st] || '#EDEDED') }, st || '—');
  const pausedBadge = () => h('span', { class: 'badge', style: 'background:#FFF2CC;color:#7f6000' }, 'موقوفة مؤقتًا');
  const fld = (label, node, hint) => h('div', { class: 'field' }, h('label', {}, label), node, hint ? h('div', { class: 'muted', style: 'font-size:12px' }, hint) : null);
  const sel = (opts, val, allowEmpty) => {
    const s = h('select', {});
    if (allowEmpty) s.append(h('option', { value: '' }, '— اختار —'));
    (opts || []).forEach((o) => s.append(h('option', { value: o, selected: String(o) === String(val) ? 'selected' : null }, o)));
    return s;
  };
  const stat = (l, v) => h('div', { class: 'panel', style: 'padding:10px 12px;min-width:120px' },
    h('div', { class: 'muted', style: 'font-size:12px' }, l), h('b', { dir: 'ltr' }, v));

  // ============================================================
  // العميل
  // ============================================================
  const C = 'portal/contract-plans';

  function clientForm(lists, after) {
    const L = lists || {};
    const nm = h('input', { maxlength: 80, placeholder: 'اسم الخطة (اختياري)' });
    const from = h('input', { maxlength: 120, placeholder: 'مكان التحميل' });
    const to = h('input', { maxlength: 120, placeholder: 'مكان التفريغ' });
    const truck = h('input', { maxlength: 60, placeholder: 'نوع العربية' });
    const qty = h('input', { inputmode: 'decimal', placeholder: 'الكمية الإجمالية' });
    const qtyUnit = sel(L.units, (L.units || [])[0]);
    const price = h('input', { inputmode: 'decimal', placeholder: 'السعر المتفق عليه' });
    const priceUnit = sel(L.units, (L.units || [])[0]);
    const cur = h('input', { value: 'EGP', maxlength: 6, dir: 'ltr' });
    // CLIENT-CONTRACTOR-NOT-CREATABLE (٢٩ ديسمبر ٢٠٢٦): العميل كان بيكتب كود مقاول مش موجود عنده،
    //   ومفيش طريقة يعمل مقاول. بقى: قايمة من السيرفر + «+ مقاول جديد» (اسم وتليفون) بيتعمل ويختار لوحده.
    const contractor = h('select', { class: 'inp' });
    const contrName = h('input', { maxlength: 120, placeholder: 'اسم المقاول الجديد' });
    const contrPhone = h('input', { maxlength: 20, placeholder: 'تليفون المقاول (اختياري)', dir: 'ltr' });
    const contrBox = h('div', { class: 'grid', style: 'display:none;margin-top:6px' }, fld('الاسم', contrName), fld('التليفون', contrPhone));
    const contrMsg = h('div', { class: 'muted', style: 'margin-top:4px' });
    const fillContractors = (list, pick) => {
      contractor.replaceChildren(h('option', { value: '' }, '— اختار المقاول —'));
      for (const c of (list || [])) contractor.append(h('option', { value: c.code }, c.name + ' · ' + c.code));
      if (pick) contractor.value = pick;
    };
    const loadContractors = async () => { try { const r = await api(C + '/contractors'); fillContractors((r && r.contractors) || []); } catch (e) { contrMsg.textContent = e.message; } };
    const addContrBtn = h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { contrBox.style.display = ''; contrName.focus(); } }, '+ مقاول جديد');
    const saveContrBtn = h('button', { type: 'button', class: 'btn sm gold', style: 'display:none', onclick: async () => {
      contrMsg.textContent = '';
      try {
        const r = await api(C + '/contractors', { method: 'POST', body: { name: contrName.value, phone: contrPhone.value } });
        await loadContractors(); contractor.value = (r && r.code) || contractor.value;
        contrBox.style.display = 'none'; contrName.value = ''; contrPhone.value = '';
        contrMsg.textContent = r && r.existing ? 'المقاول ده موجود على حسابك واتختار.' : 'المقاول اتضاف واتختار — ديزل بتراجعه.';
      } catch (e) { contrMsg.textContent = e.message; }
    } }, 'أضف المقاول');
    addContrBtn.addEventListener('click', () => { saveContrBtn.style.display = ''; });
    loadContractors();
    const start = h('input', { type: 'date' });
    const end = h('input', { type: 'date' });
    const cargo = h('input', { maxlength: 120, placeholder: 'البضاعة (اختياري)' });
    // CLIENT-CONTRACTOR-NOT-CREATABLE: السيرفر بيطلب نوع الكيان على الخطة، والفورم ماكانش بيبعته أصلًا
    const entKind = h('select', { class: 'inp' }, h('option', { value: '' }, '— اختار —'), h('option', { value: 'مصنع' }, 'مصنع'), h('option', { value: 'مزرعة' }, 'مزرعة'), h('option', { value: 'غير ذلك' }, 'غير ذلك'));
    const entName = h('input', { maxlength: 120, placeholder: 'اسم الكيان (اختياري)' });
    const notes = h('textarea', { rows: 2, maxlength: 400, placeholder: 'ملاحظات (اختياري)' });

    const rowsBox = h('tbody', {});
    const sumLine = h('div', { class: 'muted', style: 'margin-top:6px' });
    const err = h('div', { class: 'err' });
    const rows = [];

    // قاعدة الحسبة الواحدة (قرار محمد ٣:٣٨ م): الشاشة مابتحسبش قيمة خطة ولا نسبة — قيمة الخطة بترجع من
    // السيرفر (total_value)، ومطابقة الجدول بقيمة الخطة بيرفضها الموديول برسالته هو.
    const redraw = () => {
      rowsBox.replaceChildren();
      rows.forEach((r, i) => {
        const d = h('input', { type: 'date', value: r.due_date || '' });
        const a = h('input', { inputmode: 'decimal', value: r.amount == null ? '' : r.amount });
        const m = sel(L.methods, r.method);
        const n = h('input', { maxlength: 80, value: r.note || '', placeholder: 'ملاحظة' });
        d.oninput = () => { r.due_date = d.value; };
        a.oninput = () => { r.amount = a.value; live(); };
        m.onchange = () => { r.method = m.value; };
        n.oninput = () => { r.note = n.value; };
        rowsBox.append(h('tr', {},
          h('td', {}, d), h('td', {}, a), h('td', {}, m), h('td', {}, n),
          h('td', {}, h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { rows.splice(i, 1); redraw(); } }, 'حذف'))));
      });
      live();
    };
    const sumRows = () => Math.round(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0) * 100) / 100;
    const live = () => {
      sumLine.textContent = 'مجموع الجدول: ' + money(sumRows(), cur.value) + ' — السيرفر بيقارنه بقيمة الخطة ويرفض لو مش متساوي';
      sumLine.style.color = '';
    };
    qty.oninput = live; price.oninput = live; cur.oninput = live;

    const addRow = h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { rows.push({ due_date: today(), amount: '', method: (L.methods || [])[0] || '', note: '' }); redraw(); } }, 'أضف موعد سداد');
    rows.push({ due_date: today(), amount: '', method: (L.methods || [])[0] || '', note: '' });

    const save = h('button', { type: 'button', class: 'btn gold' }, 'احفظ الخطة');
    save.onclick = async () => {
      err.textContent = ''; save.disabled = true;
      try {
        const body = {
          name: nm.value, from_place: from.value, to_place: to.value, cargo: cargo.value,
          truck_type: truck.value, total_qty: qty.value, qty_unit: qtyUnit.value,
          agreed_price: price.value, price_unit: priceUnit.value, cur: cur.value || 'EGP',
          contractor: contractor.value, start_date: start.value || null, end_date: end.value || null,
          entity_kind: entKind.value || null, entity_name: entName.value || null,
          notes: notes.value,
          schedule: rows.map((r) => ({ due_date: r.due_date, amount: r.amount, method: r.method, note: r.note })),
        };
        await api(C, { method: 'POST', body });
        closeModal(); toast('الخطة اتسجلت مسودة — محتاجة اعتماد ديزل قبل التشغيل');
        if (after) after();
      } catch (e) { save.disabled = false; err.textContent = e.message; }
    };

    redraw();
    modal('خطة نقل جديدة', h('div', {},
      h('div', { class: 'grid' },
        fld('اسم الخطة', nm), fld('نوع العربية', truck),
        fld('من', from), fld('إلى', to),
        fld('الكمية الإجمالية', qty), fld('الوحدة', qtyUnit),
        fld('السعر المتفق عليه', price), fld('وحدة السعر', priceUnit),
        fld('المقاول', h('div', {}, contractor, h('div', { style: 'margin-top:4px' }, addContrBtn, saveContrBtn), contrBox, contrMsg)), fld('العملة', cur),
        fld('البداية', start), fld('النهاية', end),
        fld('البضاعة', cargo), fld('نوع الكيان', entKind), fld('اسم الكيان', entName)),
      fld('ملاحظات', notes),
      h('h4', { style: 'margin-top:12px' }, 'جدول السداد'),
      h('div', { class: 'tbl' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'التاريخ'), h('th', {}, 'المبلغ'), h('th', {}, 'الطريقة'), h('th', {}, 'ملاحظة'), h('th', {}, ''))),
        rowsBox)),
      h('div', { style: 'margin-top:6px' }, addRow), sumLine, err),
      [save, h('button', { type: 'button', class: 'btn ghost', onclick: closeModal }, 'رجوع')], 760);
  }

  async function clientList() {
    let d = null;
    try { d = await api(C); } catch (e) { return h('div', { class: 'err' }, e.message); }
    const plans = (d && d.plans) || [], lists = (d && d.lists) || {};
    const flt = sel(lists.status, '', true);
    const body = h('div', {});
    const head = h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, 'خطط النقل المتعاقد عليها'), h('span', { class: 'sp' }),
      h('button', { type: 'button', class: 'btn gold', onclick: () => clientForm(lists, draw) }, 'خطة جديدة'));
    const box = h('div', {});

    async function draw() {
      box.replaceChildren(h('div', { class: 'panel muted' }, 'جاري التحميل…'));
      const st = flt.value;
      const shown = st ? plans.filter((p) => p.status === st) : plans;
      if (!shown.length) { box.replaceChildren(h('div', { class: 'panel muted' }, st ? 'مفيش خطط بالحالة دي.' : 'مفيش خطط نقل لسه — اعمل خطة جديدة')); return; }
      const meters = await Promise.all(shown.slice(0, 40).map((p) => api(C + '/' + p.id + '/meter').catch(() => null)));
      box.replaceChildren(...shown.map((p, i) => {
        const m = meters[i];
        const moved = m ? num(m.moved) : '—', tot = m ? num(m.total_qty) : num(p.total_qty);
        return h('div', { class: 'panel', style: 'padding:10px 12px;cursor:pointer', onclick: () => { location.hash = '#/contract-plans/' + p.id; } },
          h('div', { class: 'ship-h' }, h('b', {}, (p.name || (p.from_place + ' ← ' + p.to_place))), badge(p.status), p.paused ? pausedBadge() : null),
          h('div', { class: 'muted' }, [p.from_place + ' ← ' + p.to_place, p.truck_type, num(p.total_qty) + ' ' + (p.qty_unit || ''),
            money(p.agreed_price, p.cur) + ' / ' + (p.qty_unit || ''), 'القيمة: ' + money(p.total_value, p.cur)].filter(Boolean).join(' • ')),
          h('div', { class: 'muted' }, ['اتنقل ' + moved + ' من ' + tot + ' ' + (p.qty_unit || ''),
            p.start_date ? dmy(p.start_date) : '', p.end_date ? dmy(p.end_date) : '', 'إصدار ' + (p.version || 1)].filter(Boolean).join(' • ')));
      }));
    }
    flt.onchange = draw;
    body.append(head, h('div', { style: 'margin:6px 0 10px;display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, h('span', { class: 'muted' }, 'الحالة'), flt), box);
    draw();
    return body;
  }

  async function clientDetail(id) {
    const box = h('div', {}, h('div', { class: 'panel muted' }, 'جاري التحميل…'));
    const head = h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, 'خطة نقل'), h('span', { class: 'sp' }),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => { location.hash = '#/contract-plans'; } }, 'رجوع'));
    try {
      const [p, m, pay, vs] = await Promise.all([
        api(C + '/' + id), api(C + '/' + id + '/meter').catch(() => null),
        api(C + '/' + id + '/payments').catch(() => null), api(C + '/' + id + '/versions').catch(() => null),
      ]);
      const sch = p.schedule || [];
      const rows = sch.map((s) => h('tr', {},
        h('td', {}, num(s.seq)), h('td', {}, dmy(s.due_date)), h('td', {}, money(s.amount, p.cur)),
        h('td', {}, s.method || '—'), h('td', {}, s.state || '—'), h('td', {}, money(s.paid, p.cur))));
      const versions = ((vs && vs.versions) || []).map((v) => h('tr', {},
        h('td', {}, 'إصدار ' + (v.version || '—')), h('td', {}, v.reason || '—'), h('td', {}, dmy(v.at || v.created_at))));
      box.replaceChildren(
        h('div', { class: 'panel', style: 'padding:10px 12px' },
          h('div', { class: 'ship-h' }, h('b', {}, p.name || (p.from_place + ' ← ' + p.to_place)), badge(p.status), p.paused ? pausedBadge() : null,
            h('span', { class: 'muted' }, 'إصدار ' + (p.version || 1))),
          h('div', { class: 'muted' }, [p.from_place + ' ← ' + p.to_place, p.truck_type, p.cargo || '',
            num(p.total_qty) + ' ' + (p.qty_unit || ''), money(p.agreed_price, p.cur) + ' / ' + (p.price_unit || p.qty_unit || ''),
            'القيمة: ' + money(p.total_value, p.cur), dmy(p.start_date) + ' ← ' + dmy(p.end_date)].filter(Boolean).join(' • ')),
          m ? h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' },
            stat('الإجمالي', num(m.total_qty) + ' ' + (m.qty_unit || '')), stat('الملتزم بيه', num(m.committed)),
            stat('اتنقل', num(m.moved)), stat('المتبقي', num(m.remaining)), stat('النسبة', num(m.pct, 1) + '%')) : null),
        h('h4', { style: 'margin-top:14px' }, 'جدول السداد'),
        sch.length ? h('div', { class: 'tbl' }, h('table', {},
          h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'الموعد'), h('th', {}, 'المبلغ'), h('th', {}, 'الطريقة'), h('th', {}, 'الحالة'), h('th', {}, 'المدفوع'))),
          h('tbody', {}, rows))) : h('div', { class: 'panel muted' }, 'مفيش مواعيد سداد على الخطة دي.'),
        pay ? h('div', { class: 'muted', style: 'margin-top:6px' }, ['المتسدد: ' + money(pay.paid_total, p.cur), 'المتبقي: ' + money(pay.outstanding, p.cur)].join(' • ')) : null,
        h('h4', { style: 'margin-top:14px' }, 'الإصدارات'),
        versions.length ? h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'الإصدار'), h('th', {}, 'سبب التعديل'), h('th', {}, 'التاريخ'))), h('tbody', {}, versions)))
          : h('div', { class: 'panel muted' }, 'مفيش إصدارات قديمة — دي أول نسخة.'),
        h('p', { class: 'muted', style: 'margin-top:12px' }, 'الاعتماد والتشغيل والتعديل من ديزل. أي تعديل بيرجّع الخطة مسودة وتستنى اعتماد جديد.'));
    } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message)); }
    return h('div', {}, head, box);
  }

  async function pageContractPlans(seg, act) {
    const box = h('div', {}, h('div', { class: 'panel muted' }, 'جاري التحميل…'));
    portalShell('contract-plans', box);
    const body = seg === 'new' ? await (async () => { let L = {}; try { L = (await api(C + '/lists')) || {}; } catch (e) { return h('div', { class: 'err' }, e.message); } clientForm(L, () => { location.hash = '#/contract-plans'; }); return null; })()
      : (seg && /^\d+$/.test(seg)) ? await clientDetail(seg) : await clientList();
    box.replaceChildren(body || h('div', {}));
  }

  // ============================================================
  // ديزل (ستاف)
  // ============================================================
  const S = 'contract-plans';

  async function staffList(main) {
    let d = null;
    try { d = await api(S); } catch (e) { main.append(h('div', { class: 'err' }, e.message)); return; }
    const plans = (d && d.plans) || [];
    const fSt = sel(['مسودة', 'معتمدة', 'شغالة', 'مقفلة', 'ملغاة'], '', true);
    const fPaused = sel(['موقوفة', 'شغالة'], '', true);
    const tbl = h('tbody', {});
    const draw = () => {
      tbl.replaceChildren();
      const shown = plans.filter((p) => (!fSt.value || p.status === fSt.value) && (!fPaused.value || (fPaused.value === 'موقوفة' ? p.paused : !p.paused)));
      if (!shown.length) { tbl.append(h('tr', {}, h('td', { colspan: 7, class: 'muted' }, 'مفيش خطط مطابقة.'))); return; }
      shown.forEach((p) => tbl.append(h('tr', { style: 'cursor:pointer', onclick: () => { location.hash = '#/contractplans/' + p.id; } },
        h('td', { dir: 'ltr' }, p.party_code || '—'), h('td', {}, p.name || '—'),
        h('td', {}, num(p.total_qty) + ' ' + (p.qty_unit || '')), h('td', {}, money(p.total_value, p.cur)),
        h('td', {}, badge(p.status), p.paused ? pausedBadge() : null), h('td', {}, 'إصدار ' + (p.version || 1)),
        h('td', {}, dmy(p.start_date) + ' ← ' + dmy(p.end_date)))));
    };
    fSt.onchange = draw; fPaused.onchange = draw; draw();
    main.append(
      h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, 'خطط النقل المتعاقد عليها')),
      h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 10px' }, h('span', { class: 'muted' }, 'الحالة'), fSt, h('span', { class: 'muted' }, 'الإيقاف'), fPaused),
      h('div', { class: 'tbl' }, h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'الطرف'), h('th', {}, 'الاسم'), h('th', {}, 'الكمية'), h('th', {}, 'القيمة'), h('th', {}, 'الحالة'), h('th', {}, 'الإصدار'), h('th', {}, 'المدة'))), tbl)));
  }

  async function staffDetail(main, id) {
    const box = h('div', {}, h('div', { class: 'panel muted' }, 'جاري التحميل…'));
    const err = h('div', { class: 'err' });
    const draw = async () => {
      let p = null;
      try { p = await api(S + '/' + id); } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
      const sch = p.schedule || [];
      const paid = Number(p.paid_total) || 0;   // من الـAPI (view.paid_total) — مفيش جمع في الشاشة
      const tv = Number(p.total_value) || 0;
      const ck = [
        ['مقاول موجود ونوعه متحدد', !!p.contractor],
        ['جدول سداد فيه مواعيد وطرق (المطابقة مع قيمة الخطة بيفحصها السيرفر عند الاعتماد)', sch.length > 0],
        ['بداية ونهاية موجودين', !!p.start_date && !!p.end_date],
      ];
      const schRows = sch.map((s) => h('tr', {},
        h('td', {}, num(s.seq)), h('td', {}, dmy(s.due_date)), h('td', {}, money(s.amount, p.cur)),
        h('td', {}, s.method || '—'), h('td', {}, s.state || '—'), h('td', {}, money(s.paid, p.cur))));

      const act = async (path, body, ok) => {
        err.textContent = '';
        try { const r = await api(S + '/' + id + '/' + path, { method: 'POST', body: body || {} }); if (ok) toast(ok); await draw(); return r; }
        catch (e) { err.textContent = e.message; return null; }
      };

      // --- تعديل بإصدار ---
      const rvName = h('input', { value: p.name || '', maxlength: 80 });
      const rvFrom = h('input', { value: p.from_place || '', maxlength: 120 });
      const rvTo = h('input', { value: p.to_place || '', maxlength: 120 });
      const rvTruck = h('input', { value: p.truck_type || '', maxlength: 60 });
      const rvQty = h('input', { value: p.total_qty, inputmode: 'decimal' });
      const rvUnit = sel(['نقلة', 'طن'], p.qty_unit);
      const rvPrice = h('input', { value: p.agreed_price, inputmode: 'decimal' });
      const rvPUnit = sel(['نقلة', 'طن'], p.price_unit);
      const rvCur = h('input', { value: p.cur || 'EGP', maxlength: 6, dir: 'ltr' });
      const rvContr = h('input', { value: p.contractor || '', maxlength: 60, dir: 'ltr' });
      const rvStart = h('input', { type: 'date', value: (p.start_date || '').slice(0, 10) });
      const rvEnd = h('input', { type: 'date', value: (p.end_date || '').slice(0, 10) });
      const rvCargo = h('input', { value: p.cargo || '', maxlength: 120 });
      const rvNotes = h('textarea', { rows: 2, maxlength: 400 });
      rvNotes.value = p.notes || '';
      const rvReason = h('input', { maxlength: 200, placeholder: 'سبب التعديل (5 حروف على الأقل)' });
      const rvSchBox = h('tbody', {});
      const rvRows = sch.map((s) => ({ due_date: s.due_date, amount: s.amount, method: s.method, note: s.note || '' }));
      const rvSum = h('div', { class: 'muted', style: 'margin-top:6px' });
      const rvLive = () => {
        // قاعدة الحسبة الواحدة: مفيش ضرب كمية × سعر هنا — قيمة الخطة بترجع من السيرفر
        const sr = Math.round(rvRows.reduce((a, r) => a + (Number(r.amount) || 0), 0) * 100) / 100;
        rvSum.textContent = 'مجموع الجدول: ' + money(sr, rvCur.value) + ' — السيرفر بيقارنه بقيمة الخطة بعد التعديل';
      };
      const rvDraw = () => {
        rvSchBox.replaceChildren();
        rvRows.forEach((r, i) => {
          const d = h('input', { type: 'date', value: (r.due_date || '').slice(0, 10) }); d.oninput = () => { r.due_date = d.value; };
          const a = h('input', { inputmode: 'decimal', value: r.amount }); a.oninput = () => { r.amount = a.value; rvLive(); };
          const m = sel((p.methods || ['نقدي', 'تحويل بنكي', 'شيك']), r.method); m.onchange = () => { r.method = m.value; };
          rvSchBox.append(h('tr', {}, h('td', {}, d), h('td', {}, a), h('td', {}, m), h('td', {}, h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { rvRows.splice(i, 1); rvDraw(); } }, 'حذف'))));
        });
        rvLive();
      };
      rvQty.oninput = rvLive; rvPrice.oninput = rvLive; rvCur.oninput = rvLive; rvDraw();

      // --- توليد طلبات ---
      const gQty = h('input', { inputmode: 'decimal', value: p.total_qty, placeholder: 'الكمية للطلب الواحد' });
      const gCount = h('input', { inputmode: 'numeric', value: 1 });
      const gDate = h('input', { type: 'date', value: today() });
      const gPrev = h('div', { class: 'muted', style: 'margin-top:6px' });
      let gRemain = null;   // المتبقي من الـAPI — مش حساب محلي
      const gLive = () => {
        // قاعدة الحسبة الواحدة: الشاشة مابتحسبش إجمالي التوليد ولا المتبقي بعده — المتبقي من GET /:id/meter
        // والسيرفر بيرفض التوليد فوق الكمية برسالته.
        gPrev.textContent = (gRemain == null ? 'المتبقي على الخطة بيحسبه السيرفر عند التنفيذ' : 'المتبقي على الخطة: ' + num(gRemain) + ' ' + (p.qty_unit || '')) + ' · السعر المتفق: ' + money(p.agreed_price, p.cur) + ' — الإجمالي بيرجعه السيرفر بعد التوليد';
      };
      gQty.oninput = gLive; gCount.oninput = gLive; gLive();

      // --- إيقاف ---
      const pReason = h('input', { maxlength: 200, placeholder: 'سبب الإيقاف (3 حروف على الأقل)' });

      box.replaceChildren(
        h('div', { class: 'panel', style: 'padding:10px 12px' },
          h('div', { class: 'ship-h' }, h('b', {}, p.name || ('#' + p.id)), badge(p.status), p.paused ? pausedBadge() : null, h('span', { class: 'muted' }, 'إصدار ' + (p.version || 1))),
          h('div', { class: 'muted' }, ['الطرف ' + (p.party_code || '—'), p.from_place + ' ← ' + p.to_place, p.truck_type, p.cargo || '',
            num(p.total_qty) + ' ' + (p.qty_unit || ''), money(p.agreed_price, p.cur) + ' / ' + (p.price_unit || ''),
            'القيمة: ' + money(p.total_value, p.cur), dmy(p.start_date) + ' ← ' + dmy(p.end_date)].filter(Boolean).join(' • ')),
          h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:10px' },
            stat('القيمة', money(p.total_value, p.cur)), stat('المتسدد', money(paid, p.cur)), stat('المتبقي', money(Math.round((tv - paid) * 100) / 100, p.cur)))),

        h('h4', { style: 'margin-top:14px' }, 'مراجعة واعتماد'),
        h('div', { class: 'panel' }, ck.map(([l, okv]) => h('div', { class: 'asst-chk' + (okv ? '' : ' warn'), style: 'margin-bottom:4px' }, h('span', {}, (okv ? '✓ ' : '✗ ') + l))),
          h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin-top:8px' },
            p.status === 'مسودة' ? h('button', { type: 'button', class: 'btn gold', onclick: () => act('approve', {}, 'الخطة معتمدة — جاهزة للتشغيل') }, 'اعتماد') : null,
            p.status === 'معتمدة' ? h('button', { type: 'button', class: 'btn gold', onclick: () => act('start', {}, 'الخطة شغالة — التوليد اتفتح') }, 'تشغيل') : null)),

        h('h4', { style: 'margin-top:14px' }, 'توليد طلبات'),
        h('div', { class: 'panel' },
          h('div', { class: 'grid' }, fld('الكمية للطلب الواحد (' + (p.qty_unit || '') + ')', gQty), fld('عدد الطلبات', gCount), fld('تاريخ الطلبات', gDate)),
          gPrev,
          h('div', { style: 'margin-top:8px' }, h('button', { type: 'button', class: 'btn gold', onclick: async () => {
            const r = await act('generate', { qty: gQty.value, count: gCount.value, date: gDate.value }, 'اتولدت الطلبات');
            if (r) { const n = Array.isArray(r.orders) ? r.orders.length : (r.count || gCount.value); toast('اتولد ' + n + ' طلب على الخطة بسعر ' + money(p.agreed_price, p.cur)); }
          } }, 'ولّد الطلبات')),
          h('div', { class: 'muted', style: 'font-size:12px;margin-top:6px' }, 'السعر من الخطة المتفق عليها — الشاشة مالهاش خانة سعر، وأي سعر يتبعت بيرفض الطلب.')),

        h('h4', { style: 'margin-top:14px' }, 'تعديل بإصدار'),
        h('div', { class: 'panel' },
          h('div', { class: 'grid' },
            fld('الاسم', rvName), fld('نوع العربية', rvTruck), fld('من', rvFrom), fld('إلى', rvTo),
            fld('الكمية', rvQty), fld('الوحدة', rvUnit), fld('السعر', rvPrice), fld('وحدة السعر', rvPUnit),
            fld('العملة', rvCur), fld('المقاول', rvContr), fld('البداية', rvStart), fld('النهاية', rvEnd), fld('البضاعة', rvCargo)),
          fld('ملاحظات', rvNotes),
          h('h4', { style: 'margin-top:10px' }, 'جدول السداد'),
          h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'الموعد'), h('th', {}, 'المبلغ'), h('th', {}, 'الطريقة'), h('th', {}, ''))), rvSchBox)),
          h('div', { style: 'margin-top:6px' }, h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { rvRows.push({ due_date: today(), amount: '', method: (p.methods || ['نقدي'])[0], note: '' }); rvDraw(); } }, 'أضف موعد')),
          rvSum,
          fld('سبب التعديل', rvReason),
          h('div', { class: 'muted', style: 'margin:6px 0;font-size:12px' }, 'هيتحفظ إصدار جديد، والخطة هترجع مسودة تستنى اعتماد. الطلبات المتولدة قبل كده بتفضل بسعرها وإصدارها.'),
          h('button', { type: 'button', class: 'btn gold', onclick: async () => {
            await act('revise', {
              name: rvName.value, from_place: rvFrom.value, to_place: rvTo.value, cargo: rvCargo.value,
              truck_type: rvTruck.value, total_qty: rvQty.value, qty_unit: rvUnit.value,
              agreed_price: rvPrice.value, price_unit: rvPUnit.value, cur: rvCur.value,
              contractor: rvContr.value, start_date: rvStart.value || null, end_date: rvEnd.value || null,
              notes: rvNotes.value, reason: rvReason.value,
              schedule: rvRows.map((r) => ({ due_date: r.due_date, amount: r.amount, method: r.method, note: r.note })),
            }, 'اتحفظ إصدار جديد — الخطة رجعت مسودة');
          } }, 'احفظ التعديل')),

        h('h4', { style: 'margin-top:14px' }, 'إيقاف / استئناف'),
        h('div', { class: 'panel' },
          p.paused
            ? h('div', {}, h('div', { class: 'muted' }, 'الخطة موقوفة مؤقتًا' + (p.pause_reason ? ' — ' + p.pause_reason : '')),
              h('button', { type: 'button', class: 'btn gold', style: 'margin-top:8px', onclick: () => act('resume', {}, 'الخطة رجعت للتوليد') }, 'استئناف'))
            : h('div', {}, fld('سبب الإيقاف', pReason),
              h('div', { class: 'muted', style: 'font-size:12px;margin:6px 0' }, 'التوليد بيقف. الكمية والجدول الزمني والطلبات المتولدة والمدفوع ما بيتأثروش.'),
              h('button', { type: 'button', class: 'btn ghost', onclick: () => act('pause', { reason: pReason.value }, 'الخطة اتوقفت مؤقتًا') }, 'إيقاف مؤقت'))),

        h('h4', { style: 'margin-top:14px' }, 'مطابقة السداد'),
        h('div', { class: 'panel' },
          sch.length ? h('div', { class: 'tbl' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'الموعد'), h('th', {}, 'المبلغ'), h('th', {}, 'الطريقة'), h('th', {}, 'الحالة'), h('th', {}, 'المدفوع'))), h('tbody', {}, schRows)))
            : h('div', { class: 'muted' }, 'مفيش جدول سداد على الخطة.'),
          h('div', { class: 'muted', style: 'margin-top:6px' }, ['القيمة: ' + money(p.total_value, p.cur), 'المتسدد: ' + money(paid, p.cur), 'المتبقي: ' + money(Math.round((tv - paid) * 100) / 100, p.cur)].join(' • '))),
        err);
    };
    main.append(h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, 'خطة نقل'), h('span', { class: 'sp' }),
      h('button', { type: 'button', class: 'btn ghost', onclick: () => { location.hash = '#/contractplans'; } }, 'رجوع')), box);
    await draw();
  }

  async function pageContractPlansStaff(main, id) {
    if (id && /^\d+$/.test(id)) return staffDetail(main, id);
    return staffList(main);
  }

  window.pageContractPlans = pageContractPlans;
  window.pageContractPlansStaff = pageContractPlansStaff;
})();
