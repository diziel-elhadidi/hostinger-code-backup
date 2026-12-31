const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(path, opt) {
  const r = await fetch('/api/' + path, Object.assign({ credentials: 'same-origin', headers: { 'content-type': 'application/json', 'X-Requested-With': 'app' } }, opt || {}));
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || ('خطأ ' + r.status));
  return j;
}
function draw(rows) {
  const tb = $('#rows'); tb.textContent = '';
  if (!rows.length) { tb.innerHTML = '<tr><td colspan="7" class="muted">مفيش بنود لسه.</td></tr>'; return; }
  rows.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td dir="ltr" style="text-align:right">' + esc(r.username) + '</td>'
      + '<td>' + (r.password ? '<code class="pw" title="اضغط للإظهار">' + esc(r.password) + '</code>' : '<span class="muted">غير مسجل</span>') + '</td>'
      + '<td>' + esc(r.role || '—') + '</td>'
      + '<td><span class="tag' + (r.status === 'active' ? '' : ' off') + '">' + (r.status === 'active' ? 'شغّال' : 'معطّل') + '</span></td>'
      + '<td class="muted">' + esc(r.updated_by || '—') + (r.updated_at ? '<br>' + esc(r.updated_at.slice(0, 16).replace('T', ' ')) : '') + '</td>'
      + '<td class="muted">' + esc(r.note || '') + '</td><td></td>';
    const del = document.createElement('button');
    del.className = 'btn danger'; del.textContent = 'امسح';
    del.onclick = async () => { if (!confirm('تمسح بند ' + r.username + ' من السجل؟')) return; try { draw((await api('test-creds/' + encodeURIComponent(r.username), { method: 'DELETE' })).rows); } catch (e) { $('#err').textContent = e.message; } };
    tr.lastChild.appendChild(del);
    const pw = tr.querySelector('code.pw');
    if (pw) pw.onclick = () => pw.classList.toggle('on');
    tb.appendChild(tr);
  });
}
async function load() {
  try {
    const d = await api('test-creds');
    draw(d.rows);
    const dl = $('#userList'); dl.textContent = '';
    (d.users || []).forEach((u) => { const o = document.createElement('option'); o.value = u.username; o.label = (u.role || '') + (u.active ? '' : ' (معطّل)'); dl.appendChild(o); });
  } catch (e) { $('#err').textContent = e.message; $('#rows').innerHTML = '<tr><td colspan="7" class="err">' + esc(e.message) + '</td></tr>'; }
}
$('#save').onclick = async () => {
  $('#err').textContent = '';
  const body = { username: $('#fUser').value.trim(), password: $('#fPw').value || null, role: $('#fRole').value.trim() || null, note: $('#fNote').value.trim() || null, status: $('#fStatus').value };
  if (!body.username) { $('#err').textContent = 'اكتب اسم المستخدم'; return; }
  try {
    const d = await api('test-creds', { method: 'POST', body: JSON.stringify(body) });
    draw(d.rows); $('#fPw').value = ''; $('#fNote').value = '';
  } catch (e) { $('#err').textContent = e.message; }
};
load();
