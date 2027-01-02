/* plan.js — UJ-PLAN: شاشة «خطط النقل» في تطبيق العميل.
   ملف مستقل (زي reqquote.js): كل الشغل هنا، وهوك في app.js بس (portalRoute + portalNav).
   بيعتمد على دوال app.js العامة: h, api, toast, tr, askConfirm, modal, closeModal, fmtNum, fmtDate, icon, IC, PORTAL, portalShell. */
(function () {
  'use strict';

  const FREQ_ICON = { 'مرة واحدة': '•', 'كل أسبوع': '↻', 'كل أسبوعين': '↻', 'كل شهر': '↻' };

  // قاعدة محمد (2026-12-20): أرقام لاتينية 0-9 في كل الجداول والكروت، وتاريخ dd/mm/yyyy مش أمريكي.
  // مش بنستخدم fmtNum/fmtDate بتوع app.js لأنهم بيطلّعوا أرقام عربي-هندي وشهر بالاسم.
  const num = (v, d) => (v == null || v === '' || isNaN(Number(v))) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: 2 });
  const dmy = (v) => { const t = String(v == null ? '' : v).slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return '—'; const a = t.split('-'); return a[2] + '/' + a[1] + '/' + a[0]; };
  function money(v, cur) { return v == null ? '—' : num(v) + ' ' + (cur || 'EGP'); }

  function pageTransportPlans() {
    const box = h('div', {});
    const state = { lists: null, pricingTrucks: null, templates: [], plans: [], analysis: [], alerts: [] };

    const fld = (label, node, hint) => h('div', { class: 'field' }, h('label', {}, label), node, hint ? h('div', { class: 'muted', style: 'font-size:12px' }, hint) : null);
    const sel = (opts, val, allowEmpty) => {
      const s = h('select', {});
      if (allowEmpty) s.append(h('option', { value: '' }, '— اختار —'));
      (opts || []).forEach((o) => s.append(h('option', { value: o, selected: o === val ? 'selected' : null }, o)));
      return s;
    };

    // ---------- نموذج الإنشاء / التعديل ----------
    function form(plan, after) {
      const p = plan || {};
      const L = state.lists || {};
      const nm = h('input', { value: p.name || '', maxlength: 80, placeholder: 'مثال: سيراميك العاشر ← الإسكندرية' });
      const from = h('input', { value: p.from_place || '', maxlength: 120, placeholder: 'مكان التحميل' });
      const to = h('input', { value: p.to_place || '', maxlength: 120, placeholder: 'مكان التسليم' });
      const ctype = sel(L.cargo_types, p.cargo_type, true);
      const cargo = h('input', { value: p.cargo || '', maxlength: 120, placeholder: 'البضاعة (اختياري)' });
      // CLIENT-TRANSPORT-PLAN-PRICING (٢ يناير ٢٠٢٧): القايمة كانت L.truck_types، والتسعير بيدوّر على
      //   الاسم الحرفي في factors[truck].options (pricing.js:637) — قايمتين مختلفتين ⇒ الخطة بتتحفظ
      //   بلا سعر والعميل يشوف «السعر التقديري: —». القايمة بقت من التسعير نفسه: مصدر واحد.
      const tlist = (state.pricingTrucks && state.pricingTrucks.length) ? state.pricingTrucks : (L.truck_types || []);
      const ttype = sel(tlist, p.truck_type, true);
      if (p.truck_type && tlist.indexOf(p.truck_type) < 0) ttype.append(h('option', { value: p.truck_type, selected: 'selected' }, trf('{v1} — مش في قايمة التسعير', { v1: p.truck_type })));
      const tons = h('input', { value: p.tons != null ? p.tons : '', inputmode: 'decimal', placeholder: 'الحمولة بالطن' });
      const trucks = h('input', { value: p.trucks_count || 1, inputmode: 'numeric' });
      const freq = sel(L.frequency, p.frequency || 'مرة واحدة');
      const next = h('input', { type: 'date', value: p.next_date || '' });
      const permit = sel(L.permit_options, p.permit_req || 'لا تصاريح');
      const pexp = h('input', { type: 'date', value: p.permit_exp || '' });
      const notes = h('textarea', { rows: 2, maxlength: 400, placeholder: 'ملاحظات' });
      notes.value = p.notes || '';
      const err = h('div', { class: 'err' });
      const estBox = h('div', { class: 'muted', style: 'margin-top:6px' });
      const tplBox = h('div', { class: 'chips', style: 'margin-bottom:8px' });

      const drawTemplates = () => {
        tplBox.replaceChildren();
        (state.templates || []).filter((t) => !ctype.value || t.cargo_type === ctype.value).forEach((t) => {
          tplBox.append(h('button', { type: 'button', class: 'chip', onclick: () => {
            ctype.value = t.cargo_type;
            if (t.fields.truck_type) ttype.value = t.fields.truck_type;
            if (t.fields.tons && !tons.value) tons.value = t.fields.tons;
            if (t.fields.notes && !notes.value) notes.value = t.fields.notes;
            toast('اتملّى من قالب «' + t.name + '»');
          } }, 'قالب: ' + t.name));
        });
      };
      ctype.onchange = drawTemplates;
      drawTemplates();

      const payload = () => ({
        name: nm.value, from_place: from.value, to_place: to.value,
        cargo_type: ctype.value, cargo: cargo.value, truck_type: ttype.value,
        tons: tons.value === '' ? null : +tons.value, trucks_count: +trucks.value || 1,
        frequency: freq.value, next_date: next.value || null,
        permit_req: permit.value, permit_exp: pexp.value || null, notes: notes.value,
      });

      const save = h('button', { type: 'button', class: 'btn gold' }, p.id ? 'احفظ التعديل' : 'احفظ الخطة');
      save.onclick = async () => {
        err.textContent = ''; save.disabled = true;
        try {
          const body = payload();
          const r = p.id ? await api('portal/plans/' + p.id, { method: 'PUT', body }) : await api('portal/plans', { method: 'POST', body });
          closeModal(); toast('اتحفظت الخطة' + (r.est_price ? ' — السعر التقديري ' + money(r.est_price, r.est_cur) : ''));
          if (after) after();
        } catch (e) { save.disabled = false; err.textContent = tr(e.message); }
      };

      modal(p.id ? 'تعديل خطة نقل' : 'خطة نقل جديدة',
        h('div', {},
          h('p', { class: 'muted', style: 'margin-top:0' }, 'احفظ مسارك وبياناته مرة واحدة، وتسعّره الشركة فورًا، وتحوّله لطلب بضغطة في أي وقت.'),
          tplBox,
          h('div', { class: 'grid' }, fld('اسم الخطة', nm), fld('نوع البضاعة', ctype), fld('من', from), fld('إلى', to),
            fld('البضاعة', cargo), fld('نوع العربية', ttype), fld('الحمولة (طن)', tons), fld('عدد العربيات', trucks),
            fld('التكرار', freq), fld('أول/الموعد القادم', next), fld('التصاريح', permit), fld('صلاحية التصريح', pexp)),
          fld('ملاحظات', notes), err, estBox),
        [save, h('button', { type: 'button', class: 'btn ghost', onclick: closeModal }, 'رجوع')], 640);
    }

    // ---------- تنفيذ أمر على خطة ----------
    const act = async (path, body, okMsg) => { try { const r = await api(path, { method: 'POST', body: body || {} }); if (okMsg) toast(okMsg); draw(); return r; } catch (e) { toast(tr(e.message), true); return null; } };

    const planCard = (pl) => {
      const badgeBg = pl.locked ? '#C6EFCE' : pl.status === 'مسودة' ? '#EDEDED' : '#BDD7EE';
      const head = h('div', { class: 'ship-h' }, h('b', {}, '#' + pl.id + ' ' + (pl.name || (pl.from_place + ' ← ' + pl.to_place))),
        h('span', { class: 'badge', style: 'background:' + badgeBg }, pl.status));
      const meta = h('div', { class: 'muted' }, [
        pl.from_place + ' ← ' + pl.to_place,
        pl.cargo_type || pl.cargo || '',
        pl.truck_type || '',
        pl.tons ? num(pl.tons) + ' طن' : '',
        pl.trucks_count > 1 ? pl.trucks_count + ' عربية' : '',
        pl.frequency !== 'مرة واحدة' ? (FREQ_ICON[pl.frequency] || '') + ' ' + pl.frequency + (pl.next_date ? ' — ' + dmy(pl.next_date) : '') : '',
        pl.uses ? 'اتستخدمت ' + pl.uses + ' مرة' : '',
      ].filter(Boolean).join(' • '));

      // UJ-REF-TARIFF-UI (مواصفات وكيل التسعير، 2026-12-22): النطاق الاسترشادي وشارة «تعريفة معتمدة» على نفس سطر السعر.
      // الشارة بتستنتج من وجود النطاق بس — مش من السعر: خطط المحرك ليها est_price ومالهاش نطاق.
      const hasRange = pl.indicative_min != null && pl.indicative_max != null;
      // CLIENT-TRANSPORT-PLAN-PRICING: لما السعر فاضي، السبب اللي رجع من التسعير بيظهر مكان «—»
      //   (كانت الشاشة بتعرض «السعر التقديري: —» وتسيب العميل مش عارف ليه).
      const price = h('div', { class: 'ship-m' },
        pl.est_price == null && pl.est_note
          ? h('span', {}, 'السعر التقديري: ', h('b', {}, 'مش متسعّر'), h('span', { class: 'muted' }, ' — ' + pl.est_note))
          : h('span', {}, 'السعر التقديري: ', h('b', {}, money(pl.est_price, pl.est_cur))),
        hasRange ? h('span', { class: 'muted' }, ' • النطاق الاسترشادي: ' + money(pl.indicative_min, pl.est_cur) + ' – ' + money(pl.indicative_max, pl.est_cur)) : null,
        pl.indicative_min != null ? h('span', { class: 'badge', style: 'font-size:11px;margin-inline-start:6px;background:#C6EFCE' }, 'تعريفة معتمدة') : null,
        pl.est_km ? h('span', { class: 'muted' }, ' • ' + num(pl.est_km) + ' كم') : null,
        pl.est_note ? h('span', { class: 'muted' }, ' • ' + pl.est_note) : null);

      const acts = [];
      if (pl.can_order) acts.push(h('button', { type: 'button', class: 'btn sm gold', onclick: async () => {
        if (!await askConfirm('تحوّل الخطة لطلب نقل بالسعر التقديري ' + money(pl.est_price, pl.est_cur) + '؟ الشركة هتراجع السعر وتأكده.', 'اطلب', false)) return;
        const r = await act('portal/plans/' + pl.id + '/order', {}, null);
        if (r && r.offer) toast('اتعمل طلب ' + r.offer);
      } }, 'اطلب بضغطة'));
      if (pl.can_edit) acts.push(h('button', { type: 'button', class: 'btn sm ghost', onclick: () => form(pl, draw) }, 'تعديل'));
      acts.push(h('button', { type: 'button', class: 'btn sm ghost', onclick: async () => { if (!await askConfirm('تعمل نسخة من الخطة؟', 'انسخ', false)) return; await act('portal/plans/' + pl.id + '/copy', {}, 'اتعملت نسخة'); } }, 'نسخة'));
      if (pl.can_delete) acts.push(h('button', { type: 'button', class: 'btn sm danger', onclick: async () => { if (!await askConfirm('تمسح الخطة؟', 'امسح', true)) return; await act('portal/plans/' + pl.id, {}, 'اتمسحت'); } }, 'حذف'));
      acts.push(h('button', { type: 'button', class: 'btn sm ghost', onclick: async () => {
        const r = await act('portal/plans/' + pl.id + '/share', {}, null);
        if (r && r.url) { try { await navigator.clipboard.writeText(location.origin + r.url); toast('لينك المشاركة اتنسخ — ابعته لزميلك'); } catch (e) { toast('اللينك: ' + location.origin + r.url); } }
      } }, 'مشاركة'));
      if (pl.est_price) acts.push(h('button', { type: 'button', class: 'btn sm ghost', onclick: async () => {
        if (!await askConfirm('تحوّل الخطة لعقد سعر ثابت بالسعر ' + money(pl.est_price, pl.est_cur) + '؟', 'اعمل عقد', false)) return;
        await act('portal/plans/' + pl.id + '/contract', { duration: pl.frequency === 'مرة واحدة' ? 'نقلة واحدة' : pl.frequency }, 'اتعمل عقد سعر ثابت');
      } }, 'عقد سعر ثابت'));
      acts.push(h('button', { type: 'button', class: 'btn sm ghost', onclick: async () => { await act('portal/plans/' + pl.id + '/price-check', {}, null); toast('اتفحص سعر الخط'); } }, 'افحص السعر'));

      const alerts = (pl.alerts || []).map((a) => h('div', { class: 'asst-chk warn', style: 'margin-top:6px' }, h('span', {}, (a.level === 'خطر' ? '⛔ ' : '⚠ ') + a.text)));

      return h('div', { class: 'panel', style: 'padding:10px 12px' }, [head, meta, price, alerts.length ? h('div', {}, alerts) : null,
        h('div', { class: 'bar nowrap', style: 'margin-top:8px;display:flex;gap:6px;flex-wrap:wrap' }, acts)]);
    };

    const draw = async () => {
      let data;
      try { data = await api('portal/plans'); } catch (e) { box.replaceChildren(h('div', { class: 'err' }, tr(e.message))); return; }
      state.lists = data.lists || {}; state.templates = data.templates || []; state.plans = data.plans || []; state.analysis = data.analysis || [];
      if (state.pricingTrucks === null) {   // مرة واحدة: أنواع المركبات المسعّرة — نفس اللي التسعير بيدوّر عليه
        try { const op = await api('pricing/options'); const tf = ((op && op.asks) || []).find((a) => a && a.id === 'truck'); state.pricingTrucks = (tf && Array.isArray(tf.options)) ? tf.options.slice() : []; }
        catch (e) { state.pricingTrucks = []; }
      }
      const rows = state.plans.map(planCard);
      const an = (state.analysis || []).slice(0, 5).map((a) => h('div', { class: 'dz-sec-row' },
        h('div', { style: 'min-width:0' }, h('b', {}, a.from_place + ' ← ' + a.to_place),
          h('div', { class: 'muted' }, ['خطط ' + num(a.plans), a.used ? 'استُخدمت ' + num(a.used) + ' مرة' : '', a.avg_price ? 'متوسط ' + money(a.avg_price) : '', a.market_avg ? 'وسط السوق ' + money(a.market_avg) : '', a.saving_vs_market != null ? 'الوفر ' + money(a.saving_vs_market) : ''].filter(Boolean).join(' • '))),
        h('div', { class: 'muted' }, a.frequency)));
      portalShell('plans',
        h('div', { class: 'head' }, h('h1', { class: 'dz-h1' }, 'خطط النقل'),
          h('span', { class: 'sp' }),
          h('button', { type: 'button', class: 'btn gold', onclick: () => form(null, draw) }, icon(IC.plus, 18), h('span', {}, 'خطة جديدة'))),
        h('p', { class: 'muted', style: 'margin-top:-4px' }, 'خطتك = مسارك المحفوظ. بتتسعّر فورًا، وبتتحول لطلب بضغطة، وتقدر تشاركها أو تحوّلها لعقد سعر ثابت. الخطة اللي بتُستخدم بتتقفل وبتفضل سجل.'),
        rows.length ? h('div', {}, rows) : h('div', { class: 'panel muted' }, 'مفيش خطط لسه. اضغط «خطة جديدة» واحفظ مسارك الأول.'),
        an.length ? h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'خطوطك المتكررة'), h('p', { class: 'muted', style: 'margin-top:0' }, 'متوسط سعرك على كل خط مقارنة بوسط السوق — والوفر التقديري.'), h('div', {}, an)) : null);
    };

    box.append(h('div', { class: 'panel muted' }, 'جاري التحميل…'));
    draw();
    return box;
  }

  window.pageTransportPlans = pageTransportPlans;
})();
