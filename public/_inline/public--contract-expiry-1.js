const $ = (id) => document.getElementById(id);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtDate = (v) => { const s = String(v == null ? '' : v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : (s ? s.slice(0, 10) : '—'); };
const fmtAt = (v) => { const s = String(v == null ? '' : v); const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5] : (s ? s.slice(0, 16) : '—'); };
const KINDS = { open: { ar: 'عقد مفتوح', en: 'Open contract' }, signed: { ar: 'عقد موقّع', en: 'Signed contract' } };
const kindLabel = (k) => (KINDS[k] || { ar: k, en: k });
function fail(e) { const el = $('err'); el.style.display = 'block'; el.textContent = String((e && e.message) || e); $('ok').style.display = 'none'; }
function good(t) { const el = $('ok'); el.style.display = 'block'; el.textContent = t; $('err').style.display = 'none'; }
async function api(path, opts) {
  const r = await fetch('/api/contract-sign/' + path, Object.assign({ credentials: 'same-origin', headers: { 'Content-Type': 'application/json' } }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || j.message || ('خطأ ' + r.status));
  return j;
}
async function load() {
  const d = await api('expiry/due');
  const lead = $('lead');
  if (d.lead_days == null) {
    lead.innerHTML = '<span class="pill bad">محتاج إعداد</span> مهلة إشعار انتهاء العقد الموقّع مش مضبوطة — ضبطها من الإعدادات (contract_expiry_lead_days). العقود المفتوحة شغالة بمدة الإشعار اللي في العقد نفسه.';
  } else {
    lead.textContent = 'مهلة العقد الموقّع: ' + d.lead_days + ' يوم قبل الانتهاء. المستحق دلوقتي: ' + (d.rows || []).length + ' عقد.';
  }
  const el = $('due');
  if (!d.rows || !d.rows.length) { el.innerHTML = '<tr><td colspan="7" class="empty">مفيش عقود داخلة مدة الإشعار.</td></tr>'; return; }
  el.innerHTML = d.rows.map((x) => {
    const k = kindLabel(x.kind);
    const st = x.expired ? '<span class="pill bad">انتهى</span>' : '<span class="pill warn">قرب ينتهي</span>';
    return '<tr><td title="' + esc(k.en) + '">' + esc(k.ar) + '</td><td>' + esc(x.contract_no || x.ref) + '</td><td>' + esc(x.client_name || x.client || '—') + '</td><td>' + esc(fmtDate(x.end_date)) + '</td><td>' + (x.expired ? '<span class="pill bad">متأخر ' + Math.abs(x.days_left) + ' يوم</span>' : x.days_left + ' يوم') + '</td><td>' + (x.notice_days == null ? '—' : x.notice_days + ' يوم') + '</td><td>' + st + '</td></tr>';
  }).join('');
}
async function loadLog() {
  const el = $('log');
  const kinds = ['open', 'signed'];
  const rows = [];
  for (const k of kinds) {
    let j; try { j = await api('expiry/notices?kind=' + k + '&ref='); } catch (e) { continue; }
    for (const r of (j.rows || [])) rows.push(r);
  }
  if (!rows.length) { el.innerHTML = '<tr><td colspan="5" class="empty">مفيش تنبيهات مسجّلة بعد.</td></tr>'; return; }
  el.innerHTML = rows.map((r) => {
    const k = kindLabel(r.kind);
    return '<tr><td title="' + esc(k.en) + '">' + esc(k.ar) + '</td><td>' + esc(r.ref) + '</td><td>' + esc(fmtDate(r.due_date)) + '</td><td>' + esc(fmtAt(r.notified_at)) + '</td><td>' + (r.days_left == null ? '—' : r.days_left + ' يوم') + '</td></tr>';
  }).join('');
}
$('sweep').onclick = async () => {
  try {
    const r = await api('expiry/sweep', { method: 'POST' });
    good('الفحص خلص — المستحق: ' + r.due + ' · تنبيهات اتبعتت: ' + r.sent + ' · اتنبّه قبل كده: ' + r.already + (r.need_setting ? ' · ' + r.need_setting.reason : ''));
    load(); loadLog();
  } catch (e) { fail(e); }
};
(async () => { try { await load(); await loadLog(); } catch (e) { fail(e); } })();
