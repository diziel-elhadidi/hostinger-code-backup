/* شاشة أدوار الحساب — VENDOR-VS-MERCHANT-ROLE-SPLIT-UI
   مسارات موجودة: GET /api/vendor-admin/roles?user= · POST /api/vendor-admin/roles/assign · POST /api/vendor-admin/roles/remove */
(function () {
  'use strict';
  var list = document.getElementById('list'), msg = document.getElementById('msg');
  function say(t, k) { msg.textContent = t || ''; msg.className = 'vmsg' + (k ? ' ' + k : ''); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function api(method, url, body) {
    var opt = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body) opt.body = JSON.stringify(body);
    return fetch(url, opt).then(function (r) { return r.text().then(function (t) { var j = {}; try { j = JSON.parse(t || '{}'); } catch (e) { } return { status: r.status, ok: r.ok, body: j }; }); });
  }
  var LBL = { supplier: 'مزود', merchant: 'تاجر' };
  function userId() { return Number(String(document.getElementById('user').value || '').trim()) || 0; }
  function party() { return String(document.getElementById('party').value || '').trim(); }
  function role() { return String(document.getElementById('role').value || 'supplier'); }

  function render(roles) {
    list.textContent = '';
    if (!(roles || []).length) { list.appendChild(el('p', 'vempty', 'الحساب ده مفيش عليه أي دور.')); return; }
    roles.forEach(function (r) {
      var row = el('div', 'vrow'); row.setAttribute('data-role-row', r.role);
      row.appendChild(el('span', 'vcode', LBL[r.role] || r.role));
      row.appendChild(el('span', 'vmeta', r.party || ''));
      row.appendChild(el('span', 'vmeta', (r.perms || []).join(' · ')));
      row.appendChild(el('span', 'vspacer'));
      var del = el('button', 'vbtn danger', 'إزالة الدور'); del.setAttribute('data-act', 'remove');
      del.addEventListener('click', function () { removeRole(r.role); });
      row.appendChild(del);
      list.appendChild(row);
    });
  }

  function show() {
    var id = userId();
    if (!id) { say('اكتب رقم الحساب الأول.', 'err'); return; }
    return api('GET', '/api/vendor-admin/roles?user=' + id).then(function (r) {
      if (r.status === 403) { say('أدوار الحسابات للإدارة أو مسؤول البيانات.', 'err'); list.textContent = ''; return; }
      if (!r.ok) { say((r.body && r.body.error) || 'تعذر تحميل الأدوار.', 'err'); return; }
      say(''); render(r.body.roles);
    });
  }

  function assign() {
    var id = userId(), p = party(), ro = role();
    if (!id || !p) { say('رقم الحساب وكود الطرف مطلوبين.', 'err'); return; }
    return api('POST', '/api/vendor-admin/roles/assign', { user_id: id, party: p, role: ro }).then(function (r) {
      if (r.status === 403) { say('إضافة دور للإدارة أو مسؤول البيانات.', 'err'); return; }
      if (!r.ok) { say((r.body && r.body.error) || 'تعذر إضافة الدور.', 'err'); return; }
      say(r.body.already ? 'الدور موجود أصلاً.' : 'تمت إضافة دور «' + (LBL[ro] || ro) + '».', 'ok');
      render(r.body.roles);
    });
  }

  function removeRole(ro) {
    var id = userId(), p = party();
    return api('POST', '/api/vendor-admin/roles/remove', { user_id: id, party: p, role: ro }).then(function (r) {
      if (r.status === 403) { say('إزالة دور للإدارة أو مسؤول البيانات.', 'err'); return; }
      if (!r.ok) { say((r.body && r.body.error) || 'تعذر إزالة الدور.', 'err'); return; }
      say('تمت إزالة دور «' + (LBL[ro] || ro) + '».', 'ok'); render(r.body.roles);
    });
  }

  document.getElementById('show').addEventListener('click', show);
  document.getElementById('assign').addEventListener('click', assign);
  window.__vendorRoles = { show: show, assign: assign, removeRole: removeRole };
})();
