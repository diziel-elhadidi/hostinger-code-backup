// clientdocs.js — شاشة الأوبس لرفع مستندات ديزل على العميل (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   الاتجاه: ديزل ⇒ العميل. اللي بيرفع التشغيل/الماليات، والملف بيظهر عند العميل في «مستنداتي»
//   بعلامة إنه من الشركة (from_company). الرفع من مسار العميل مرفوض على السيرفر.
//   الشاشة: بحث عن العميل ⇒ رفع (نوع · ملف · انتهاء · ملاحظة) ⇒ قايمة اللي اترفع + حذف الغلط.
(function () {
  const readB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('تعذرت قراءة الملف')); r.readAsDataURL(f); });
  const badge = (txt, bg) => h('span', { class: 'badge', style: 'background:' + bg + ';color:#222;margin-inline-end:6px' }, txt);

  window.pageClientDocs = function (main) {
    const out = h('div', {});
    const q = h('input', { class: 'dlg-in', placeholder: 'ابحث بالاسم أو الكود أو الموبايل', style: 'max-width:320px' });
    const results = h('div', { class: 'muted' }, 'اكتب حرفين على الأقل واختار العميل.');
    const panel = h('div', {});
    let party = null;

    const search = async () => {
      const term = String(q.value || '').trim();
      if (term.length < 2) { results.replaceChildren(h('div', { class: 'muted' }, 'اكتب حرفين على الأقل واختار العميل.')); return; }
      let r;
      try { r = await api('client-docs/parties?q=' + encodeURIComponent(term)); }
      catch (e) { results.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
      const rows = r.parties || [];
      if (!rows.length) { results.replaceChildren(h('div', { class: 'muted' }, 'مفيش عميل بالاسم ده.')); return; }
      results.replaceChildren(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', {}, h('tr', {}, ['الكود', 'الاسم', 'الموبايل', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, rows.map((p) => h('tr', {},
          h('td', {}, p.code || ''),
          h('td', {}, p.name || ''),
          h('td', {}, p.phone || '—'),
          h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => { party = p; results.replaceChildren(h('div', { class: 'muted' }, 'العميل المختار: ' + p.name + ' (' + p.code + ')')); drawParty(); } }, 'اختار'))))))));
    };

    const uploadForm = (kinds) => {
      const kind = h('select', { class: 'dlg-in' }, kinds.map((k) => h('option', { value: k }, k)));
      const file = h('input', { type: 'file', accept: '.pdf,.jpg,.jpeg,.png,.webp,.heic', class: 'dlg-in' });
      const exp = h('input', { type: 'date', class: 'dlg-in' });
      const note = h('input', { class: 'dlg-in', placeholder: 'ملاحظة تظهر للعميل (اختياري)' });
      // DEF-012: رسالة الخطأ بتتكتب بعد الإرسال — لازم تتعلن لقارئ الشاشة
      const er = h('div', { class: 'err', role: 'status', 'aria-live': 'polite' });
      const btn = h('button', { class: 'btn', onclick: async (ev) => {
        const f = file.files[0];
        if (!f) { er.textContent = 'اختار الملف الأول'; return; }
        if (f.size > 8 * 1024 * 1024) { er.textContent = 'حجم الملف أكبر من ٨ ميجا'; return; }
        ev.target.disabled = true; er.textContent = '';
        try {
          await api('client-docs', { method: 'POST', body: { party: party.code, kind: kind.value, name: f.name, data: await readB64(f), expiry: exp.value || '', note: note.value || '' } });
          toast('المستند اترفع على العميل');
          file.value = ''; exp.value = ''; note.value = '';
          drawParty();
        } catch (e) { er.textContent = e.message; }
        ev.target.disabled = false;
      } }, 'ارفع المستند');
      return h('div', { class: 'panel' },
        h('h4', { style: 'margin:0 0 6px' }, 'رفع مستند جديد على العميل'),
        h('div', { class: 'muted', style: 'margin-bottom:6px' }, 'PDF أو صورة، حتى ٨ ميجا. المستند بيظهر عند العميل في «مستنداتي» فورًا بعلامة إنه من ديزل.'),
        h('label', { class: 'muted' }, 'نوع المستند'), kind,
        h('label', { class: 'muted', style: 'display:block;margin-top:6px' }, 'الملف'), file,
        h('label', { class: 'muted', style: 'display:block;margin-top:6px' }, 'تاريخ الانتهاء (اختياري)'), exp,
        h('label', { class: 'muted', style: 'display:block;margin-top:6px' }, 'ملاحظة'), note,
        er, h('div', { style: 'margin-top:8px' }, btn));
    };

    const drawParty = async () => {
      if (!party) { panel.replaceChildren(); return; }
      let r;
      try { r = await api('client-docs?party=' + encodeURIComponent(party.code)); }
      catch (e) { panel.replaceChildren(h('div', { class: 'err' }, e.message)); return; }
      const docs = r.docs || [];
      const rows = docs.map((d) => h('tr', {},
        h('td', {}, d.kind || ''),
        h('td', {}, h('a', { href: '/api/client-docs/' + d.id + '/file', target: '_blank', rel: 'noopener' }, d.name || 'الملف')),
        h('td', {}, d.expiry ? (d.expired ? badge('منتهي', '#F8D7DA') : badge(d.expiry, '#D4EDDA')) : '—'),
        h('td', {}, d.note || ''),
        h('td', {}, d.by || ''),
        h('td', {}, d.at || ''),
        h('td', {}, h('button', { class: 'btn danger sm', onclick: async () => {
          if (!confirm('حذف المستند من عند العميل؟')) return;
          try { await api('client-docs/' + d.id, { method: 'DELETE' }); toast('اتشال'); drawParty(); }
          catch (e) { toast(e.message); }
        } }, 'حذف'))));
      panel.replaceChildren(
        h('div', { class: 'panel' },
          h('h4', { style: 'margin:0 0 6px' }, 'مستندات ديزل على: ' + (party.name || party.code)),
          docs.length
            ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
              h('thead', {}, h('tr', {}, ['النوع', 'الملف', 'الانتهاء', 'الملاحظة', 'رفعه', 'الوقت', ''].map((x) => h('th', {}, x)))),
              h('tbody', {}, rows)))
            : h('p', { class: 'muted' }, 'مفيش مستندات من ديزل على العميل ده لسه.')),
        uploadForm(r.kinds || []));
    };

    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    main.replaceChildren(
      h('h3', { style: 'margin:0 0 4px' }, 'مستندات ديزل على العميل'),
      h('p', { class: 'muted', style: 'margin-top:0' }, 'ورق الشركة اللي بيتسلّم للعميل: عقد موقّع · فاتورة · إشعار دائن · كشف حساب · بوليصة · تصريح دخول · شهادة تأمين. الرفع للتشغيل والماليات، والعميل بيشوفها في «مستنداتي» بعلامة إنها من ديزل.'),
      h('div', { style: 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, q, h('button', { class: 'btn ghost', onclick: search }, 'ابحث')),
      results,
      panel,
      out);
  };
})();
