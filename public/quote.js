// صفحة طلب عرض السعر (/quote): لينك الإيميل بيحمل كود العميل المحتمل (c) واسم الشركة (n). الطلب بيروح /api/quote-request
(function () {
  const q = new URLSearchParams(location.search); const $ = (id) => document.getElementById(id);
  if (q.get('n')) $('name').value = q.get('n').slice(0, 100);
  const form = $('qf'), err = $('err'), btn = $('send');
  // قرار محمد ٣١ ديسمبر ٢٠٢٦: مفيش حفظ بلا قارئ. اللي بيحفظه الإرسال قبل التحويل للتسجيل بيتقرا هنا:
  //   أول ما الزائر يرجع لصفحة الطلب (بعد التسجيل أو الدخول) الفورم بيتملى من المسودة، والمسودة بتتمسح
  //   عشان ما تتكررش. الحفظ بلا قارئ كان هيسيب الزائر يكتب بياناته تاني من الأول.
  try {
    const raw = sessionStorage.getItem('dz_qf_draft');
    if (raw) {
      const d = JSON.parse(raw) || {};
      for (const k of ['name', 'phone', 'from', 'to', 'cargo', 'trucks', 'date', 'note']) {
        if (d[k] != null && form.elements[k] && !form.elements[k].value) form.elements[k].value = String(d[k]).slice(0, 300);
      }
      if (d.ins) { const r = form.querySelector('input[name="ins"][value="' + String(d.ins).replace(/"/g, '') + '"]'); if (r) r.checked = true; }
      sessionStorage.removeItem('dz_qf_draft');
      if (err) err.textContent = '';
      const n = $('qf-note-restored');
      if (n) n.textContent = 'رجّعنا بياناتك اللي كتبتها قبل التسجيل — راجعها وابعت.';
    }
  } catch (e) { }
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
