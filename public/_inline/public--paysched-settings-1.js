(function () {
  const $ = (id) => document.getElementById(id);
  const msg = (t, bad) => { const m = $('msg'); m.textContent = t; m.style.color = bad ? '#b00020' : '#0a7'; };
  const vals = () => ({ deposit: $('deposit').value, after_load: $('after_load').value, before_unload: $('before_unload').value });
  fetch('/api/settings/pay-sched', { credentials: 'same-origin' })
    .then((r) => r.ok ? r.json() : Promise.reject(r))
    .then((d) => { for (const k of PaySchedSettings.KEYS) $(k).value = d[k]; })
    .catch(() => msg('مش قادر أقرا جدول السداد الحالي — سجّل الدخول الأول.', true));
  $('save').addEventListener('click', function () {
    let body;
    try { body = PaySchedSettings.buildBody(vals(), $('account_password').value); }
    catch (e) { return msg(e.message, true); }
    fetch('/api/settings', { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ('فشل الحفظ (' + r.status + ')')); return j; })
      .then(() => msg('اتحفظ.'))
      .catch((e) => msg(String(e.message || e), true));
  });
})();
