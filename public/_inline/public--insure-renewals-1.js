const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtDate = (v) => { const s = String(v == null ? '' : v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : (s ? s.slice(0, 10) : '—'); };
// الخانة بتتكتب وتتقري dd/mm/yyyy — والمخزّن تاريخ ISO
function toISO(v) { const s = String(v || '').trim(); if (!s) return ''; const m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/); if (!m) return ''; const d = m[1].padStart(2, '0'), mo = m[2].padStart(2, '0'); return m[3] + '-' + mo + '-' + d; }
function fail(id, e) { const el = $(id || 'err'); el.style.display = 'block'; el.textContent = String((e && e.message) || e); }
async function api(path, opts) {
  const r = await fetch('/api/insure-renewals/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('خطأ ' + r.status));
  return j;
}
async function load() {
  const d = await api('due');
  if (d.lead_days == null) { $('lead').innerHTML = '<span class="pill bad">محتاج إعداد</span> مهلة التجديد مش مضبوطة — ضبطها من الإعدادات (insure_renew_lead_days).'; }
  else $('lead').textContent = 'المهلة: ' + d.lead_days + ' يوم قبل الانتهاء. المستحق دلوقتي: ' + (d.rows || []).length + ' وحدة.';
  const el = $('due');
  if (!d.rows || !d.rows.length) el.innerHTML = '<tr><td colspan="6" class="empty">مفيش وحدات داخلة المهلة.</td></tr>';
  else el.innerHTML = d.rows.map((x) => '<tr><td>' + esc(x.unit_code) + '</td><td>' + esc(x.plate || '—') + '</td><td>' + esc(x.policy_no || 'غير مسجّلة') + '</td><td>' + esc(x.company || '—') + '</td><td>' + esc(fmtDate(x.exp)) + '</td><td>' + (x.expired ? '<span class="pill bad">منتهية</span>' : '<span class="pill warn">' + x.days_left + ' يوم</span>') + '</td></tr>').join('');
  const j = await api('');
  const lg = $('log');
  if (!j.rows || !j.rows.length) lg.innerHTML = '<tr><td colspan="7" class="empty">مفيش تجديدات مسجّلة.</td></tr>';
  else lg.innerHTML = j.rows.map((x) => '<tr><td>' + esc(x.unit_code) + '</td><td>' + esc(x.old_policy_no || '—') + '</td><td>' + esc(fmtDate(x.old_exp)) + '</td><td>' + (x.status === 'renewed' ? '<span class="pill" style="background:#e7f4f0;color:#0f6d5c">تم</span>' : '<span class="pill warn">مستحق</span>') + '</td><td>' + esc(x.new_policy_no || '—') + '</td><td>' + esc(x.new_exp ? fmtDate(x.new_exp) : '—') + '</td><td>' + esc(x.renewed_by || '—') + '</td></tr>').join('');
}
$('r_save').onclick = async () => {
  try {
    await api('renew', { method: 'POST', body: JSON.stringify({ unit_table: $('r_table').value, unit_code: $('r_unit').value, policy_no: $('r_policy').value, company: $('r_company').value, exp: toISO($('r_exp').value), amount: $('r_amount').value === '' ? null : +$('r_amount').value }) });
    $('rerr').style.display = 'none'; load();
  } catch (e) { fail('rerr', e); }
};
load().catch((e) => fail('err', e));
