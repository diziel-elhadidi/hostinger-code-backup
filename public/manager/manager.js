const $ = (id) => document.getElementById(id);
const err = (m) => { $('err').textContent = m || ''; };
async function api(path, opts) {
  const r = await fetch('/api/' + path, Object.assign({ headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
const num = (v) => (v == null ? '—' : v);
// كل قيمة ليها عربي وإنجليزي (قاعدة محمد): العربي بيتعرض والإنجليزي في التلميح
const SCOPE = { team: { ar: 'الفريق', en: 'Team' }, reports: { ar: 'التقارير', en: 'Reports' }, tasks: { ar: 'المهام', en: 'Tasks' }, approvals: { ar: 'الاعتمادات', en: 'Approvals' } };
const SCOPE_AR = (k) => (SCOPE[k] ? SCOPE[k].ar : k);
const SCOPE_EN = (k) => (SCOPE[k] ? SCOPE[k].en : k);
const ST = { active: { ar: 'شغال', en: 'Active' }, ended: { ar: 'منتهي', en: 'Ended' }, notstarted: { ar: 'لسه ما بدأش', en: 'Not started' }, revoked: { ar: 'مسحوب', en: 'Revoked' } };
// التاريخ بيتعرض يوم/شهر/سنة — والمدخل النصي بيتحول لـYYYY-MM-DD قبل الإرسال
const toISO = (v) => { const m = String(v || '').trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const fmtDate = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '—'); };
// أي فعل في «آخر حركة» بيتعرض بتسمية عربي وإنجليزي — مفيش كود داخلي في الواجهة
const ACTION = {
  login: { ar: 'دخول', en: 'Sign in' }, logout: { ar: 'خروج', en: 'Sign out' },
  offer_edit: { ar: 'تعديل طلب', en: 'Offer edited' }, offer_create: { ar: 'طلب جديد', en: 'Offer created' },
  party_update: { ar: 'تحديث طرف', en: 'Party updated' }, car_entry: { ar: 'قيد على عربية', en: 'Truck entry' },
  ship_approve: { ar: 'موافقة شحنة', en: 'Shipment approved' }, ship_reject: { ar: 'رفض شحنة', en: 'Shipment rejected' },
  team_create: { ar: 'إضافة عضو فريق', en: 'Team member added' }, mgr_delegate: { ar: 'تفويض', en: 'Delegation' },
};
const ACT = (k) => ACTION[k] || { ar: 'حركة على النظام', en: 'System activity' };
const fmtWhen = (a) => { if (!a) return 'مفيش'; const d = String(a.at || ''); const [day, time] = d.split(' '); return (day || '') + (time ? ' · ' + time : ''); };
// UJ-MGR-1: الفترة (من/إلى) — الشاشة كانت بتطلب manager/screen من غير فترة فمفيش تقرير لفترة خالص
const isoToday = () => new Date().toISOString().slice(0, 10);
const isoMinus = (days) => { const d = new Date(); d.setUTCDate(d.getUTCDate() - days); return d.toISOString().slice(0, 10); };
const period = () => {
  const f = toISO($('pfrom').value) || isoMinus(29);
  const t = toISO($('pto').value) || isoToday();
  return { from: f, to: t };
};
$('pfrom').value = fmtDate(isoMinus(29)); $('pto').value = fmtDate(isoToday());
$('periodForm').addEventListener('submit', (e) => { e.preventDefault(); const p = period(); if (p.to < p.from) { err('تاريخ النهاية قبل البداية'); return; } load(); });
async function load() {
  err('');
  try {
    const me = await api('manager/me');
    if (!me.manager) { err('الشاشة دي لمدراء الأقسام والإدارة العليا.'); return; }
    $('who').textContent = (me.dept_label || '') + (me.delegated_from ? ' · مفوَّض من ' + me.delegated_from : '');
    const p = period();
    $('periodNote').textContent = 'الفترة: ' + fmtDate(p.from) + ' ← ' + fmtDate(p.to);
    const s = await api('manager/screen?from=' + encodeURIComponent(p.from) + '&to=' + encodeURIComponent(p.to));
    $('totals').innerHTML = [
      ['أعضاء الفريق', s.totals.members], ['مهام مفتوحة', s.totals.tasks_open], ['متأخرة', s.totals.tasks_overdue],
      ['خلصت (30 يوم)', s.totals.tasks_done], ['نقلات جارية', s.totals.ops_active], ['متابعات مفتوحة', s.totals.followups_open],
    ].map(([k, v]) => `<div class="card"><span>${k}</span><b class="${k === 'متأخرة' && v > 0 ? 'bad' : ''}">${num(v)}</b></div>`).join('');
    $('team').innerHTML = s.team.map((m) => `<tr>
      <td>${m.name}${m.lead ? ' <small class="muted">(مدير)</small>' : ''}</td>
      <td>${num(m.tasks_open)}</td><td class="${m.tasks_overdue > 0 ? 'bad' : ''}">${num(m.tasks_overdue)}</td>
      <td>${num(m.tasks_done)}</td><td>${num(m.ops_active)}</td><td>${num(m.ops_delivered)}</td>
      <td>${num(m.followups_open)}</td><td class="muted" title="${m.last_action ? ACT(m.last_action.action).en : ''}">${fmtWhen(m.last_action)}${m.last_action ? ' · ' + ACT(m.last_action.action).ar : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">مفيش أعضاء في قسمك</td></tr>';
    $('teamNote').textContent = 'الأرقام من المهام والنقلات والمتابعات المسجلة على النظام.';
    // UJ-MGR-2: التقرير نفسه — كان فيه مسار manager/reports على السيرفر ومفيش شاشة بتناديه
    const rep = await api('manager/reports?from=' + encodeURIComponent(p.from) + '&to=' + encodeURIComponent(p.to));
    $('reports').innerHTML = (rep.rows || []).map((m) => `<tr>
      <td>${m.name}</td><td>${num(m.tasks_done)}</td><td>${num(m.tasks_open)}</td><td class="${m.tasks_overdue > 0 ? 'bad' : ''}">${num(m.tasks_overdue)}</td>
      <td>${num(m.ops_delivered)}</td><td>${num(m.ops_active)}</td><td>${num(m.followups_open)}</td>
      <td>${m.productivity == null ? '—' : m.productivity + '%'}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">مفيش بيانات في الفترة دي</td></tr>';
    $('repNote').textContent = 'من ' + fmtDate(rep.from) + ' إلى ' + fmtDate(rep.to) + ' — ' + (rep.note || '');
    // UJ-MGR-6: متابعة الفريق — مسار manager/team كان موجود والشاشة مكانتش بتناديه
    const ft = await api('manager/team');
    const why = (m) => {
      const w = [];
      if (m.tasks_overdue > 0) w.push('مهام متأخرة');
      if (!m.last_action) w.push('مفيش أي نشاط مسجّل');
      else if (String(m.last_action.at || '') < isoToday().slice(0, 7)) w.push('آخر حركة قبل الشهر ده');
      return w.join(' · ') || 'متابعة دورية';
    };
    $('attention').innerHTML = (ft.attention || []).map((m) => `<tr>
      <td>${m.name}</td><td>${why(m)}</td><td class="${m.tasks_overdue > 0 ? 'bad' : ''}">${num(m.tasks_overdue)}</td>
      <td class="muted" title="${m.last_action ? ACT(m.last_action.action).en : ''}">${fmtWhen(m.last_action)}</td></tr>`).join('')
      || '<tr><td colspan="4" class="ok">مفيش حد محتاج وقفة دلوقتي</td></tr>';
    $('delegate').innerHTML = s.team.filter((m) => !m.lead).map((m) => `<option value="${m.username}">${m.name}</option>`).join('');
    $('from').value = ''; $('to').value = '';
    $('scope').innerHTML = s.scopes.map((x) => `<option value="${x.key}">${x.label}</option>`).join('');
    renderDels(s.delegations);
  } catch (e) { err(e.message); }
}
function renderDels(list) {
  const now = new Date().toISOString().slice(0, 10);
  $('dels').innerHTML = (list || []).map((d) => {
    const st = d.revoked_at ? ST.revoked : d.active ? ST.active : (String(d.to_date) < now ? ST.ended : ST.notstarted);
    const who = d.delegate_name || d.delegate;
    return `<tr>
    <td>${who}</td><td>${fmtDate(d.from_date)}</td><td>${fmtDate(d.to_date)}</td>
    <td title="${d.scopes.map(SCOPE_EN).join(' · ')}">${d.scopes.map(SCOPE_AR).join(' · ')}</td>
    <td class="${st === ST.active ? 'ok' : 'muted'}" title="${st.en}${d.reason ? ' — ' + d.reason : ''}">${st.ar}</td>
    <td>${d.active ? `<button data-revoke="${d.id}">اسحب</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">مفيش تفويضات</td></tr>';
}
$('delForm').addEventListener('submit', async (e) => {
  e.preventDefault(); err('');
  try {
    const f = toISO($('from').value), t = toISO($('to').value);
    if (!f || !t) { err('التواريخ بصيغة يوم/شهر/سنة — مثال 22/12/2026'); return; }
    await api('manager/delegations', { method: 'POST', body: JSON.stringify({ delegate: $('delegate').value, from_date: f, to_date: t, scopes: [$('scope').value], reason: $('reason').value }) });
    $('reason').value = ''; load();
  } catch (e2) { err(e2.message); }
});
document.addEventListener('click', async (e) => {
  const id = e.target && e.target.getAttribute && e.target.getAttribute('data-revoke');
  if (!id) return;
  try { await api('manager/delegations/' + id + '/revoke', { method: 'POST', body: '{}' }); load(); } catch (e2) { err(e2.message); }
});
load();
