/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const LBL = {'جديد':'t-jadid','معتمد':'t-ok','مرفوض':'t-no'};
async function load(){
  const box = document.getElementById('list');
  let r;
  try { r = await fetch('/api/public-reports', {headers:{'X-Requested-With':'app'}}); }
  catch(e){ box.className='empty'; box.textContent='مش عارفين نحمّل البلاغات.'; return; }
  if(!r.ok){ box.className='empty'; box.textContent=(r.status===401||r.status===403)?'الصفحة دي للموظفين بس.':'مش عارفين نحمّل البلاغات.'; return; }
  const j = await r.json();
  if(!j.reports.length){ box.className='empty'; box.textContent='مفيش بلاغات لسه.'; return; }
  box.className='';
  box.innerHTML = j.reports.map(x => {
    const fs = j.files.filter(f => f.ref_code === x.code);
    let h = '<div class="card">';
    h += '<div class="row"><b>' + esc(x.code) + '</b><span class="tag ' + (LBL[x.status]||'') + '">' + esc(x.status) + '</span>';
    h += '<span class="tag">' + esc(x.type) + '</span><span class="meta">' + esc(x.date) + '</span></div>';
    h += '<div class="meta">' + esc(x.name) + ' · ' + esc(x.phone) + (x.operation ? ' · نقلة ' + esc(x.operation) : '') + (x.place ? ' · ' + esc(x.place) : '') + '</div>';
    h += '<div class="det">' + esc(x.details) + '</div>';
    if (fs.length) {
      h += '<div class="imgs">' + fs.map(f => '<a href="/api/public-reports/file/' + f.id + '" target="_blank" rel="noopener"><img src="/api/public-reports/file/' + f.id + '" alt="' + esc(f.name) + '"></a>').join('') + '</div>';
    }
    if (x.incident_code) h += '<div class="meta">اتحوّل لنزاع: <b>' + esc(x.incident_code) + '</b></div>';
    if (x.status === 'جديد') {
      h += '<textarea id="n-' + x.code + '" rows="2" placeholder="ملاحظة المراجعة (اختياري)"></textarea>';
      h += '<div class="row"><button class="b-ok" data-code="' + esc(x.code) + '" data-act="approve">اعتماد وتحويل لنزاع</button>';
      h += '<button class="b-no" data-code="' + esc(x.code) + '" data-act="reject">رفض</button></div>';
    } else if (x.note) {
      h += '<div class="meta">ملاحظة: ' + esc(x.note) + '</div>';
    }
    h += '</div>';
    return h;
  }).join('');
}
async function decide(code, action){
  const el = document.getElementById('n-' + code);
  const note = el ? el.value : '';
  if (action === 'reject' && !confirm('رفض البلاغ ' + code + '؟')) return;
  const r = await fetch('/api/public-reports/decide', {method:'POST', headers:{'Content-Type':'application/json','X-Requested-With':'app'}, body: JSON.stringify({code, action, note})});
  const j = await r.json();
  if (!r.ok || !j.ok) { alert(dzErrOf(j) || 'فشل الإجراء'); return; }
  load();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]');
  if (b) decide(b.getAttribute('data-code'), b.getAttribute('data-act'));
});
load();
