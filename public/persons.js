'use strict';
/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

// persons.js: سكربت صفحة /persons — خارجي لأن CSP بيمنع السكربت المضمّن
(function () {
  var root = document.documentElement;
  var themeBtn = document.getElementById('theme');
  function applyTheme(t) {
    root.setAttribute('data-theme', t);
    if (themeBtn) themeBtn.textContent = t === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي';
  }
  applyTheme('light');
  if (themeBtn) themeBtn.addEventListener('click', function () {
    applyTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
  });

  var msg = document.getElementById('msg');
  var rowsEl = document.getElementById('rows');
  var saveBtn = document.getElementById('save');
  var form = document.getElementById('f');
  var canWrite = false;
  function say(t, isErr) { if (!msg) return; msg.textContent = t || ''; msg.className = 'msg' + (isErr ? ' err' : ''); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function load() {
    fetch('/api/persons?limit=50', { headers: { 'x-requested-with': 'app' }, credentials: 'same-origin' })
      .then(function (r) { if (r.status === 401 || r.status === 403) throw new Error('سجّل الدخول بحساب موظف الأول'); return r.json(); })
      .then(function (d) {
        canWrite = !!d.can_write; if (saveBtn) saveBtn.disabled = !canWrite;
        if (!canWrite) say('عرض بس — إنشاء الأشخاص لمسؤولي النظام والموارد البشرية.', false);
        rowsEl.innerHTML = (d.rows || []).map(function (r) {
          return '<tr><td>' + esc(r.code) + '</td><td>' + esc(r.name) + '</td><td>' + esc(r.kind) + '</td><td>' + esc(r.nid_shown || '—') + '</td></tr>';
        }).join('') || '<tr><td colspan="4" style="color:var(--mut)">لا أشخاص</td></tr>';
      })
      .catch(function (e) { rowsEl.innerHTML = '<tr><td colspan="4" style="color:var(--mut)">' + esc(e.message) + '</td></tr>'; });
  }

  if (form) form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var b = { name: document.getElementById('name').value.trim(), national_id: document.getElementById('nid').value.trim(),
              phone: document.getElementById('phone').value.trim(), kind: document.getElementById('kind').value };
    saveBtn.disabled = true; say('بيتحفظ…');
    fetch('/api/persons', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app' }, credentials: 'same-origin', body: JSON.stringify(b) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (x) {
        saveBtn.disabled = !canWrite;
        // 2026-12-21: dzErrOf معرّفة فوق في نفس الملف — شيلت الـfallback الخام لرسالة الخطأ
        if (!x.ok) { say(dzErrOf(x.j) || 'مقدرش يحفظ', true); return; }
        say('تم الحفظ: ' + x.j.person.name + ' (' + x.j.person.code + ')');
        form.reset(); load();
      })
      .catch(function () { saveBtn.disabled = !canWrite; say('مشكلة في الاتصال', true); });
  });

  load();
})();
