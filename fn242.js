async function pageEmployeesAdmin(main) {   // بند ٢٤٢: شاشة إدارة الموظفين — قايمة الموظفين وحالة حساب كل واحد وتعطيل/تفعيل
  let rows = [];
  try { rows = await api('users'); } catch (e) { main.replaceChildren(h('div', { class: 'err' }, tr(e.message))); return; }
  const ui = S.ui.empadm || (S.ui.empadm = { q: '', only: '' });
  const DEPT = { admin: 'الإدارة', executive: 'الإدارة', sales: 'المبيعات', sales_mgr: 'المبيعات', operations: 'العمليات', ops_mgr: 'العمليات', accountant: 'الحسابات', acc_mgr: 'الحسابات', data: 'الموردين والأسطول', fleet_mgr: 'الموردين والأسطول', hr: 'الموارد البشرية', it: 'IT', fin_mgr: 'الحسابات' };
  const draw = () => {
    const q = ui.q.trim().toLowerCase();
    const list = rows.filter((r) => (!q || [r.name, r.username, r.employee].some((x) => String(x || '').toLowerCase().includes(q))) && (!ui.only || (ui.only === 'off' ? !r.active : !!r.active)));
    const on = rows.filter((r) => r.active).length, off = rows.length - on;
    const toggle = async (r) => {
      const to = r.active ? 0 : 1;
      if (!confirm((to ? 'تفعيل' : 'تعطيل') + ' حساب ' + (r.name || r.username) + '؟')) return;
      try { await api('users/' + r.id, { method: 'PUT', body: { active: to } }); toast(to ? 'اتفعّل' : 'اتعطّل'); rows = await api('users'); draw(); } catch (e) { toast(tr(e.message)); }
    };
    main.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'إدارة الموظفين'), h('span', { class: 'sp' }),
      h('input', { type: 'search', placeholder: 'بحث بالاسم أو الكود', value: ui.q, oninput: (e) => { ui.q = e.target.value; draw(); } })),
      h('div', { class: 'chips' }, h('button', { class: 'chip' + (!ui.only ? ' on' : ''), onclick: () => { ui.only = ''; draw(); } }, 'الكل (' + rows.length + ')'),
        h('button', { class: 'chip' + (ui.only === 'on' ? ' on' : ''), onclick: () => { ui.only = 'on'; draw(); } }, 'حساب شغال (' + on + ')'),
        h('button', { class: 'chip' + (ui.only === 'off' ? ' on' : ''), onclick: () => { ui.only = 'off'; draw(); } }, 'حساب متعطّل (' + off + ')')),
      list.length ? h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['كود الموظف', 'الاسم', 'اسم المستخدم', 'الدور', 'القسم', 'حالة الحساب', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, list.map((r) => h('tr', {},
          h('td', { dir: 'ltr' }, r.employee || '—'), h('td', {}, r.name || ''), h('td', { dir: 'ltr' }, r.username),
          h('td', {}, (S.meta.roles && S.meta.roles[r.role]) || r.role), h('td', {}, DEPT[r.role] || '—'),
          h('td', {}, h('b', { style: 'color:' + (r.active ? 'var(--ok-fg,#1e7b34)' : 'var(--bad-fg,#b3261e)') }, r.active ? 'شغال' : 'متعطّل')),
          h('td', {}, h('button', { class: 'btn ghost sm', onclick: () => toggle(r) }, r.active ? 'تعطيل' : 'تفعيل')))))))
        : h('p', { class: 'muted' }, 'مفيش موظفين مطابقين للبحث.'));
  };
  draw();
}
