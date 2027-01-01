// APP-CLIENT-SIGNUP-CLIENT-CLASS — التسجيل بيبعت «نوع العميل» والسيرفر بيخزنه
// node test/APP-CLIENT-SIGNUP-CLIENT-CLASS.test.js
const H = require('./_evharness').boot('client-class');
const D = require('../db');
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 180) : '')); } };
(async () => {
  try {
    const phone = '01001112231';   // ١ يناير ٢٠٢٧: الإيميل بقى إجباري بقرار محمد — التيست كان بيبعت تسجيل من غيره فبقى ٤٠٠
    const su = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'شركة نوع العميل', phone, email: 'cc1@ex.com', password: 'Abc12345', client_class: 'شركة', accept_terms: true } });
    ok(su.status === 200 || su.status === 201, '١) تسجيل عميل بـ client_class=شركة بيعدي', su.status + ' ' + String(su.body).slice(0, 100));
    const p = D.withTest(() => D.db.prepare("SELECT * FROM parties WHERE phone=?").get(phone));
    ok(!!p, '٢) الطرف اتكتب', p && p.code);
    ok(p && String(p.client_class || '').includes('شركة'), '٣) نوع العميل متخزن على الطرف', p && p.client_class);
    const phone2 = '01001112232';
    const bad = await H.call('POST', '/api/signup', { body: { kind: 'client', name: 'عميل بدون نوع', phone: phone2, email: 'cc2@ex.com', password: 'Abc12345', accept_terms: true } });
    ok(bad.status === 400, '٤) عميل من غير client_class بيترفض (400)', bad.status + ' ' + String(bad.body).slice(0, 100));
    const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    ok(/client_class/.test(APP), '٥) واجهة الويب بتبعت client_class', '');
  } catch (e) { fail++; console.log('FAIL استثناء: ' + (e && e.message)); }
  console.log('\nAPP-CLIENT-SIGNUP-CLIENT-CLASS: ' + pass + ' ok / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
