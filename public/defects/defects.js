const $ = (id) => document.getElementById(id);
const err = (m) => { $('err').textContent = m || ''; };
const SCOPE = { own: { ar: 'عربياتي', en: 'My trucks' }, managed: { ar: 'عربيات الغير', en: 'Managed trucks' } };
const STATUS = { 'مفتوح': { ar: 'مفتوح', en: 'Open', cls: 'open' }, 'قيد الإصلاح': { ar: 'قيد الإصلاح', en: 'Under repair', cls: 'fix' }, 'تم الإصلاح': { ar: 'تم الإصلاح', en: 'Repaired', cls: 'done' }, 'ملغي': { ar: 'ملغي', en: 'Cancelled', cls: '' } };
const toISO = (v) => { const m = String(v || '').trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const fmtDate = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}/${m[2]}/${m[1]}` : (iso || '—'); };
const money = (v) => (v == null ? 'غير مقيّم' : Number(v).toLocaleString('en-US') + ' ج.م');
async function api(p, opts) {
  const r = await fetch('/api/' + p, Object.assign({ headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
let BASE = 'portal/truck-defects';
async function boot() {
  err('');
  try {
    let trucks = [];
    try { const s = await api('portal/car-account'); trucks = (s.trucks || []).map((t) => ({ code: t.truck, plate: t.plate, group: t.group })); }
    catch (e) { BASE = 'agent/truck-defects'; const s = await api('agent/car-account'); trucks = (s.trucks || []).map((t) => ({ code: t.truck, plate: t.plate, group: t.group })); }
    $('truck').innerHTML = trucks.map((t) => `<option value="${t.code}">${t.plate || t.code} — ${(SCOPE[t.group] || {}).ar || ''}</option>`).join('');
    const d = await api(BASE);
    $('kind').innerHTML = d.kinds.map((k) => `<option>${k}</option>`).join('');
    $('status').innerHTML = d.statuses.map((s) => `<option>${s}</option>`).join('');
    render(d);
  } catch (e) { err(e.message); }
}
function render(d) {
  $('rows').innerHTML = (d.defects || []).map((x) => {
    const st = STATUS[x.status] || { ar: x.status, en: x.status, cls: '' };
    return `<tr>
      <td>${x.plate || x.truck}</td>
      <td title="${(SCOPE[x.group] || {}).en || ''}">${(SCOPE[x.group] || {}).ar || '—'}</td>
      <td>${x.kind}</td><td>${fmtDate(x.date)}</td><td>${x.workshop || '—'}</td>
      <td class="${x.cost == null ? 'muted' : ''}">${money(x.cost)}</td>
      <td><span class="pill ${st.cls}" title="${st.en}">${st.ar}</span></td>
      <td>${x.attachment ? '📎 ' + x.attachment.name : '—'}</td>
      <td>${x.status !== 'تم الإصلاح' ? `<button class="ghost" data-close="${x.id}">تم الإصلاح</button>` : ''}</td></tr>`;
  }).join('') || '<tr><td colspan="9" class="muted">مفيش أعطال مسجلة</td></tr>';
  $('note2').textContent = d.note || '';
}
$('f').addEventListener('submit', async (e) => {
  e.preventDefault(); err('');
  try {
    const body = { truck: $('truck').value, kind: $('kind').value, date: toISO($('date').value) || undefined, workshop: $('workshop').value, cost: $('cost').value === '' ? null : $('cost').value, status: $('status').value, note: $('note').value };
    await api(BASE, { method: 'POST', body: JSON.stringify(body) });
    $('workshop').value = ''; $('cost').value = ''; $('note').value = '';
    render(await api(BASE));
  } catch (e2) { err(e2.message); }
});
document.addEventListener('click', async (e) => {
  const id = e.target && e.target.getAttribute && e.target.getAttribute('data-close');
  if (!id) return;
  try { await api(BASE + '/' + id, { method: 'PUT', body: JSON.stringify({ status: 'تم الإصلاح' }) }); render(await api(BASE)); } catch (e2) { err(e2.message); }
});
boot();
