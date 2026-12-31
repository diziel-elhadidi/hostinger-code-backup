const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => v == null || v === '' ? '—' : new Intl.NumberFormat('en-US').format(Number(v));
const fmtDate = (v) => { const s = String(v == null ? '' : v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : (s ? s.slice(0, 10) : '—'); };
function fail(e) { const el = $('err'); el.style.display = 'block'; el.textContent = String((e && e.message) || e); }
async function api(path, opts) {
  const r = await fetch('/api/key-accounts/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('خطأ ' + r.status));
  return j;
}
async function load() {
  const j = await api('report');
  $('kpis').innerHTML = [['عملاء', j.totals.clients], ['نقلات', j.totals.trips], ['إيراد', num(j.totals.revenue)], ['في الموعد', j.totals.on_time], ['متأخرة', j.totals.late]]
    .map(([k, v]) => '<div class="kpi"><b class="num">' + (typeof v === 'number' ? num(v) : v) + '</b><span>' + k + '</span></div>').join('');
  $('rule').textContent = j.rule || '';
  const el = $('rows');
  if (!j.rows || !j.rows.length) { el.innerHTML = '<tr><td colspan="7" class="empty">مفيش عملاء بتصنيف كبار عملاء لحد الآن — ضيف التصنيف تحت وحدّده على العميل.</td></tr>'; }
  else el.innerHTML = j.rows.map((x) => '<tr><td>' + esc(x.name || x.client) + '</td><td><span class="pill ok">' + esc(x.tier || '—') + '</span></td><td class="num">' + num(x.trips) + '</td><td class="num">' + num(x.revenue) + '</td><td class="num">' + num(x.avg_price) + '</td><td class="num">' + (x.on_time_pct == null ? '—' : num(x.on_time_pct) + '%') + '</td><td>' + esc(x.last_trip ? fmtDate(x.last_trip) : '—') + '</td></tr>').join('');
  const t = await api('tiers');
  const have = (t.tiers || []).length;
  $('tiers').innerHTML = have ? t.tiers.map((n) => '<span class="pill ok">' + esc(n) + '</span>').join(' ') : '<span class="pill bad">مفيش تصنيفات مضبوطة</span>';
  $('nonote').textContent = have ? '' : 'مفيش تصنيفات كبار عملاء لحد الآن — وده معناه إن مفيش عميل كبير في النظام (الجدول فوق هيفضل فاضي). ضيف تصنيف تحت، وبعدها حدّده على العميل من شاشة العميل.';
}
$('t_save').onclick = async () => {
  try { await api('tiers', { method: 'POST', body: JSON.stringify({ name: $('t_name').value, priority: +$('t_pri').value || 1 }) }); $('err').style.display = 'none'; load(); }
  catch (e) { fail(e); }
};
load().catch(fail);
