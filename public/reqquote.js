/* reqquote.js — واجهة «طلب عرض» (client portal) — ملف مستقل بدل بلوك كبير في app.js
   قرار محمد 2026-12-10: كل وكيل يكتب في ملفه، وapp.js هوك بس.
   يعتمد على الدوال العامة في app.js: h, api, modal, closeModal, toast, tr, askConfirm, placesSheet. */
function quoteForm() {
  const box = h('div', {});
  const list = h('div', {});
  const err = h('div', { class: 'err' });
  const f = {};
  const fld = (k, label, ph, opt) => { f[k] = h('input', { placeholder: ph || '', inputmode: opt || undefined }); return h('div', { class: 'field full' }, h('label', {}, label), f[k]); };
  const pickBtn = (k, label) => h('button', { type: 'button', class: 'btn ghost', style: 'margin-top:6px', onclick: () => placesSheet('أماكني — ' + label, (p) => { f[k].value = p.name || p.desc || ''; }) }, 'اختار من أماكني');
  const money = (v, cur) => Number(v || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) + ' ' + (cur || 'EGP');
  const draw = async () => {
    let qs = [];
    try { qs = (await api('portal/quote-req')).quotes || []; } catch (e) { list.replaceChildren(h('div', { class: 'err' }, tr(e.message))); return; }
    if (!qs.length) { list.replaceChildren(h('div', { class: 'muted' }, 'لا طلبات عروض بعد.')); return; }
    list.replaceChildren(...qs.map((q) => {
      const badge = h('span', { class: 'badge', style: 'margin-inline-start:6px;background:' + (q.can_order ? '#C6EFCE' : q.expired ? '#F8D7DA' : '#FFE699') }, q.expired ? 'خلصت المدة' : (q.priced ? 'متسعّر' : 'قيد التسعير'));
      const meta = h('div', { class: 'muted' }, [q.cargo, q.quantities, q.valid_until ? 'العرض صالح لحد ' + q.valid_until : '', q.price != null ? money(q.price, q.price_cur) : ''].filter(Boolean).join(' • '));
      const acts = [];
      if (q.can_order) acts.push(h('button', { class: 'btn sm gold', onclick: async () => { if (!await askConfirm('حوّل هذا العرض إلى طلب نقل بسعر ' + money(q.price, q.price_cur) + '؟', 'اطلب', false)) return; try { await api('portal/quote-req/' + q.id + '/order', { method: 'POST', body: {} }); toast('اتعمل الطلب'); draw(); } catch (e) { (e && e.cancelled) || toast(tr(e.message), true); } } }, 'اطلب بهذا السعر'));
      if (!q.decided_at) acts.push(h('button', { class: 'btn sm danger', onclick: async () => { if (!await askConfirm('تلغي طلب العرض ده؟', 'الغي', true)) return; try { await api('portal/quote-req/' + q.id + '/cancel', { method: 'POST', body: {} }); toast('اتلغى'); draw(); } catch (e) { (e && e.cancelled) || toast(tr(e.message), true); } } }, 'إلغاء'));
      return h('div', { class: 'dz-sec-row' }, h('div', { style: 'min-width:0' }, h('b', {}, '#' + q.id + ' ' + (q.from_place || '؟') + ' → ' + (q.to_place || '؟')), badge, meta), h('div', { class: 'bar nowrap' }, acts));
    }));
  };
  box.append(
    h('div', { class: 'panel' }, h('h4', {}, 'طلب عرض سعر'), h('p', { class: 'muted', style: 'margin-top:0' }, 'اكتب تفاصيل الشحنة، وتسعّرها الشركة وتعود إليك بعرض له مدة صلاحية. والعرض لا يُلزمك — تطلب النقل عندما تقرر.'),
      h('div', { class: 'grid' }, fld('from_place', 'مكان التحميل *'), fld('to_place', 'مكان التسليم *'),
        fld('cargo', 'نوع البضاعة'), fld('tons', 'الوزن (طن)', 'decimal'), fld('trucks_needed', 'عدد العربيات', 'numeric'), fld('notes', 'ملاحظات')),
      h('div', { class: 'dz-acts' }, pickBtn('from_place', 'التحميل'), pickBtn('to_place', 'التسليم')),
      err, h('div', { class: 'dz-acts' }, h('button', { class: 'btn gold', onclick: async () => {
        err.textContent = '';
        if (!f.from_place.value.trim() || !f.to_place.value.trim()) { err.textContent = 'اكتب مكان التحميل والتسليم'; return; }
        try {
          await api('portal/quote-req', { method: 'POST', body: { from_place: f.from_place.value, to_place: f.to_place.value, cargo: f.cargo.value, tons: f.tons.value, trucks_needed: f.trucks_needed.value, notes: f.notes.value } });
          toast('اتبعت — هنرد عليك بالسعر'); f.cargo.value = ''; f.tons.value = ''; f.notes.value = ''; draw();
        } catch (e) { err.textContent = (e && e.cancelled) ? '' : tr(e.message); }
      } }, 'أرسل طلب العرض'))),
    h('div', { class: 'panel', style: 'margin-top:10px' }, h('h4', {}, 'طلبات العروض'), list));
  modal('طلب عرض سعر', box, [h('button', { class: 'btn ghost', onclick: closeModal }, 'رجوع')], 620);
  draw();
}
window.quoteForm = quoteForm;
