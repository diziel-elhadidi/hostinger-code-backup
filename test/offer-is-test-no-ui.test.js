'use strict';
// ============================================================================
// test/offer-is-test-no-ui.test.js — OFFER-IS-TEST-NO-UI (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   العيب: علامة is_test على الطلبات مالهاش مسار من الواجهة — مفيش شاشة أو زرار بيعلّم الطلب كتيست.
//   اللي الفحص بيثبته:
//     (١) مسار السيرفر POST /api/offers/:code/test-flag بيكتب العلامة فعلًا (وبيشيلها)
//     (٢) إدارة فقط (admin/executive) — غيرهم ممنوع
//     (٣) بسبب مكتوب إجباري، وكل تعليم/شيل بيتسجل في سجل التدقيق
//     (٤) الواجهة فيها الزرار وبينادي المسار ده
//   node test/offer-is-test-no-ui.test.js
// ============================================================================
process.env.CREDIT_GATE_MODE = 'off';
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('offertest');
const D = H.D;

(async () => {
  const uid = H.user('adm-it', 'admin');
  const cookie = H.sess(uid);
  const sid = H.user('sales-it', 'sales');
  const scookie = H.sess(sid);
  H.ins('parties', { code: 'CL-IT', name: 'عميل التيست', type: 'عميل مباشر', tax_class: 'شركة', status: 'نشط' });
  D.bump();
  const base = { client: 'CL-IT', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22', calc: 'بالوزن (طن)', unit: 'طن', pay_terms: 'كاش' };
  const r1 = await H.call('POST', '/api/offers', { cookie, body: base });
  const code = (r1.json && (r1.json.code || (r1.json.row && r1.json.row.code))) || null;
  // الطلب المعلَّم تيست بيختفي من القراءات العادية (ده معنى العلامة) — فبنقراه بـ withTest
  const flag = () => D.withTest(() => { const r = D.db.prepare('SELECT is_test FROM offers WHERE code=?').get(String(code)) || {}; return D.isTestVal(r.is_test) ? 1 : 0; });
  const visibleNormally = () => { try { return !!D.db.prepare('SELECT code FROM offers WHERE code=?').get(String(code)); } catch (e) { return false; } };
  H.ok('٠) الطلب اتعمل', !!code, r1.status + ' · ' + String(r1.body).slice(0, 150));
  H.ok('٠) الطلب مش معلَّم من الأول', flag() === 0, String(flag()));

  // ---------- ١) التعليم ----------
  const on = await H.call('POST', '/api/offers/' + code + '/test-flag', { cookie, body: { on: true, why: 'طلب تدريب لفريق المبيعات' } });
  H.ok('١) التعليم بيرجع ٢٠٠', on.status === 200, on.status + ' · ' + String(on.body).slice(0, 160));
  H.ok('١) العلامة اتكتبت في الداتابيز', flag() === 1, String(flag()));
  H.ok('١) الطلب المعلَّم تيست خرج من القراءات العادية (مش بيظهر كشغل حقيقي)', visibleNormally() === false);
  const au = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='offer_test_on' AND code=?").get(String(code));
  H.ok('١) التعليم متسجل في سجل التدقيق بسبب', Number(au.n) >= 1, JSON.stringify(au));

  // ---------- ٢) من غير سبب مرفوض ----------
  const noWhy = await H.call('POST', '/api/offers/' + code + '/test-flag', { cookie, body: { on: false } });
  H.ok('٢) من غير سبب مرفوض', noWhy.status === 400, noWhy.status + ' · ' + String(noWhy.body).slice(0, 160));
  H.ok('٢) العلامة لسه متعلمة بعد الرفض', flag() === 1, String(flag()));

  // ---------- ٣) الشيل ----------
  const off = await H.call('POST', '/api/offers/' + code + '/test-flag', { cookie, body: { on: false, why: 'طلب حقيقي مش تدريب' } });
  H.ok('٣) الشيل بيرجع ٢٠٠ والعلامة اتشالت', off.status === 200 && flag() === 0, off.status + ' · ' + String(flag()));
  H.ok('٣) الطلب رجع يظهر في القراءات العادية بعد الشيل', visibleNormally() === true);
  const au2 = D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='offer_test_off' AND code=?").get(String(code));
  H.ok('٣) الشيل متسجل في سجل التدقيق', Number(au2.n) >= 1, JSON.stringify(au2));

  // ---------- ٤) مش أي حد ----------
  const salesTry = await H.call('POST', '/api/offers/' + code + '/test-flag', { cookie: scookie, body: { on: true, why: 'محاولة سيلز' } });
  H.ok('٤) السيلز مش مسموح له يعلّم تيست', salesTry.status === 403, salesTry.status + ' · ' + String(salesTry.body).slice(0, 160));
  H.ok('٤) العلامة ماتغيرتش بعد محاولة السيلز', flag() === 0, String(flag()));

  // ---------- ٥) الواجهة ----------
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('٥) زرار «علّم كتيست» موجود في فورم العرض', /علّم كتيست/.test(app));
  H.ok('٥) الزرار بينادي مسار السيرفر', /offers\/' \+ encodeURIComponent\(row\.code\) \+ '\/test-flag'/.test(app));
  H.ok('٥) الزرار للإدارة بس', /\['admin', 'executive'\]\.includes\(me_\.role\)\) acts\.push\(h\('button', \{ class: 'btn ghost', onclick: async \(\) => \{\n      const on = !isTestVal\(row\.is_test\)/.test(app));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
