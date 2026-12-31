// /public/opsqueue.js — شاشة طلبات الأوبريشن (PH-OPSQUEUE)
// ملف مستقل: بيتحمّل بسكريبت عادي بعد app.js، وبيستخدم الدوال العامة (h, api, toast, tr, askText, S).
// الهوك المطلوب في app.js (سطرين، جوه سلسلة route() قبل else if (k === 'fleet')):
//   if (k === 'opsqueue' && S.meta.entities.offers) { await window.DZ_OPSQUEUE(main); return; }
// PH-OPSQUEUE
// + في NAV_GROUPS قسم «التشغيل»: 'opsqueue' أول القايمة
// + في NAV: NAV.push(['opsqueue', 'طلبات الأوبريشن']);

window.DZ_OPSQUEUE = async function (main) {
  main.textContent = '';
  const me = S.meta.user.username;
  const box = h('div', {});
  main.append(
    h('h2', {}, 'طلبات الأوبريشن'),
    h('p', { class: 'muted' }, 'الطلبات التي لا تزال مفتوحة. خذ الطلب لنفسك، ثم اقبله لتفتح النقلة، أو ارفضه بسبب.'),
    box
  );

  const act = async (code, action, extra) => {
    try {
      await api('offers/' + encodeURIComponent(code) + '/accept', { method: 'POST', body: Object.assign({ action }, extra || {}) });
      toast(action === 'claim' ? 'أصبح الطلب لديك' : action === 'reject' ? 'الطلب اترفض' : 'تم القبول');
      await draw();
    } catch (e) {
      (e && e.cancelled) || toast(tr(e.message), true);
    }
  };

  const row = (r, isMine) => h('tr', {},
    h('td', {}, h('a', { href: '#/offers/' + encodeURIComponent(r.code) }, r.code)),
    h('td', {}, r.client_name || r.client || '—'),
    h('td', {}, (r.from_place || '—') + ' ← ' + (r.to_place || '—')),
    h('td', {}, r.status || '—'),
    h('td', {}, r.ops_owner || '—'),
    h('td', {}, isMine
      ? h('div', { class: 'actions' },
          (r._c && r._c.below) ? h('div', { class: 'panel', style: 'border-right:4px solid #B45309;background:#FDF4E7;color:#1f2a44;margin:0 0 6px;padding:8px' },
            h('b', {}, 'السعر أقل من التكلفة المتوقعة'),
            h('div', { class: 'muted', style: 'font-size:12px' }, 'السعر ' + fmtNum(r._c.price) + ' مقابل تكلفة ' + fmtNum(r._c.cost) + ' (' + (r._c.src || '') + ') — الفرق ' + fmtNum(r._c.price - r._c.cost)),
            h('input', { placeholder: 'سبب القبول تحت التكلفة (إجباري، ٥ حروف على الأقل)', style: 'width:100%;margin-top:6px', oninput: (e) => { r._why = e.target.value; } })) : null,
          h('button', { class: 'btn gold sm', onclick: async () => {   // PH-OPSACCEPT: قبول ثم فتح نموذج النقلة مليان
            if (r._c && r._c.below && String(r._why || '').trim().length < 5) { toast('اكتب سبب القبول تحت التكلفة (٥ حروف على الأقل)', true); return; }
            try { await api('offers/' + encodeURIComponent(r.code) + '/accept', { method: 'POST', body: (r._c && r._c.below) ? { action: 'accept', reason: String(r._why).trim() } : { action: 'accept' } }); }
            catch (e) { (e && e.cancelled) || toast(tr(e.message), true); return; }
            toast('تم القبول — بنفتح نموذج النقلة');
            await draw();
            if (typeof window.assignDialog === 'function') { try { await window.assignDialog(r.code); } catch (e) { (e && e.cancelled) || toast(tr(e.message), true); } }
            else { location.hash = '#/offers/' + encodeURIComponent(r.code); }
          } }, 'قبول وفتح النقلة'),
          h('button', {
            class: 'btn ghost sm',
            onclick: async () => {
              const why = await askText('سبب الرفض (بيتسجل ويظهر للسيلز):', '', { required: true });
              if (!why) return;
              await act(r.code, 'reject', { reason: why });
            }
          }, 'رفض'))
      : h('button', { class: 'btn ghost sm', onclick: () => act(r.code, 'claim') }, 'خده لنفسي')));

  const tbl = (title, list, isMine, emptyMsg) => h('div', { class: 'card', style: 'margin:0 0 10px' },
    h('h3', { style: 'margin:0 0 8px' }, title + ' (' + list.length + ')'),
    list.length
      ? h('table', { class: 'tbl' },
          h('thead', {}, h('tr', {}, ['الكود', 'العميل', 'من ← إلى', 'الحالة', 'ماسكه', ''].map(x => h('th', {}, x)))),
          h('tbody', {}, list.map(r => row(r, isMine))))
      : h('p', { class: 'muted' }, emptyMsg));

  async function draw() {
    box.textContent = '';
    let rows;
    try {
      const d = await api('offers?per=200');
      rows = Array.isArray(d) ? d : (d.rows || []);
    } catch (e) {
      box.append(h('div', { class: 'err' }, tr(e.message)));
      return;
    }
    const open = rows.filter(r => ['جديد', 'قيد التسعير', 'مرسل للعميل'].includes(r.status));
    const mine = open.filter(r => r.ops_owner === me);
    await Promise.all(mine.map(async (r) => { try { r._c = await api('offers/' + encodeURIComponent(r.code) + '/cost'); } catch (e) { r._c = null; } }));   // 2026-12-10: تكلفة متوقعة قبل القبول
    const free = open.filter(r => !r.ops_owner);
    const others = open.filter(r => r.ops_owner && r.ops_owner !== me);
    box.append(
      tbl('طلباتي', mine, true, 'لا طلبات ماسكها. خذ واحدًا من الطابور أدناه.'),
      tbl('طابور جديد (محدش ماسكه)', free, false, 'لا طلبات جديدة.')
    );
    if (others.length) box.append(tbl('ماسكها حد تاني', others, false, ''));
  }

  await draw();
};
