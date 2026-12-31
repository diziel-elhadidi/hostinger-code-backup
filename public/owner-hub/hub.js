const $ = (id) => document.getElementById(id);
const err = (m) => { $('err').textContent = m || ''; };
const dash = (v) => (v === null || v === undefined || v === '' ? '—' : v);
// UI-121: أي قيمة جاية من السيرفر بتتدخل قالب HTML لازم تتنضف — الأسماء واللوحات بيكتبها المستخدم.
const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dashE = (v) => esc(dash(v));
const fmtDate = (s) => { if (!s) return '—'; const m = String(s).slice(0, 10).split('-'); return m.length === 3 ? `${m[2]}/${m[1]}/${m[0]}` : '—'; };
const fmtTime = (s) => { if (!s) return '—'; const d = new Date(s); if (isNaN(d)) return '—'; const p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
const money = (v) => (v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('en-US') + ' ج.م');
const left = (mins) => {
  if (mins === null || mins === undefined) return '—';
  if (mins <= 0) return 'خلص';
  if (mins >= 1440) return '<span class="num">' + Math.floor(mins / 1440) + '</span> يوم';
  if (mins >= 60) return '<span class="num">' + Math.floor(mins / 60) + '</span> ساعة';
  return '<span class="num">' + mins + '</span> دقيقة';
};
const ST = { pending: { ar: 'منتظر رد', c: 'p-warn' }, accepted: { ar: 'مقبول', c: 'p-ok' }, rejected: { ar: 'مرفوض', c: 'p-bad' }, expired: { ar: 'منتهي', c: 'p-bad' }, cancelled: { ar: 'ملغي', c: 'p-bad' } };

async function api(p, opts) {
  const r = await fetch('/api/' + p, Object.assign({ headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, credentials: 'same-origin' }, opts || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}
const curMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
let REQ_ROWS = [];   // UI-120: صفوف طلبات السواقين — عشان تأكيد فك الربط يسمّي السواق والعربية

async function loadReq() {
  err('');
  try {
    const j = await api('driver-req/all');
    const rows = j.rows || [];
    REQ_ROWS = rows;
    $('r-pend').textContent = rows.filter((x) => x.status === 'pending').length;
    $('r-acc').textContent = rows.filter((x) => x.status === 'accepted').length;
    $('r-exp').textContent = rows.filter((x) => x.status === 'expired').length;
    $('r-can').textContent = rows.filter((x) => x.status === 'cancelled').length;
    $('req-rows').innerHTML = rows.length ? rows.map((x) => {
      const st = ST[x.status] || { ar: x.status, c: '' };
      const lic = x.driver_license_ok ? '<span class="pill p-ok">سارية</span>' : '<span class="pill p-bad">غير سارية</span>';
      const btn = x.status === 'accepted'
        ? `<button class="ghost" data-unlink="${x.id}">فك الربط</button>`
        : x.status === 'pending' ? `<button class="ghost" data-cancel="${x.id}">إلغاء</button>` : '—';
      return `<tr>
        <td>${dashE(x.driver_name)}<div class="mut" style="font-size:12px">${dashE(x.driver_phone)}</div></td>
        <td>${lic}</td><td>${dashE(x.plate)}</td><td>${dashE(x.party_name)}</td>
        <td><span class="pill ${st.c}">${st.ar}</span></td>
        <td>${x.status === 'pending' ? left(x.minutes_left) : '—'}</td>
        <td>${fmtTime(x.created_at)}</td><td>${fmtTime(x.expires_at)}</td><td>${btn}</td></tr>`;
    }).join('') : '<tr><td colspan="9" class="empty">مفيش طلبات لسه</td></tr>';
  } catch (e) { err(e.message); }
}

async function unlinkReq(id) {
  err('');
  const r = (REQ_ROWS || []).find((x) => x.id === id) || {};
  const who = (r.driver_name || 'السواق') + ' من ' + (r.plate || 'العربية');
  const why = prompt('سبب فك ربط ' + who + ' (بيتسجل في سجل التدقيق باسمك ووقته):', '');
  if (why === null) return;
  if (!String(why).trim()) return err('لازم تكتب سبب فك الربط');
  if (!confirm('فك ربط ' + who + '؟ السواق مش هيشوف العربية دي تاني.')) return;
  try { await api('driver-req/' + id + '/unlink', { method: 'POST', body: JSON.stringify({ reason: String(why).trim() }) }); loadReq(); }
  catch (e) { err(e.message); }
}
async function cancelReq(id) {
  err('');
  try { await api('driver-req/' + id + '/cancel', { method: 'POST', body: JSON.stringify({ reason: 'إلغاء من الشاشة' }) }); loadReq(); }
  catch (e) { err(e.message); }
}

async function loadInc() {
  err('');
  const m = $('inc-month').value.trim() || curMonth();
  $('inc-month').value = m;
  try {
    const j = await api('owner-inc?month=' + encodeURIComponent(m));
    const rows = j.owners || [];
    $('inc-total').textContent = 'إجمالي المستحق: ' + money(j.total_amount);
    $('inc-rows').innerHTML = rows.length ? rows.map((o) => `<tr>
      <td>${dashE(o.name)}</td><td class="num">${dashE(o.trips)}</td><td class="num">${dashE(o.trucks)}</td>
      <td>${o.awards.length ? o.awards.map((a) => `${a.threshold}+ (${money(a.amount)})`).join(' · ') : '—'}</td>
      <td class="num">${money(o.total)}</td>
      <td>${o.total ? '<span class="pill p-warn">مستحق — مش مصروف</span>' : '—'}</td></tr>`).join('')
      : '<tr><td colspan="6" class="empty">مفيش ملاك بحوافز في الشهر ده</td></tr>';
  } catch (e) { err(e.message); }
}

async function loadCac() {
  err('');
  const m = $('cac-month').value.trim() || curMonth();
  $('cac-month').value = m;
  try {
    const j = await api('acq-cost?month=' + encodeURIComponent(m));
    const rows = j.rows || [];
    $('cac-rows').innerHTML = rows.length ? rows.map((r) => `<tr>
      <td>${dashE(r.channel)}</td><td class="num">${money(r.spend)}</td><td class="num">${r.clients}</td>
      <td class="num">${r.cac === null ? '—' : money(r.cac)}</td></tr>`).join('')
      : '<tr><td colspan="4" class="empty">مفيش بيانات في الشهر ده</td></tr>';
  } catch (e) { err(e.message); }
}

async function loadRef() {
  err('');
  try {
    const j = await api('owner-refresh');
    $('f-total').textContent = j.total;
    $('f-due').textContent = j.due;
    const rows = j.rows || [];
    $('ref-rows').innerHTML = rows.length ? rows.map((r) => `<tr>
      <td>${dashE(r.name)}</td>
      <td><span class="pill ${r.status === 'نشط' ? 'p-ok' : 'p-warn'}">${dashE(r.status)}</span></td>
      <td class="num">${dashE(r.trucks)}</td>
      <td>${r.last_at ? fmtDate(r.last_at) : '—'}</td>
      <td class="num">${r.days_since === null ? '—' : r.days_since + ' يوم'}</td>
      <td>${r.due ? '<span class="pill p-warn">' + (r.reasons[0] || 'مستحقة') + '</span>' : '—'}</td>
      <td>${r.due ? `<button class="act" data-markref="${r.party}">تمت المراجعة</button>` : '—'}</td></tr>`).join('')
      : '<tr><td colspan="7" class="empty">مفيش ملاك مسجلين</td></tr>';
  } catch (e) { err(e.message); }
}
async function markRef(party) {
  err('');
  try { await api('owner-refresh/' + encodeURIComponent(party), { method: 'POST', body: JSON.stringify({ note: 'مراجعة من الشاشة' }) }); loadRef(); }
  catch (e) { err(e.message); }
}

async function loadPho() {
  err('');
  try {
    const j = await api('truck-photos');
    const rows = j.trucks || [];
    $('pho-rows').innerHTML = rows.length ? rows.map((t) => `<tr>
      <td>${dashE(t.plate)}</td>
      <td><span class="pill ${t.complete ? 'p-ok' : 'p-warn'}">${dashE(t.status)}</span></td>
      <td class="num">${t.percent}%</td>
      <td>${t.missing.length ? t.missing.join(' · ') : '—'}</td></tr>`).join('')
      : '<tr><td colspan="4" class="empty">مفيش عربيات مسجلة</td></tr>';
  } catch (e) { err(e.message); }
}

const LOADERS = { req: loadReq, inc: loadInc, cac: loadCac, ref: loadRef, pho: loadPho };
function go(tab) {
  for (const k of Object.keys(LOADERS)) {
    $('p-' + k).style.display = k === tab ? '' : 'none';
    document.querySelector('.tab[data-tab="' + k + '"]').classList.toggle('on', k === tab);
  }
  LOADERS[tab]();
}
(function init() {
  $('inc-month').value = curMonth();
  $('cac-month').value = curMonth();
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  $('stamp').textContent = `آخر تحديث ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  const h = String(location.hash || '').replace('#', '');
  go(LOADERS[h] ? h : 'req');
})();

// CSP-INLINE-HANDLERS: onclick= ممنوع بالسياسة — الهاندلرز اتحوّلوا لتفويض حدث واحد
const __H = {
  1: function(event){ go('req') },
  2: function(event){ go('inc') },
  3: function(event){ go('cac') },
  4: function(event){ go('ref') },
  5: function(event){ go('pho') },
  6: function(event){ loadInc() },
  7: function(event){ loadCac() },
};
document.addEventListener('click', function(e){
  const t = e.target;
  const el = t && t.closest ? t.closest('[data-onclick],[data-unlink],[data-cancel],[data-markref]') : null;
  if (!el) return;
  if (el.hasAttribute('data-unlink')) return unlinkReq(el.getAttribute('data-unlink'));
  if (el.hasAttribute('data-cancel')) return cancelReq(el.getAttribute('data-cancel'));
  if (el.hasAttribute('data-markref')) return markRef(el.getAttribute('data-markref'));
  const n = el.getAttribute('data-onclick'); const fn = __H[n];
  if (fn) fn.call(el, e);
});
