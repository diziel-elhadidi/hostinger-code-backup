// صفحة طلب عرض السعر (/quote): لينك الإيميل بيحمل كود العميل المحتمل (c) واسم الشركة (n). الطلب بيروح /api/quote-request
(function () {
  const q = new URLSearchParams(location.search); const $ = (id) => document.getElementById(id);
  if (q.get('n')) $('name').value = q.get('n').slice(0, 100);
  const form = $('qf'), err = $('err'), btn = $('send');
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const v = (k) => (form.elements[k].value || '').trim();
    if (v('name').length < 2) { err.textContent = 'اكتب اسم الشركة أو اسمك'; $('name').focus(); return; }
    if (v('phone').replace(/\D/g, '').length < 8) { err.textContent = 'اكتب رقم موبايل صحيح'; $('phone').focus(); return; }
    const insEl = form.querySelector('input[name="ins"]:checked');
    if (!insEl) { err.textContent = 'اختار حالة التأمين على البضاعة'; const box = $('ins'); if (box) box.scrollIntoView({ block: 'center' }); return; }
    const body = { c: q.get('c') || '', n: q.get('n') || '', src: q.get('utm_campaign') || '' };
    for (const k of ['name', 'phone', 'from', 'to', 'cargo', 'trucks', 'date', 'note', 'website']) body[k] = v(k);
    body.ins = insEl.value;
    btn.disabled = true; btn.textContent = 'بيتبعت…';
    try {
      const r = await fetch('/api/quote-request', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'تعذر إرسال الطلب، جرّب تاني');
      $('card').innerHTML = '<div class="ok"><b>✓ وصلنا طلبك</b>فريق ديزل هيتواصل معاك على رقمك في أقرب وقت بالسعر ونوع الشاحنة المناسبة.<br><b>السعر استرشادي — السعر النهائي بعد تأكيد كتابي.</b><br><a class="wa" href="https://wa.me/201000192313">لو مستعجل: كلّمنا واتساب</a></div>';
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = 'ابعت الطلب'; }
  });
})();
