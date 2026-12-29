'use strict';
// ============================================================================
// test/offer-save-silent-fail.test.js — OFFER-SAVE-SILENT-FAIL (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   العيب: «حفظ» في فورم العرض مش بيحفظ تغيير الحالة ومفيش رسالة خطأ — /api/offers فضل «قيد التسعير» بعد ٥ ضغطات.
//   اللي الفحص ده بيثبته:
//     (١) السيرفر مش ساكت: تغيير حالة ممنوع بيرجع ٤٠٠ برسالة عربية مفهومة (مش ٢٠٠ بدون أثر)
//     (٢) الحالة بتتحفظ فعلًا لما المسار يسمح — يعني «حفظ» بيحفظ
//     (٣) الواجهة بقت بتعرض رفض السيرفر في توست مش في سطر مخفي جوّه الفورم
//     (٤) ضغط «حفظ» من غير أي تغيير بقى بيقول «مفيش تغيير اتحفظ» بدل ما يقفل النافذة في السكوت
//   node test/offer-save-silent-fail.test.js
// ============================================================================
process.env.CREDIT_GATE_MODE = 'off';
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('offersave');
const D = H.D;

(async () => {
  const uid = H.user('adm-os', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'CL-OS', name: 'عميل الحفظ', type: 'عميل مباشر', tax_class: 'شركة', status: 'نشط' });
  D.bump();
  const base = { client: 'CL-OS', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22', calc: 'بالوزن (طن)', unit: 'طن', pay_terms: 'كاش', price: 3000 };
  const codeOf = (r) => (r.json && (r.json.code || (r.json.row && r.json.row.code) || (r.json.offer && r.json.offer.code))) || null;
  const row = (c) => D.db.prepare('SELECT status, approval, price FROM offers WHERE code=?').get(String(c)) || {};

  const r1 = await H.call('POST', '/api/offers', { cookie, body: base });
  const c1 = codeOf(r1);
  H.ok('٠) العرض اتعمل', (r1.status === 200 || r1.status === 201) && !!c1, r1.status + ' · ' + String(r1.body).slice(0, 160));

  // ---------- ١) المسار الممنوع: رفض برسالة، مش ٢٠٠ صامت ----------
  const before = row(c1).status;
  const r2 = await H.call('PUT', '/api/offers/' + c1, { cookie, body: { status: 'مرسل للعميل' } });
  H.ok('١) تغيير الحالة الممنوع بيرجع ٤٠٠ (مش ٢٠٠ صامت)', r2.status === 400, r2.status + ' · ' + String(r2.body).slice(0, 200));
  H.ok('١) الرد فيه سبب مكتوب للمستخدم', !!(r2.json && String(r2.json.error || '').length > 15), JSON.stringify(r2.json && r2.json.error));
  H.ok('١) الحالة ماتغيّرتش في القاعدة', row(c1).status === before, JSON.stringify({ before, after: row(c1).status }));

  // ---------- ٢) المسار المسموح: الحالة بتتحفظ فعلًا ----------
  D.db.prepare("UPDATE offers SET approval='معتمد' WHERE code=?").run(String(c1));   // اعتماد الإدارة اللي البوابة مستنياه
  D.bump();
  const r3 = await H.call('PUT', '/api/offers/' + c1, { cookie, body: { status: 'مرسل للعميل' } });
  H.ok('٢) بعد الاعتماد: الحفظ بينجح', r3.status === 200, r3.status + ' · ' + String(r3.body).slice(0, 200));
  H.ok('٢) الحالة اتغيرت فعلًا في القاعدة', row(c1).status === 'مرسل للعميل', JSON.stringify(row(c1).status));

  // ---------- ٣) الواجهة: الرفض بيبان في توست ----------
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('٣) الواجهة بتطلع رسالة الخطأ توست كمان مش سطر مخفي', /catch \(e\) \{ const _m = dzSilent\(e\) \? '' : tr\(e\.message\); err\.textContent = _m; if \(_m\) toast\(_m, true\); \}/.test(app));
  H.ok('٤) الحفظ من غير تغيير بيقول «مفيش تغيير اتحفظ» بدل الإغلاق الصامت', /مفيش تغيير اتحفظ — عدّل حاجة الأول/.test(app) && !/if \(!Object\.keys\(body\)\.length\) \{ closeModal\(\); return; \}/.test(app));
  H.ok('٤) النجاح لسه بيقول «تم التعديل»', /'تم التعديل'/.test(app));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
