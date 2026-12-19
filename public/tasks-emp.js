'use strict';
// tasks-emp.js — عرض «بالموظف» جوه شاشة المهام: كارت لكل موظف بأرقامه واتجاه عمله.
// المصدر: /api/tasks/by-emp (قراءة فقط من tasks: assignee · status · proof_kind · updated_at).
// ألوان الهوية بس (كحلي #1B2A31 وأبيض)، بيشتغل في المود الفاتح والغامق، والدوس على الكارت يفلتر اللوحة على بنوده.
(function () {
  const NAVY = '#1B2A31';
  const STAGES = ['جديدة', 'تم التنفيذ — بانتظار التوثيق', 'بانتظار مراجعة كلود', 'بانتظار اعتمادك', 'معتمد'];
  const fmtD = (s) => { if (!s) return '—'; const d = new Date(s); return isNaN(d) ? String(s).slice(0, 16) : d.toLocaleString('sv-SE', { timeZone: 'Africa/Cairo' }).slice(0, 16); };
  const T = (k, ...v) => { let out = String(tr(k)), i = 0; return out.replace(/\{\d*\}/g, () => (v[i++] == null ? '' : v[i - 1])); };
  const pill = (n, l, on) => h('div', { style: 'flex:1;min-width:64px;text-align:center;border:1px solid ' + NAVY + ';border-radius:9px;padding:4px 6px;background:' + (on ? NAVY : 'transparent') + ';color:' + (on ? '#fff' : 'var(--ink)') },
    h('div', { style: 'font-weight:700;font-size:15px' }, String(n)), h('div', { style: 'font-size:10.5px;opacity:.85' }, l));

  async function tasksByEmpView(main, opts) {
    const ui = opts.ui || {};
    const box = h('div', {}, h('p', { class: 'muted' }, 'بيتحمل…'));
    const err = h('div', { class: 'err' });
    let d = null;
    const load = async () => {
      try { d = await api('tasks/by-emp'); } catch (e) { err.textContent = tr(e.message || 'تعذر التحميل'); box.replaceChildren(); return; }
      err.textContent = '';
      const rows = (d.rows || []);
      if (!rows.length) { box.replaceChildren(h('p', { class: 'muted' }, 'مفيش مهام مسندة لحد.')); return; }
      const grid = h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:12px' }, rows.map((r) => {
        const card = h('div', { role: 'button', tabindex: '0', title: 'اضغط لعرض بنود ' + r.name + ' على اللوحة', style: 'border:1px solid ' + NAVY + ';border-radius:12px;padding:12px;background:var(--card);cursor:pointer;display:flex;flex-direction:column;gap:8px' },
          h('div', { style: 'display:flex;align-items:center;gap:8px;flex-wrap:wrap' },
            h('b', { style: 'font-size:15px;color:var(--ink)' }, r.name),
            r.role ? h('span', { style: 'background:' + NAVY + ';color:#fff;border-radius:8px;padding:1px 8px;font-size:11.5px' }, tr(r.role)) : null,
            h('span', { style: 'flex:1' }),
            h('span', { class: 'muted', style: 'font-size:11.5px' }, T('إجمالي {}', r.total))),
          h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' },
            STAGES.map((st) => pill(r.stages[st] || 0, st, false))),
          h('div', { style: 'font-size:12.5px;color:var(--ink)' },
            h('b', {}, 'بلا دليل: '),
            r.no_proof_count ? h('span', { style: 'font-weight:700' }, r.no_proof.join('، ') + (r.no_proof_count > r.no_proof.length ? T(' و{} غيرهم', r.no_proof_count - r.no_proof.length) : '')) : h('span', { class: 'muted' }, 'مفيش')),
          h('div', { class: 'muted', style: 'font-size:12px' }, 'آخر حركة: ' + (r.last ? (fmtD(r.last.at) + ' · ' + r.last.code + ' ' + r.last.title).slice(0, 90) : '—')),
          h('div', { style: 'border-inline-start:3px solid ' + NAVY + ';padding-inline-start:8px;font-size:12.5px' },
            h('b', {}, r.direction.stage), h('span', {}, ' — ' + r.direction.text)));
        const go = () => { ui.who = r.name; ui.view = 'board'; if (typeof opts.draw === 'function') opts.draw(); };
        card.onclick = go;
        card.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
        return card;
      }));
      box.replaceChildren(grid);
    };
    main.replaceChildren(
      h('div', { class: 'head' }, h('h2', {}, 'المهام — بالموظف'),
        h('span', { class: 'sp' }),
        h('button', { class: 'btn ghost sm', onclick: () => load() }, 'تحديث')),
      h('p', { class: 'muted', style: 'margin:0 0 8px' }, 'كل موظف بأرقامه: بنوده في كل مرحلة، واللي بلا دليل بالرقم، وآخر حركة عملها، والمرحلة اللي واقف فيها والمستني منه. الدوس على الكارت يفلتر اللوحة على بنوده.'),
      err, box);
    await load();
  }
  window.tasksByEmpView = tasksByEmpView;
})();
