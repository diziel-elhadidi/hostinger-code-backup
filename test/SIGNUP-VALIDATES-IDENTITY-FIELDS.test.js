'use strict';
// ============================================================================
// test/SIGNUP-VALIDATES-IDENTITY-FIELDS.test.js — ١ يناير ٢٠٢٧
//   عيب SIGNUP-NO-VALIDATION-ON-NAME-EMAIL-PHONE: الفورم كان بيبعت الاسم والإيميل والموبايل
//   من غير أي فحص. والإيميل هو اللي كود التفعيل بيروح عليه، والموبايل هو اسم المستخدم —
//   إيميل غلط = حساب ميت، موبايل غلط = حساب مش هيدخل.
//   الحارس بيشغّل showSignup الحقيقية في jsdom، بيملأ الفورم، وبيدوس «إنشاء الحساب» فعلًا،
//   وبيقيس: رسالة **تحت الحقل الصح** + الفورم فاضل مفتوح + القيم فاضلة + تركيز على أول ناقص
//   + **مفيش طلب signup اتبعت**.
//   التشغيل: node test/SIGNUP-VALIDATES-IDENTITY-FIELDS.test.js
// ============================================================================
const H = require('./_signupharness');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };

const CASES = [
  { id: 'name-fada', over: { name: '' }, field: 'name', other: ['email', 'phone'] },
  { id: 'name-harf', over: { name: 'م' }, field: 'name', other: ['email', 'phone'] },
  { id: 'email-fada', over: { email: '' }, field: 'email', other: ['name', 'phone'] },
  { id: 'email-ghalat', over: { email: 'ahmed' }, field: 'email', other: ['name', 'phone'] },
  { id: 'phone-fada', over: { phone: '' }, field: 'phone', other: ['name', 'email'] },
  { id: 'phone-ghalat', over: { phone: '12345' }, field: 'phone', other: ['name', 'email'] }
];

(async () => {
  // ١) الحالات الست
  for (const c of CASES) {
    const f = await H.boot({});
    f.fill(c.over);
    await f.submit();
    const mine = f.errOf(c.field);
    const others = c.other.map((k) => f.errOf(k));
    t('[' + c.id + '] رسالة تحت الحقل الصح', !!mine, mine);
    t('[' + c.id + '] مفيش رسالة على حقول تانية', others.every((x) => !x), others);
    t('[' + c.id + '] الحساب مااتعملش (مفيش طلب signup)', f.calls.filter((x) => x.url === 'signup').length === 0, f.calls.map((x) => x.url));
    t('[' + c.id + '] الفورم فاضل مفتوح', !!f.document.querySelector('[name="name"]'));
    t('[' + c.id + '] توست ظهر', f.toasts.length > 0, f.toasts);
    t('[' + c.id + '] مفيش رجوع لشاشة الدخول', f.logins === 0, f.logins);
  }

  // ٢) القيم اللي اتكتبت بتفضل بعد الرفض + التركيز على أول ناقص
  {
    const f = await H.boot({});
    f.fill({ name: '', email: 'ahmed@example.com', phone: '01012345678' });
    await f.submit();
    t('القيم اللي اتكتبت فضلت مكانها', String(f.q('[name="email"]').value) === 'ahmed@example.com' && String(f.q('[name="phone"]').value) === '01012345678');
    t('التركيز راح على أول حقل ناقص', f.document.activeElement === f.q('[name="name"]'), f.document.activeElement && f.document.activeElement.getAttribute('name'));
    t('سطر عام تحت الفورم بيقول نفس السبب', String(f.q('.err').textContent || '').length > 0, String(f.q('.err').textContent || ''));
  }

  // ٣) باقي الإجباري في نفس المسار
  {
    const f = await H.boot({}); f.fill({ password: '123', password2: '123' }); await f.submit();
    t('كلمة مرور قصيرة ⇒ رسالة تحت كلمة المرور', !!f.errOf('password'), f.errOf('password'));
    t('كلمة مرور قصيرة ⇒ مفيش طلب', f.calls.length === 0);
  }
  {
    const f = await H.boot({}); f.fill({ password2: 'مختلف123' }); await f.submit();
    t('كلمتين المرور مختلفين ⇒ رسالة تحت التأكيد', !!f.errOf('password2'), f.errOf('password2'));
  }
  {
    const f = await H.boot({}); f.fill({});
    const cb = f.q('[name="accept_terms"]'); cb.checked = false; cb.dispatchEvent(new f.window.Event('change', { bubbles: true }));
    await f.submit();
    t('من غير موافقة الشروط ⇒ رسالة تحت الشروط', !!f.errOf('accept_terms'), f.errOf('accept_terms'));
    t('من غير موافقة ⇒ مفيش طلب', f.calls.length === 0);
  }
  {
    const f = await H.boot({}); f.fill({}); f.pick('client_class', 'فرد'); await f.submit();
    t('«فرد» من غير رقم قومي ⇒ رسالة تحت الرقم القومي', !!f.errOf('national_id'), f.errOf('national_id'));
    t('«فرد» من غير رقم قومي ⇒ مفيش طلب', f.calls.length === 0);
  }

  // ٤) «صفتك» زرارين راديو باسم وقيمة (مش select)
  {
    const f = await H.boot({});
    const radios = Array.from(f.document.querySelectorAll('input[type="radio"][name="client_class"]')).map((x) => x.value);
    t('«صفتك» راديو باسم client_class وقيمتين', radios.length === 2 && radios.indexOf('شركة') >= 0 && radios.indexOf('فرد') >= 0, radios);
    t('مفيش select لصفتك', f.document.querySelectorAll('select[name="client_class"]').length === 0);
    f.fill({}); f.pick('client_class', 'فرد'); f.set('national_id', '29001011234567'); await f.submit();
    t('«فرد» برقم قومي صحيح ⇒ الطلب بيتبعت', f.calls.filter((x) => x.url === 'signup').length === 1, f.calls.map((x) => x.url));
  }

  // ٥) الطريق السليم: بيانات صح ⇒ طلب واحد بالحقول الصح
  {
    const f = await H.boot({}); f.fill({}); await f.submit();
    const call = f.calls.filter((x) => x.url === 'signup')[0] || {};
    t('بيانات صح ⇒ طلب signup واحد', f.calls.filter((x) => x.url === 'signup').length === 1, f.calls.map((x) => x.url));
    t('الموبايل اتبعت زي ما هو', call.body && call.body.phone === '01012345678', call.body && call.body.phone);
    t('الإيميل اتبعت', call.body && call.body.email === 'ahmed@example.com', call.body && call.body.email);
    t('مفيش رسائل حقول ظاهرة في الطريق السليم', ['name', 'email', 'phone', 'password', 'password2'].every((k) => !f.errOf(k)));
  }

  // ٦) SIGNUP-ERROR-NOT-SHOWN: رد السيرفر غير ٢٠٠ لازم يبان
  {
    const f = await H.boot({ apiFail: 'حسابك موجود بالفعل بس محتاج تأكيد البريد. افتح صفحة الدخول واضغط «أرسل كود التحقق».' });
    f.fill({}); await f.submit();
    const shown = String(f.q('.err').textContent || '');
    t('رد ٤٠٠ من التسجيل بيظهر على الشاشة', shown.indexOf('محتاج تأكيد البريد') >= 0, shown);
    t('رد ٤٠٠ كمان بيطلع توست', f.toasts.some((x) => x[0].indexOf('محتاج تأكيد البريد') >= 0), f.toasts);
    t('الفورم فاضل مفتوح بعد الرفض', !!f.document.querySelector('[name="email"]'));
    t('القيم فضلت بعد الرفض', String(f.q('[name="email"]').value) === 'ahmed@example.com');
  }

  console.log('\nSIGNUP-VALIDATES-IDENTITY-FIELDS: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
