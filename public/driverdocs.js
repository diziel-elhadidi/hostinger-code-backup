// مستندات السائقين الاختيارية: تحليل مخدرات، فيش جنائي، تصريح دخول، تأشيرة (اختيارية: لا شيء يُقفل إن كانت ناقصة)
// 1) للسواق: كارت في شاشته (drvDocsPanel)   2) للموظفين: صفحة #/driverdocs (pageDriverDocs)
(function () {
  const ST = { expired: ['منتهي', '#F8D7DA'], soon: ['قرب ينتهي', '#FFE699'], valid: ['ساري', '#D4EDDA'], none: ['من غير تاريخ انتهاء', '#ECEFF1'] };
  const badge = (txt, bg) => h('span', { class: 'badge', style: 'background:' + bg + ';color:#222;margin-inline-end:6px' }, txt);
  const reviewBadge = (d) => d.review === 'معتمد' ? badge('معتمد', '#D4EDDA') : d.review === 'مرفوض' ? badge('مرفوض' + (d.review_note ? ': ' + d.review_note : ''), '#F8D7DA') : badge('مستني مراجعة الشركة', '#E3F2FD');
  const expBadge = (d) => { const s = ST[d.state] || ST.none; return badge(s[0] + (d.expiry ? ' • ' + d.expiry : '') + (d.state === 'soon' && d.days != null ? ' (باقي ' + d.days + ' يوم)' : ''), s[1]); };
  const readB64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('تعذرت قراءة الملف')); r.readAsDataURL(f); });

  function uploadDlg(kind, done) {
    const file = h('input', { type: 'file', accept: '.pdf,.jpg,.jpeg,.png,.webp', class: 'dlg-in' }), exp = h('input', { type: 'date', class: 'dlg-in' }), er = h('div', { class: 'err' });
    modal('رفع: ' + kind + ' (اختياري)', h('div', {}, h('p', { class: 'muted', style: 'margin-top:0' }, 'الرفع اختياري، وتقدر تكمّل شغلك من غيره. PDF أو صورة، حتى 8 ميجا.'), file, h('label', { class: 'muted', style: 'display:block;margin-top:8px' }, 'تاريخ الانتهاء (اختياري)'), exp, er),
      [h('button', { class: 'btn', onclick: async (ev) => {
        const f = file.files[0]; if (!f) { er.textContent = 'اختر ملفاً أولاً'; return; } if (f.size > 8 * 1024 * 1024) { er.textContent = 'حجم الملف أكبر من 8 ميجا'; return; }
        ev.target.disabled = true; er.textContent = '';
        try { await api('driver/profile-docs', { method: 'POST', body: { kind, name: f.name, data: await readB64(f), expiry: exp.value || '' } }); closeModal(); toast('تم رفع المستند'); done(); } catch (e) { er.textContent = e.message; ev.target.disabled = false; }
      } }, 'رفع')], 460);
  }

  // ----- للسواق -----
  window.drvDocsPanel = function () {
    const box = h('div', { class: 'panel' }, h('h3', { style: 'margin:0 0 6px' }, 'مستنداتي (اختيارية)'), h('div', { class: 'muted' }, 'جاري التحميل…'));
    const draw = async () => {
      try {
        const r = await api('driver/profile-docs');
        box.replaceChildren(h('h3', { style: 'margin:0 0 4px' }, 'مستنداتي (اختيارية)'), h('small', { class: 'muted' }, 'الشركة تطلب هذه المستندات من كل السائقين. وهي الآن اختيارية، ولن تتأخر رحلتك إن كانت ناقصة.'),
          ...r.items.map(it => h('div', { style: 'margin-top:10px;padding-top:8px;border-top:1px solid #eee' },
            h('div', {}, h('b', {}, it.kind), ' ', h('small', { class: 'muted' }, '(اختياري)')),
            it.doc ? h('div', { style: 'margin:4px 0' }, reviewBadge(it.doc), expBadge(it.doc), h('small', { class: 'muted' }, it.doc.name)) : h('div', { class: 'muted', style: 'margin:4px 0' }, 'لم ترفعه بعد'),
            h('button', { class: 'btn ghost sm', onclick: () => uploadDlg(it.kind, draw) }, it.doc ? 'استبدال' : 'رفع'))));
      } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message)); }
    };
    draw(); return box;
  };

  // ----- للموظفين -----
  window.pageDriverDocs = async function (main) {
    main.replaceChildren(h('div', { class: 'muted' }, 'جاري التحميل…'));
    let r; try { r = await api('driver-accounts/docs'); } catch (e) { main.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
    const q = h('input', { class: 'dlg-in', placeholder: 'بحث باسم السواق أو الموبايل' }), flt = h('select', { class: 'dlg-in' }, [['', 'الكل'], ['missing', 'فيه مستند ناقص'], ['pending', 'مستني مراجعة'], ['expiring', 'منتهي أو قرب ينتهي']].map(([v, t]) => h('option', { value: v }, t)));
    const body = h('div', { class: 'tbl-wrap' });
    const cell = (d, it) => {
      if (!it.doc) return h('td', {}, h('span', { class: 'muted' }, 'لم يتم بعد'));
      const x = it.doc; const ST1 = ST[x.state] || ST.none;
      return h('td', { style: 'background:' + (x.state === 'expired' ? '#F8D7DA' : x.state === 'soon' ? '#FFE699' : '') }, h('a', { href: '#', onclick: (ev) => { ev.preventDefault(); open(d, x); } }, x.review || 'مستني مراجعة'), h('div', { class: 'muted' }, ST1[0] + (x.expiry ? ' • ' + x.expiry : '')));
    };
    const open = (d, x) => {
      const note = h('input', { class: 'dlg-in', placeholder: 'سبب الرفض (لو هترفض)' }), er = h('div', { class: 'err' });
      const exp = h('input', { type: 'date', class: 'dlg-in', value: x.expiry || '' });
      const saveExp = async () => { try { await api('driver-accounts/docs/' + x.id + '/expiry', { method: 'POST', body: { expiry: exp.value } }); closeModal(); toast('تم حفظ تاريخ الانتهاء'); draw(); } catch (e) { er.textContent = e.message; } };
      const act = (st) => async () => { try { await api('driver-accounts/docs/' + x.id + '/review', { method: 'POST', body: { status: st, note: note.value } }); closeModal(); toast(st === 'ok' ? 'تم الاعتماد' : 'تم الرفض'); draw(); } catch (e) { er.textContent = e.message; } };
      modal(x.kind + ' • ' + d.name, h('div', {}, h('div', {}, reviewBadge(x), expBadge(x)), h('p', {}, h('a', { href: '/api/attachments/' + x.id + '/file', target: '_blank', rel: 'noopener' }, x.name), h('small', { class: 'muted' }, ' • ' + (x.created_by || '') + ' • ' + (x.created_at || ''))), x.review_by ? h('small', { class: 'muted' }, 'آخر قرار: ' + x.review + ' بواسطة ' + x.review_by + ' ' + (x.review_at || '')) : null, h('label', { class: 'muted', style: 'display:block;margin-top:8px' }, 'تاريخ الانتهاء (اختياري)'), exp, note, er),
        [h('button', { class: 'btn go', onclick: act('ok') }, 'اعتماد'), h('button', { class: 'btn danger', onclick: act('no') }, 'رفض'), h('button', { class: 'btn ghost', onclick: saveExp }, 'حفظ تاريخ الانتهاء')], 520);
    };
    const draw = async () => {
      try { r = await api('driver-accounts/docs'); } catch (e) { body.replaceChildren(h('p', { class: 'err' }, e.message)); return; }
      const t = q.value.trim(), f = flt.value;
      const rows = r.drivers.filter(d => (!t || (d.name + ' ' + d.phone + ' ' + d.code).includes(t)) && (!f || (f === 'missing' && d.items.some(i => !i.doc)) || (f === 'pending' && d.items.some(i => i.doc && !i.doc.review)) || (f === 'expiring' && d.items.some(i => i.doc && (i.doc.state === 'expired' || i.doc.state === 'soon')))));
      body.replaceChildren(h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'السواق'), ...r.kinds.map(k => h('th', {}, k + ' (اختياري)')))), h('tbody', {}, rows.length ? rows.map(d => h('tr', {}, h('td', {}, h('b', {}, d.name), h('div', { class: 'muted' }, d.phone || d.code)), ...d.items.map(i => cell(d, i)))) : [h('tr', {}, h('td', { colspan: 5, class: 'muted' }, 'لا سائقين مطابقين'))])));
    };
    q.oninput = draw; flt.onchange = draw;
    main.replaceChildren(h('h2', {}, 'مستندات السواقين'), h('p', { class: 'muted' }, 'هذه المستندات مطلوبة من كل السائقين لكنها اختيارية الآن. الأصفر: قارب على الانتهاء (خلال ' + r.alert_days + ' يوم). الأحمر: منتهي.'), h('div', { class: 'row', style: 'display:flex;gap:8px;margin:8px 0' }, q, flt), body);
    draw();
  };
})();
