const AREA = { 'x-app-area': 'staff', 'x-requested-with': 'app' };
let DATA = null, CUR = 1;

function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function fmt(n) { return Number(n || 0).toLocaleString('ar-EG'); }

async function load() {
  const r = await fetch('/api/plan4/overview', { credentials: 'include', headers: AREA });
  if (r.status === 401 || r.status === 403) {
    document.getElementById('main').innerHTML = '<div class="card err">لازم تسجّل الدخول من بوابة الموظفين الأول (/staff)، وبعدها ارجع للصفحة دي.</div>';
    document.getElementById('meta').textContent = '';
    return;
  }
  const j = await r.json();
  if (!r.ok) { document.getElementById('main').innerHTML = '<div class="card err">' + esc(j.error || 'خطأ') + '</div>'; return; }
  DATA = j;
  document.getElementById('meta').textContent = 'البنود: ' + fmt(j.total_items) + ' · آخر تحديث ' + new Date(j.generated_at).toLocaleString('ar-EG');
  render();
}

function tabs() {
  const all = DATA.phases.concat([DATA.unclassified]);
  document.getElementById('tabs').innerHTML = all.map(p =>
    '<button class="tab' + (p.n === CUR ? ' on' : '') + '" data-n="' + p.n + '">' + esc(p.name) +
    '<span class="n">' + fmt(p.total) + '</span></button>').join('');
  [...document.querySelectorAll('.tab')].forEach(b => b.onclick = () => { CUR = Number(b.dataset.n); render(); });
}

function render() {
  tabs();
  const all = DATA.phases.concat([DATA.unclassified]);
  const p = all.find(x => x.n === CUR) || all[0];
  const head = '<div class="card"><div><strong>' + esc(p.name) + '</strong>' +
    (p.n ? '' : ' <span class="pill">محتاج قرار من محمد</span>') + '</div>' +
    (p.exit_text ? '<div class="exit">شرط الخروج: ' + esc(p.exit_text) + (p.exit_met ? ' <span class="ok">✓ متحقق</span>' : ' <span class="err">لسه متحققش</span>') + '</div>' : '') +
    (p.exit_checks && p.exit_checks.length ? '<div class="stats" style="margin:-2px 0 6px">' + p.exit_checks.map(c => '<span>' + esc(c.label) + ': <strong class="' + (c.met ? 'ok' : 'err') + '">' + fmt(c.value) + '</strong> / ' + fmt(c.target) + '</span>').join('') + '</div>' : '') +
    '<div class="stats"><span>البنود: <strong>' + fmt(p.total) + '</strong></span>' +
    '<span class="ok">خلص: <strong>' + fmt(p.done) + '</strong></span>' +
    '<span>النسبة: <strong>' + p.pct + '%</strong></span></div>' +
    '<div class="bar"><i style="width:' + Math.min(100, p.pct) + '%"></i></div>' +
    '<div class="mut">النسبة محسوبة من البنود بس (بند تم أو نسبته 100%). المهام تتحط كدليل تحت البند مش في المعادلة.</div></div>';
  const rows = p.items.slice().sort((a, b) => b.pr - a.pr).map(it =>
    '<tr><td>PL-' + String(it.id).padStart(4, '0') + '</td><td>' + esc(it.title) + '</td>' +
    '<td>' + fmt(it.pr) + '</td><td>' + esc(it.status || '—') + '</td>' +
    '<td class="mut">' + esc(it.why || '') + '</td></tr>').join('');
  const table = p.items.length
    ? '<div class="card"><table><thead><tr><th>الكود</th><th>البند</th><th>الأولوية</th><th>الحالة</th><th>سبب التوزيع</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    : '<div class="card mut">مفيش بنود في الخانة دي.</div>';
  document.getElementById('main').innerHTML = head + table;
}

load().catch(e => { document.getElementById('main').innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; });
