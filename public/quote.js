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
    // قرار محمد ٣١ ديسمبر ٢٠٢٦: مفيش طلب من غير حساب. الزائر بيملأ الطلب، ولحظة الإرسال بنحفظ
    // بياناته وبنحوّله للتسجيل (مجاني) — مش رسالة خطأ. البيانات محفوظة عشان مايكتبهاش تاني.
    try { sessionStorage.setItem('dz_qf_draft', JSON.stringify(body)); } catch (e) { }
    btn.disabled = true; btn.textContent = 'بنحوّلك للتسجيل…';
    location.href = '/index.html#signup?from=quote';
  });
})();
