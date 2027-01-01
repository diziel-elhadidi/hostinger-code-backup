'use strict';
/* error_en (١٨ ديسمبر ٢٠٢٦): رسالة الخطأ بلغة الواجهة — إنجليزي لو الواجهة إنجليزية، وإلا العربي، ولو مفيش error_en يرجع للعربي */
if (typeof window !== 'undefined' && !window.dzErrOf) window.dzErrOf = function (j) {
  var pref = null; try { var p = JSON.parse(localStorage.getItem('dz-prefs') || '{}') || {}; if (p.lang === 'en' || p.lang === 'ar') pref = p.lang; } catch (e) {}
  var en = false; if (pref) en = (pref === 'en'); else { try { en = (document.documentElement.getAttribute('lang') || '') === 'en'; } catch (e) {} }
  if (en && j && j.error_en) return String(j.error_en);
  return (j && j.error) ? String(j.error) : '';
};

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
  const otp = $('ag-otp'), otpCode = $('ag-otp-code'), otpGo = $('ag-otp-go'), otpAgain = $('ag-otp-again'), otpMsg = $('ag-otp-msg'), otpNote = $('ag-otp-note');
  let phone = '';
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const v = Object.fromEntries(new FormData(f).entries());
    if ((v.name || '').trim().length < 3) { err.textContent = 'اكتب الاسم كاملاً'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email || '').trim())) { err.textContent = 'اكتب إيميل صحيح، مثال: name@gmail.com'; return; }
    if (!(v.address || '').trim()) { err.textContent = 'اكتب المحافظة والمنطقة التي ستعمل فيها'; return; }
    const _pwMin = (window.DZ_PW_MIN && +window.DZ_PW_MIN) || 8;   // PW-POLICY من /api/public
    if ((v.password || '').length < _pwMin) { err.textContent = 'كلمة المرور ' + _pwMin + ' حرف على الأقل'; return; }
    if (v.password !== v.password2) { err.textContent = 'كلمتا المرور غير متطابقتين'; return; }
    if (!(v.accept_terms === 'on' || v.accept_terms === 'true' || v.accept_terms === true)) { err.textContent = 'يجب أن موافقة على شروط الخدمة الأول'; return; }   // 2026-12-19 (بند ١)
    btn.disabled = true; btn.textContent = 'جاري التسجيل…';
    try {
      const r = await fetch('/api/signup', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' },
        body: JSON.stringify({ kind: 'agent', name: v.name, phone: v.phone, password: v.password, address: v.address, contact: v.contact, trucks_count: v.trucks_count, note: v.note, website: v.website, email: v.email, accept_terms: (v.accept_terms === 'on' || v.accept_terms === 'true' || v.accept_terms === true) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(dzErrOf(j) || 'حصل خطأ، حاول تاني');
      if (j.need_email_otp) {   // لا جلسة قبل تأكيد الكود
        phone = v.phone; otpNote.textContent = 'بعتنالك كود تأكيد على ' + (j.email || v.email) + '. اكتبه هنا لتفعيل الحساب. وإن لم يصلك الكود خلال دقيقتين، فتواصل مع الشركة.';
        otp.hidden = false; otpCode.focus(); btn.textContent = 'سجّل كوكيل';
        return;
      }
      location.href = '/agent/';
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'سجّل كوكيل'; }
  });
  if (otpGo) otpGo.addEventListener('click', async () => {
    otpMsg.textContent = ''; const code = String(otpCode.value || '').replace(/\D/g, '');
    if (code.length !== 6) { otpMsg.textContent = 'اكتب الـ6 أرقام'; return; }
    otpGo.disabled = true;
    try {
      const r = await fetch('/api/signup/verify', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: JSON.stringify({ phone, code }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(dzErrOf(j) || 'الكود غلط أو منتهي');
      location.href = '/agent/';
    } catch (x) { otpMsg.textContent = x.message; otpGo.disabled = false; }
  });
  if (otpAgain) otpAgain.addEventListener('click', async () => {
    otpMsg.textContent = '';
    try { const r = await fetch('/api/signup/resend', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: JSON.stringify({ phone }) }); const j = await r.json().catch(() => ({})); otpMsg.textContent = r.ok ? (j.cooldown ? 'استنى شوية قبل ما تطلب كود تاني.' : 'بعتنالك كود جديد.') : (dzErrOf(j) || 'تعذّر الإرسال'); } catch { otpMsg.textContent = 'تعذّر الإرسال'; }
  });
})();
