'use strict';
// صفحة "اصبح وكيل ديزل": حاسبة الدخل التوضيحية + فورم تسجيل الوكيل (بيعمل حساب تحت المراجعة ويدخل على تطبيق الوكلاء لرفع المستندات)
(function () {
  const $ = (id) => document.getElementById(id);
  const n0 = (v) => Math.round(+v || 0).toLocaleString('en-US');
  const calc = $('calc');
  if (calc) {
    const fee = +calc.dataset.fee || 0, pct = +calc.dataset.pct || 0;
    const upd = () => { $('cx-reg').textContent = n0(Math.max(0, +$('cx-n').value || 0) * fee) + ' جنيه'; $('cx-trips').textContent = n0(Math.max(0, +$('cx-v').value || 0) * pct / 100) + ' جنيه'; };
    $('cx-n').addEventListener('input', upd); $('cx-v').addEventListener('input', upd);
  }
  const f = $('ag-form'); if (!f) return;
  const err = $('ag-err'); const btn = f.querySelector('button[type=submit]');
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const v = Object.fromEntries(new FormData(f).entries());
    if ((v.name || '').trim().length < 3) { err.textContent = 'اكتب الاسم كاملاً'; return; }
    if (!(v.address || '').trim()) { err.textContent = 'اكتب المحافظة والمنطقة اللي هتشتغل فيها'; return; }
    if ((v.password || '').length < 8) { err.textContent = 'كلمة المرور 8 أحرف على الأقل'; return; }
    if (v.password !== v.password2) { err.textContent = 'كلمتين المرور مش زي بعض'; return; }
    btn.disabled = true; btn.textContent = 'جاري التسجيل…';
    try {
      const r = await fetch('/api/signup', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' },
        body: JSON.stringify({ kind: 'agent', name: v.name, phone: v.phone, password: v.password, address: v.address, contact: v.contact, trucks_count: v.trucks_count, note: v.note, website: v.website }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'حصل خطأ، حاول تاني');
      location.href = '/agent/';
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'سجّل كوكيل'; }
  });
})();
