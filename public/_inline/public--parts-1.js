const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => v == null || v === '' ? '—' : new Intl.NumberFormat('en-US').format(Number(v));
function fail(id, e) { const el = $(id || 'err'); el.style.display = 'block'; el.textContent = String((e && e.message) || e); }
async function api(path, opts) {
  const r = await fetch('/api/parts/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('خطأ ' + r.status));
  return j;
}
function rows(tb, list, cells, cols, emptyText) {
  const el = $(tb);
  if (!list || !list.length) { el.innerHTML = '<tr><td colspan="' + cols + '" class="empty">' + emptyText + '</td></tr>'; return; }
  el.innerHTML = list.map((x) => '<tr>' + cells.map((f) => '<td>' + f(x) + '</td>').join('') + '</tr>').join('');
}
async function load() {
  const j = await api('items');
  rows('items', j.rows, [(x) => esc(x.code), (x) => esc(x.name), (x) => '<span class="num">' + num(x.stock) + '</span>', (x) => esc(x.unit || '—'), (x) => num(x.min_qty), (x) => x.below_min === true ? '<span class="pill bad">محتاج طلب</span>' : (x.below_min === false ? '<span class="pill ok">تمام</span>' : '<span class="pill">مفيش حد</span>'), (x) => esc(x.location || '—')], 7, 'مفيش أصناف في المخزون بعد.');
  const r = await api('reorder');
  rows('reorder', r.rows, [(x) => esc(x.name), (x) => num(x.stock), (x) => num(x.min_qty), (x) => num(x.need_order), (x) => esc(x.supplier || '—')], 5, 'مفيش صنف وصل حد إعادة الطلب.');
}
$('m_send').onclick = async () => {
  try {
    await api('issue', { method: 'POST', body: JSON.stringify({ item: $('m_item').value, qty: +$('m_qty').value, truck: $('m_truck').value, operation: $('m_op').value, note: $('m_note').value }) });
    $('merr').style.display = 'none'; $('m_qty').value = ''; $('m_note').value = ''; load();
  } catch (e) { fail('merr', e); }
};
$('i_save').onclick = async () => {
  try {
    await api('items', { method: 'POST', body: JSON.stringify({ code: $('i_code').value, name: $('i_name').value, unit: $('i_unit').value, min_qty: $('i_min').value === '' ? null : +$('i_min').value, reorder_qty: $('i_reorder').value === '' ? null : +$('i_reorder').value }) });
    $('err').style.display = 'none'; load();
  } catch (e) { fail('err', e); }
};
load().catch((e) => fail('err', e));
