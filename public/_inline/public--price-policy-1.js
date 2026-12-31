const $ = (id) => document.getElementById(id);
const money = (v) => v == null || v === '' ? '—' : new Intl.NumberFormat('en-US').format(Number(v));
const fmtDate = (v) => { const s = String(v == null ? '' : v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : (s ? s.slice(0, 10) : '—'); };
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function fail(e) { const el = $('err'); el.style.display = 'block'; el.textContent = String((e && e.message) || e); }
async function api(path, opts) {
  const r = await fetch('/api/price-policy/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('خطأ ' + r.status));
  return j;
}
function rows(tb, list, cells, emptyText) {
  const el = $(tb);
  // PRICE-POLICY-ROWS-PRINTS-JS: cells مصفوفة دوال — colspan لازم عددها، مش المصفوفة نفسها (كانت بتطبع كود جافاسكربت).
  if (!list || !list.length) { const n = Array.isArray(cells) ? cells.length : (Number(cells) || 1); el.innerHTML = '<tr><td colspan="' + n + '" class="empty">' + emptyText + '</td></tr>'; return; }
  el.innerHTML = list.map((x) => '<tr>' + cells.map((f) => '<td>' + f(x) + '</td>').join('') + '</tr>').join('');
}
async function loadFloors() {
  const j = await api('floors');
  rows('floors', j.rows, [(x) => esc(x.from_place || 'أي'), (x) => esc(x.to_place), (x) => esc(x.truck || 'أي'), (x) => '<span class="num">' + money(x.min_price) + '</span>', (x) => esc(x.unit || '—'), (x) => esc(x.note || '')], 'مفيش حدود مسجّلة — سجّل حد لكل خط مهم.');
}
async function loadSpecial() {
  const j = await api('client');
  rows('special', j.rows, [(x) => esc(x.client), (x) => esc(x.from_place || 'أي'), (x) => esc(x.to_place), (x) => '<span class="num">' + money(x.price) + '</span>', (x) => esc(x.note || '')], 'مفيش أسعار خاصة مسجّلة.');
}
async function loadDev() {
  const j = await api('deviation');
  rows('dev', (j.rows || []).slice(0, 40), [(x) => esc(fmtDate(x.at)), (x) => esc(x.offer || '—'), (x) => esc(x.client_name || x.client || '—'), (x) => esc((x.from || '') + ' ← ' + (x.to || '')), (x) => money(x.price), (x) => money(x.reference), (x) => (x.deviation == null ? '—' : '<span class="pill ' + (x.deviation < 0 ? 'bad' : 'ok') + '">' + money(x.deviation) + '</span>'), (x) => (x.deviation_pct == null ? '—' : x.deviation_pct + '%')], 'مفيش سجلات أسعار للمقارنة.');
}
$('f_save').onclick = async () => {
  try {
    if (!$('f_to').value.trim()) return fail({ message: 'الوجهة مطلوبة' });
    if (!(+$('f_min').value > 0)) return fail({ message: 'الحد الأدنى لازم يكون أكبر من صفر' });
    await api('floors', { method: 'POST', body: JSON.stringify({ from_place: $('f_from').value, to_place: $('f_to').value, truck: $('f_truck').value, min_price: +$('f_min').value, unit: $('f_unit').value }) });
    $('err').style.display = 'none'; loadFloors();
  } catch (e) { fail(e); }
};
$('s_save').onclick = async () => {
  try {
    await api('client', { method: 'POST', body: JSON.stringify({ client: $('s_client').value, from_place: $('s_from').value, to_place: $('s_to').value, price: +$('s_price').value }) });
    $('err').style.display = 'none'; loadSpecial();
  } catch (e) { fail(e); }
};
// ٢٣ ديسمبر ٢٠٢٦ (قرار محمد): عمولة الوكيل بتتقرا من الإعداد (/api/price-policy/settings) — مفيش رقم مكتوب في الصفحة.
async function loadAgentComm() {
  const el = $('agent_comm');
  try {
    const j = await api('settings');
    const a = j && j.agent_commission;
    if (!a || a.value == null) { el.textContent = 'عمولة الوكيل: —'; return; }
    el.textContent = 'عمولة الوكيل: ' + a.ar + ' من قيمة النقلة بعد خصم قسط التأمين — ' + (a.note_ar || '');
  } catch (e) { el.textContent = 'عمولة الوكيل: —'; }
}
Promise.all([loadFloors(), loadSpecial(), loadDev(), loadAgentComm()]).catch(fail);
