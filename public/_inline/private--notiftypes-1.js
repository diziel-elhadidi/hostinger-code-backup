const CAT = { offers: 'عروض الأسعار', trip: 'الرحلات', billing: 'الفواتير', account: 'الحساب والمستندات', tasks: 'المهام' };
  const WHO = { 'party,staff': 'الطرف + الموظفين', party: 'الطرف', staff: 'الموظفين', driver: 'السائق', self: 'صاحب الحساب' };
  const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const dmy = (iso) => { if (!iso) return '—'; const d = new Date(iso); if (isNaN(d)) return '—'; const p = (n) => String(n).padStart(2, '0'); return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); };
  let DATA = null;
  function draw() {
    const q = document.getElementById('q').value.trim().toLowerCase();
    const rows = document.getElementById('rows'); rows.innerHTML = '';
    (DATA.items || []).filter((i) => !q || i.ar.includes(q) || (i.type || '').includes(q) || i.sender.toLowerCase().includes(q)).forEach((i) => {
      const tr = el('tr');
      tr.append(el('td', null, i.ar));
      const td = el('td'); td.append(i.typed ? el('span', 'pill ok', i.type) : el('span', 'pill bad', 'بلا نوع')); tr.append(td);
      tr.append(el('td', null, CAT[i.cat] || i.cat));
      tr.append(el('td', null, WHO[i.who] || i.who));
      tr.append(el('td', 'num', i.sent));
      tr.append(el('td', 'num', dmy(i.last_at)));
      tr.append(el('td', 'muted', i.src));
      rows.append(tr);
    });
  }
  fetch('/api/notiftypes/list', { credentials: 'same-origin' }).then((r) => r.json()).then((j) => {
    if (j.error) throw new Error(j.error);
    DATA = j;
    const c = document.getElementById('cards'); c.innerHTML = '';
    const card = (t, v) => { const d = el('div', 'card'); d.append(el('b', null, t)); d.append(el('span', null, String(v))); c.append(d); };
    card('أنواع مسجّلة', j.total); card('بتبعت نوعها', j.typed); card('بلا نوع', j.untyped); card('إشعارات آخر ' + j.days + ' يوم', j.sent_total);
    document.getElementById('at').textContent = 'آخر حساب: ' + dmy(j.at);
    document.getElementById('note').textContent = j.unknown && j.unknown.length ? ('أنواع في قاعدة البيانات مش في السجل: ' + j.unknown.map((u) => u.kind).join(' · ')) : 'كل الأنواع اللي في قاعدة البيانات مسجّلة هنا.';
    draw();
  }).catch((e) => { document.getElementById('rows').innerHTML = '<tr><td colspan="7" class="err">' + e.message + '</td></tr>'; });
  document.getElementById('q').addEventListener('input', () => { if (DATA) draw(); });
