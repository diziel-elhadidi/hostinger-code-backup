(function () {
  var $ = function (id) { return document.getElementById(id); };
  var val = function (id) { return ($(id) && $(id).value || '').trim(); };
  var pending = null;
  var PHONE = /^01[0125]\d{8}$/;

  function post(path, body) {
    return fetch('/api/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'app' },
      credentials: 'same-origin',
      body: JSON.stringify(body || {})
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) throw new Error(j.error || 'تعذر إكمال الطلب');
        return j;
      });
    });
  }

  function supplierClass() {
    var el = document.querySelector('input[name="supplier_class"]:checked');
    return el ? el.value : '';
  }

  $('f').addEventListener('submit', function (e) {
    e.preventDefault();
    var err = $('err'); err.textContent = '';
    if (val('name').length < 3) { err.textContent = 'اكتب اسم المورد كاملاً'; return; }
    if (!supplierClass()) { err.textContent = 'اختر نوع المورد: عام أو فرد'; return; }
    var phone = val('phone').replace(/\D/g, '');
    if (!PHONE.test(phone)) { err.textContent = 'رقم الموبايل لازم يبدأ بـ 01 ويتكوّن من ١١ رقم'; return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val('email'))) { err.textContent = 'اكتب إيميل صحيح، مثال: name@gmail.com'; return; }

    var body = {
      kind: 'supplier',
      supplier_class: supplierClass(),
      name: val('name'),
      phone: phone,
      email: val('email'),
      contact: val('contact'),
      address: val('address'),
      trucks_count: val('trucks_count') || undefined,
      note: val('note'),
      agent: val('agent') || undefined,
      marketing: $('marketing').checked === true,
      website: val('website'),
      lang: 'ar',
      source: 'site-partners'
    };
    $('send').disabled = true;
    post('signup', body).then(function () {
      done();
    }).catch(function (e) {
      $('send').disabled = false;
      err.textContent = e.message || 'تعذر إرسال الطلب';
    });
  });

  function done() {
    var card = $('signup');
    card.innerHTML = '<div class="ok"><b>تم استلام طلبك.</b><br>' +
      'طلبك اتسجل وبانتظار مراجعة الإدارة. بعد الموافقة بيتعمل حسابك، وهتوصلك طريقة الدخول (بكود على إيميلك) وترفع مستنداتك من حساب المورد.</div>' +
      '<p class="sub" style="margin-top:14px">تقدر تقفل الصفحة دلوقتي.</p>';
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) {}
  }
})();
