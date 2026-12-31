const $ = (id) => document.getElementById(id);
const err = (m) => { $('err').textContent = m || ''; };
const SCOPES = { 'فرد': { ar: 'مالك فرد', en: 'Individual owner' }, 'عام': { ar: 'مورد عام', en: 'Fleet supplier' }, 'خدمة': { ar: 'مزود خدمة', en: 'Service provider' } };
const SCOPE_LBL = (v) => (v ? (SCOPES[v] || { ar: v }).ar : 'كل التصنيفات');
const OP_LBL = { '=': { ar: 'يساوي', en: 'equals' }, '>=': { ar: 'أكبر من أو يساوي', en: 'greater or equal' }, '<=': { ar: 'أصغر من أو يساوي', en: 'less or equal' }, exists: { ar: 'موجود', en: 'exists' }, in: { ar: 'واحد من', en: 'one of' } };
const OP = (v) => (OP_LBL[v] || { ar: v, en: v });
const KINDS = { '*': 'كل الأنواع', driver: 'سائق', supplier: 'مورد', client: 'عميل', agent: 'وكيل' };
const LEVEL = { mandatory: { ar: 'إجباري', en: 'Mandatory', cls: 'm' }, preferred: { ar: 'تفضيلي', en: 'Preferred', cls: 'p' }, blocking: { ar: 'مانع', en: 'Blocking', cls: 'b' } };
const DEC = { accept: { ar: 'مقبول', en: 'Accept', cls: 'ok' }, hold: { ar: 'موقوف على شروط', en: 'Hold', cls: 'bad' }, reject: { ar: 'مرفوض', en: 'Reject', cls: 'bad' } };
async function api(p, opts) {
  const r = await fetch('/api/' + p, Object.assign({ headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
const FIELD_NAME = {
  doc_ok: { ar: 'مستند معتمد', en: 'Approved document' }, doc_uploaded: { ar: 'مستند مرفوع', en: 'Uploaded document' },
  phone: { ar: 'رقم موبايل صحيح', en: 'Phone number' }, email: { ar: 'بريد إلكتروني', en: 'Email' },
  trucks_count: { ar: 'عدد العربيات', en: 'Trucks count' }, supplier_class: { ar: 'تصنيف المورد', en: 'Supplier class' },
  client_class: { ar: 'تصنيف العميل', en: 'Client class' }, agent: { ar: 'مسجّل تحت وكيل', en: 'Registered under agent' },
  note_filled: { ar: 'ملاحظات المتقدم', en: 'Candidate note' },
};
let L = null;
const F = (k) => { const x = L && (L.fields || []).find((y) => y.key === k); return (x && x.label) || (FIELD_NAME[k] && FIELD_NAME[k].ar) || 'حقل'; };
const FEN = (k) => (FIELD_NAME[k] && FIELD_NAME[k].en) || '';
async function load() {
  err('');
  try {
    L = await api('cand-rules');
    $('level').innerHTML = L.levels.map((x) => `<option value="${x.key}">${x.label}</option>`).join('');
    $('field').innerHTML = L.fields.map((x) => `<option value="${x.key}">${x.label}</option>`).join('');
    $('op').innerHTML = L.ops.map((x) => `<option value="${x}">${OP(x).ar}</option>`).join('');
    $('rows').innerHTML = L.rules.map((r) => `<tr>
      <td>${KINDS[r.kind] || r.kind}</td>
      <td title="Supplier class">${SCOPE_LBL(r.scope)}</td>
      <td><span class="pill ${(LEVEL[r.level] || {}).cls || ''}" title="${(LEVEL[r.level] || {}).en || ''}">${(LEVEL[r.level] || {}).ar || r.level}</span></td>
      <td title="${FEN(r.field)}">${F(r.field)}</td><td title="${OP(r.op).en}">${OP(r.op).ar}</td><td>${r.value || '—'}</td><td>${r.weight || '—'}</td><td>${r.note || '—'}</td>
      <td><button class="ghost" data-t="${r.id}" data-a="${r.active ? 0 : 1}">${r.active ? 'إطفاء' : 'تفعيل'}</button></td></tr>`).join('') || '<tr><td colspan="9" class="muted">مفيش شروط</td></tr>';
  } catch (e) { err(e.message); }
}
$('f').addEventListener('submit', async (e) => {
  e.preventDefault(); err('');
  try {
    await api('cand-rules', { method: 'POST', body: JSON.stringify({ kind: $('kind').value, scope: $('scope').value || null, level: $('level').value, field: $('field').value, op: $('op').value, value: $('value').value || null, weight: $('weight').value || 10, note: $('note').value }) });
    $('value').value = ''; $('note').value = '';
    await load();
  } catch (e2) { err(e2.message); }
});
$('chk').addEventListener('submit', async (e) => {
  e.preventDefault(); err('');
  try {
    const r = await api('cand-rules/check/' + encodeURIComponent($('sid').value.trim()));
    const dec = DEC[r.decision] || { ar: r.decision, en: r.decision, cls: '' };
    const miss = (r.mandatory_missing || []).map((x) => x.note || x.value || x.field);
    const block = (r.blocking_hits || []).map((x) => x.note || x.field);
    const hits = (r.preferred_hits || []).map((x) => (x.value || x.field) + ' (+' + x.weight + ')');
    $('result').innerHTML = `<div class="cards">
      <div class="card"><span>القرار</span><b class="${dec.cls}" title="${dec.en}">${dec.ar}</b></div>
      <div class="card"><span>النسبة</span><b>${r.percent}%</b><div class="bar" style="margin-top:6px"><i style="width:${r.percent}%"></i></div></div>
      <div class="card"><span>شروط ناقصة</span><b class="${miss.length ? 'bad' : ''}">${miss.length}</b></div>
      <div class="card"><span>شروط مانعة</span><b class="${block.length ? 'bad' : ''}">${block.length}</b></div>
    </div>
    <p class="muted">ناقص: ${miss.join('، ') || 'مفيش'} · مانع: ${block.join('، ') || 'مفيش'} · تفضيلي متحقق: ${hits.join('، ') || 'مفيش'}</p>`;
  } catch (e2) { $('result').innerHTML = ''; err(e2.message); }
});
document.addEventListener('click', async (e) => {
  const id = e.target && e.target.getAttribute && e.target.getAttribute('data-t');
  if (!id) return;
  try { await api('cand-rules/' + id + '/toggle', { method: 'POST', body: JSON.stringify({ active: e.target.getAttribute('data-a') === '1' }) }); await load(); } catch (e2) { err(e2.message); }
});
load();
