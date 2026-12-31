// /public/opsagents.js — شاشة وكلاء التشغيل (بند 584 و585)
// ملف مستقل: بيتحمّل بسكريبت عادي بعد app.js، وبيستخدم الدوال العامة (h, api, toast, tr, fmtNum, S).
// الهوك في app.js: else if (k === 'opsagents') { await window.DZ_OPSAGENTS(main); return; }
window.DZ_OPSAGENTS = async function (main) {
  main.textContent = '';
  const me = (S && S.meta && S.meta.user) || {};
  const canToggle = ['admin', 'executive'].includes(me.role) || me.is_owner;
  const money = (v) => (v == null ? '—' : fmtNum(v));
  const when = (t) => (t ? String(t).slice(0, 16).replace('T', ' ') : 'لسه ما اشتغلش');

  const head = h('div', { class: 'card' },
    h('h2', {}, 'وكلاء التشغيل'),
    h('p', { class: 'muted' }, 'كل وكيل بيقرأ بيانات التشغيل ويطلّع اقتراح مكتوب بسببه. صفر إرسال تلقائي لأي حد، وصفر قرار مالي تلقائي: كل اعتماد بضغطة إنسان، وكل وكيل له مفتاح إيقاف.'),
    h('p', { class: 'muted', style: 'font-size:13px' }, 'الوكلاء بيترفعوا مقفولين. أول تشغيل بيبقى قرارك: اضغط شغّل الوكيل على اللي تحبه.'));
  const cards = h('div', { class: 'row', style: 'gap:10px;flex-wrap:wrap' });
  const list = h('div', {});
  main.append(head, cards, h('h3', { style: 'margin-top:18px' }, 'الاقتراحات المفتوحة'), list);

  let data = null;

  const draw = async () => {
    list.textContent = '';
    cards.textContent = '';
    try {
      data = await api('opsagents');
    } catch (e) {
      list.append(h('div', { class: 'err' }, tr(e.message)));
      return;
    }
    for (const a of data.agents) {
      const badge = h('span', { class: 'muted', style: 'font-size:12px' }, a.built ? (a.on ? 'شغال' : 'مقفول') : 'لسه مش مبني');
      const runBtn = (a.built && a.on) ? h('button', { class: 'btn sm', type: 'button', onclick: async (ev) => {
        ev.target.disabled = true; ev.target.textContent = '...';
        try { await api('opsagents/run', { method: 'POST', body: { agent: a.key } }); toast('الوكيل اشتغل'); await draw(); }
        catch (e) { (e && e.cancelled) || toast(tr(e.message), true); ev.target.disabled = false; ev.target.textContent = 'شغل الآن'; }
      } }, 'شغل الآن') : null;
      const togBtn = (a.built && canToggle) ? h('button', { class: 'btn ghost sm', type: 'button', onclick: async () => {
        try { await api('opsagents/toggle', { method: 'POST', body: { agent: a.key, on: !a.on } }); toast(!a.on ? 'الوكيل اشتغل' : 'الوكيل اتوقف'); await draw(); }
        catch (e) { (e && e.cancelled) || toast(tr(e.message), true); }
      } }, a.on ? 'إيقاف' : 'شغّل الوكيل') : null;
      const cardA = h('div', { class: 'card', style: 'flex:1 1 240px;min-width:240px' });
      cardA.append(
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:center' }, h('b', {}, a.name), badge),
        h('div', { class: 'muted', style: 'font-size:12px;margin:6px 0' }, a.what),
        h('div', { style: 'font-size:13px' }, 'مفتوح: ' + a.pending + ' · معتمد: ' + a.accepted + ' · مرفوض: ' + a.rejected),
        h('div', { class: 'muted', style: 'font-size:12px' }, 'آخر تشغيل: ' + when(a.last_run))
      );
      if (runBtn || togBtn) cardA.append(h('div', { class: 'row', style: 'margin-top:8px;gap:6px' }, runBtn, togBtn));
      cards.append(cardA);
    }
    try { data.suggestions = await api('opsagents/suggestions?status=pending'); } catch (e) { data.suggestions = []; }
    if (!data.suggestions.length) {
      list.append(h('div', { class: 'card muted' }, 'مفيش اقتراحات مفتوحة دلوقتي. شغّل أي وكيل من فوق، أو استنى الدورة الجاية.'));
      return;
    }
    const nameOf = {}; for (const a of data.agents) nameOf[a.key] = a.name;
    for (const s of data.suggestions) {
      const p = s.payload || {};
      const det = h('div', { class: 'muted', style: 'font-size:12px;margin-top:6px;display:none' },
        (p.lines || []).map((l) => h('div', {}, (l.label || '') + (l.detail ? ' — ' + l.detail : '') + (l.value != null ? ': ' + money(l.value) : ''))));
      const card = h('div', { class: 'card', style: 'margin-top:10px' },
        h('div', { class: 'row', style: 'justify-content:space-between;align-items:baseline' },
          h('b', {}, s.title || s.ref_code),
          h('span', { class: 'muted', style: 'font-size:12px' }, nameOf[s.agent] || s.agent)),
        h('div', { style: 'margin-top:6px' }, s.reason || ''),
        s.ref_entity === 'offers' && h('div', { style: 'margin-top:4px' }, h('a', { href: '#/offers/' + encodeURIComponent(s.ref_code) }, 'افتح الطلب ' + s.ref_code)),
        s.ref_entity === 'parties' && h('div', { style: 'margin-top:4px' }, h('a', { href: '#/party/' + encodeURIComponent(s.ref_code) }, 'افتح حساب ' + s.ref_code)),
        (p.candidates && p.candidates.length) && h('div', { style: 'margin-top:6px;font-size:13px' },
          p.candidates.map((c, i) => h('div', { class: 'muted' }, (i + 1) + '. ' + (c.plate || c.truck) + ' — ' + c.capacity + ' طن' + (c.km_from_pickup != null ? ' · ' + c.km_from_pickup + ' كم من التحميل' : '') + (c.fits ? '' : ' · أقل من الوزن المطلوب')))),
        p.draft && h('div', { style: 'margin-top:8px' },
          h('div', { class: 'muted', style: 'font-size:12px' }, 'مسودة جاهزة — مفيش إرسال من النظام. راجعها وابعتـها بنفسك.'),
          h('pre', { style: 'white-space:pre-wrap;background:#0f172a0a;border:1px solid #e2e8f0;border-radius:8px;padding:10px;font-size:13px;line-height:1.7' }, p.draft),
          h('div', { class: 'row', style: 'gap:6px;margin-top:6px' },
            h('button', { class: 'btn ghost sm', type: 'button', onclick: async (ev) => {
              try { await navigator.clipboard.writeText(p.draft); toast('المسودة اتنسخت'); }
              catch (e) { toast('النسخ مش متاح — حدد النص وانسخه', true); }
            } }, 'انسخ المسودة'),
            p.phone && h('a', { class: 'btn ghost sm', href: 'https://wa.me/' + String(p.phone).replace(/[^0-9]/g, ''), target: '_blank', rel: 'noopener' }, 'واتساب العميل'))),
        det,
        (p.lines && p.lines.length) ? h('button', { class: 'btn ghost sm', type: 'button', style: 'margin-top:6px', onclick: (ev) => {
          const open = det.style.display !== 'none'; det.style.display = open ? 'none' : 'block'; ev.target.textContent = open ? 'تفصيل الحساب' : 'إخفاء التفصيل';
        } }, 'تفصيل الحساب') : null,
        h('div', { class: 'row', style: 'margin-top:8px;gap:6px' },
          h('button', { class: 'btn sm', type: 'button', onclick: async (ev) => {
            ev.target.disabled = true;
            try { await api('opsagents/decide', { method: 'POST', body: { id: s.id, action: 'accept' } }); toast('تم الاعتماد'); await draw(); }
            catch (e) { (e && e.cancelled) || toast(tr(e.message), true); ev.target.disabled = false; }
          } }, s.kind === 'price' ? 'اعتمد السعر' : 'اعتمد'),
          h('button', { class: 'btn ghost sm', type: 'button', onclick: async (ev) => {
            ev.target.disabled = true;
            try { await api('opsagents/decide', { method: 'POST', body: { id: s.id, action: 'reject' } }); toast('اترفض'); await draw(); }
            catch (e) { (e && e.cancelled) || toast(tr(e.message), true); ev.target.disabled = false; }
          } }, 'رفض')));
      list.append(card);
    }
  };
  await draw();
};
