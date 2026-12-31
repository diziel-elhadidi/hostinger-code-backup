const $ = (id) => document.getElementById(id);
const dash = (v) => (v === null || v === undefined || v === '' ? '—' : v);
const fmtDate = (s) => { if (!s) return '—'; const m = String(s).slice(0, 10).split('-'); return m.length === 3 ? `${m[2]}/${m[1]}/${m[0]}` : '—'; };
const VER = { verified: { ar: 'مثبت', c: 'p-ok' }, pending: { ar: 'قيد الإثبات', c: 'p-warn' }, incomplete: { ar: 'ناقص', c: 'p-bad' } };
const DEC = { accept: { ar: 'مقبول', c: 'p-ok' }, hold: { ar: 'موقوف', c: 'p-warn' }, reject: { ar: 'مرفوض', c: 'p-bad' } };
function render(list) {
  const tb = $('rows');
  if (!list.length) { tb.innerHTML = '<tr><td colspan="10" class="empty">مفيش وكلاء مسجّلين لسه</td></tr>'; return; }
  tb.innerHTML = list.map((a) => {
    const v = VER[a.verified] || { ar: a.verified, c: 'p-warn' };
    const d = DEC[a.decision] || { ar: '—', c: 'p-warn' };
    const why = (a.rules_reasons || []).length ? `<div class="mut" style="font-size:12px">${a.rules_reasons[0]}</div>` : '';
    const risk = a.at_risk ? ' <span class="pill p-bad" title="At risk">خطر</span>' : '';
    const pctTxt = a.pct_effective === null || a.pct_effective === undefined ? '—'
      : `<span class="pct num">${a.pct_effective}%</span> <small class="num">(${a.pct_base} + ${a.pct_bonus})</small>`;
    return `<tr>
      <td title="Agent: ${a.agent}"><b>${a.name || 'وكيل'}</b></td>
      <td><span class="pill ${String(a.status || '') === 'نشط' ? 'p-ok' : 'p-warn'}">${a.status || '—'}</span>${risk}</td>
      <td><span class="pill ${d.c}">${d.ar}</span>${why}</td>
      <td>${pctTxt}</td>
      <td><span class="pill ${v.c}" title="Verification checks">${v.ar} <span class="num">${a.passed}/${a.total}</span></span></td>
      <td>${fmtDate(a.first_trip_at)}</td>
      <td>${a.first_trip_days === null || a.first_trip_days === undefined ? '—' : '<span class="num">' + a.first_trip_days + '</span>'}</td>
      <td><span class="num">${dash(a.trips)}</span> <span class="mut" style="font-size:12px">(${dash(a.active_months)} شهر نشط)</span></td>
      <td>${fmtDate(a.last_trip)}</td>
      <td>${a.idle_days === null || a.idle_days === undefined ? '—' : '<span class="num">' + a.idle_days + '</span>'}</td>
    </tr>`;
  }).join('');
}
let KIND = 'agent';
function switchKind(k) {
  KIND = k;
  document.getElementById('tab-agent').classList.toggle('on', k === 'agent');
  document.getElementById('tab-driver').classList.toggle('on', k === 'driver');
  document.getElementById('lead').textContent = k === 'driver'
    ? 'السواقين — أول نقلة · الإثبات · الاستمرارية · شروط القبول'
    : 'الوكلاء — أول نقلة · الإثبات · الاستمرارية · شروط القبول والنسبة';
  load();
}
async function load() {
  try {
    const r = await fetch('/api/agent-acq?kind=' + KIND, { credentials: 'same-origin' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const list = j.agents || [];
    render(list);
    $('k-total').textContent = list.length;
    $('k-verified').textContent = list.filter((a) => a.verified === 'verified').length;
    $('k-first').textContent = list.filter((a) => !!a.first_trip_at).length;
    $('k-accept').textContent = list.filter((a) => a.decision === 'accept').length;
    document.getElementById('k-total-label').textContent = KIND === 'driver' ? 'سواقين مسجّلين' : 'وكلاء مسجّلين';
    document.getElementById('foot-note').textContent = KIND === 'driver'
      ? 'السواق مالوش نسبة عمولة في الداتا — بتتحدد من الاتفاقية.'
      : 'نسبة الوكيل = النسبة الأساسية + زيادة الشروط التفضيلية (بحد أقصى نقطتين).';
    $('k-risk').textContent = list.filter((a) => a.at_risk).length;
    const d = new Date(); const p = (n) => String(n).padStart(2, '0');
    $('stamp').textContent = `آخر تحديث ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  } catch (e) {
    $('rows').innerHTML = `<tr><td colspan="10" class="empty">مش قادر يجيب البيانات (${e.message})</td></tr>`;
  }
}
const _k = new URLSearchParams(location.search).get('kind');
if (_k === 'driver') switchKind('driver'); else load();

// CSP-INLINE-HANDLERS: تحويل on*="…" لتفويض حدث واحد
(function(){
const H = {
  1: function(event){ switchKind('agent') },
  2: function(event){ switchKind('driver') },
};
document.addEventListener('click', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onclick]') : null;
  if(!el) return; const n=el.getAttribute('data-onclick'); if(H[n]) H[n].call(el,e);
});
document.addEventListener('change', function(e){
  const el = e.target && e.target.closest ? e.target.closest('[data-onchange]') : null;
  if(!el) return; const n=el.getAttribute('data-onchange'); if(H[n]) H[n].call(el,e);
});
})();
