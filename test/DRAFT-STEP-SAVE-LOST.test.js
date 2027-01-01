'use strict';
// ============================================================================
// test/DRAFT-STEP-SAVE-LOST.test.js — DRAFT-STEP-SAVE-LOST (٣١ ديسمبر ٢٠٢٦)
//
//   العيب: `POST /api/portal/requests/draft` كان بيرجّع المسودة المفتوحة
//   بـ`return` مبكر **قبل** بلوك حفظ حقول الخطوة. فأي حساب عنده مسودة مفتوحة
//   (وده بيحصل من أول «التالي») كانت كل اختياراته بعد كده — نوع النقل، الميعاد،
//   **والسداد** — بتتبعت وتضيع، والفحص يقول «لازم تحدده».
//
//   المطلوب:
//     ١) أول حفظ ⇒ ٢٠٠ والحقول اتسجلت.
//     ٢) حفظ تاني على نفس المسودة ⇒ ٢٠٠ والحقول **اتحدّثت** (مش ضاعت).
//     ٣) مسودة مفتوحة قديمة بحقول ناقصة ⇒ الحفظ التالي بيكمّلها.
//
//   التشغيل: node test/DRAFT-STEP-SAVE-LOST.test.js
//   قبل الإصلاح بيفشل (٢ و٣)، بعده بيعدي.
// ============================================================================
const H = require('./_evharness').boot('draftsavelost');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const SCHED1 = 'عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ';
const SCHED2 = 'فوري';

H.ins('parties', { code: 'CL-DS1', name: 'عميل حفظ الخطوات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const uid = H.user('ds.client', 'portal', { party: 'CL-DS1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);

const read = async (code) => {
  const g = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  let r = {}; try { r = JSON.parse(String(g.body)); } catch (e) { r = {}; }
  return r;
};

(async () => {
  // ---------- ١) أول حفظ ----------
  const d1 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: { truck_type: 'تريلا ستارة', from_place: 'القاهرة', to_place: 'الإسكندرية', pay_terms: SCHED1 } });
  eq(d1.status, 200, '١) أول حفظ ⇒ ٢٠٠', d1.body);
  let code = ''; try { code = JSON.parse(String(d1.body)).code; } catch (e) { code = ''; }
  ok(!!code, '١) المسودة رجّعت رقم', d1.body);

  const r1 = await read(code);
  eq(r1.truck_type, 'تريلا ستارة', '١) نوع النقل اتسجل');
  eq(r1.pay && r1.pay.requested, 'installments', '١) اختيار السداد اتسجل كطلب', JSON.stringify(r1.pay));

  // ---------- ٢) حفظ تاني على نفس المسودة — ده اللي كان بيضيع ----------
  const d2 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: { truck_type: 'تريلا مبردة', to_place: 'أسوان', pay_terms: SCHED2 } });
  eq(d2.status, 200, '٢) الحفظ التاني ⇒ ٢٠٠', d2.body);
  let code2 = '', reused = null;
  try { const j = JSON.parse(String(d2.body)); code2 = j.code; reused = j.reused; } catch (e) { }
  eq(code2, code, '٢) نفس المسودة (مفيش مسودة جديدة)', code2);
  ok(reused === true, '٢) الرد بيقول إنها مسودة معاد استخدامها', String(reused));

  const r2 = await read(code);
  eq(r2.truck_type, 'تريلا مبردة', '٢) نوع النقل **اتحدّث** في الحفظ التاني (كان بيضيع)');
  eq(r2.to_place, 'أسوان', '٢) مكان التسليم اتحدّث');
  eq(r2.pay && r2.pay.requested, 'immediate', '٢) اختيار السداد اتحدّث (كان بيفضل فاضي)', JSON.stringify(r2.pay));

  const cnt = H.db.prepare("SELECT count(*) c FROM offers WHERE client='CL-DS1' AND status='مسودة'").get().c;
  eq(cnt, 1, '٢) مسودة واحدة بس للحساب (مفيش تكرار)');

  // ---------- ٣) مسودة قديمة مفتوحة بحقول ناقصة ----------
  H.ins('parties', { code: 'CL-DS2', name: 'عميل مسودة قديمة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  const uid2 = H.user('ds2.client', 'portal', { party: 'CL-DS2', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
  const ck2 = H.sess(uid2);
  H.ins('offers', { code: 'ORD-DS-OLD', date: '2026-12-29', client: 'CL-DS2', status: 'مسودة', from_place: '', to_place: '', source: 'تطبيق' });

  const d3 = await H.call('POST', '/api/portal/requests/draft', { cookie: ck2, body: { truck_type: 'جامبو', to_place: 'الأقصر', pay_terms: SCHED1 } });
  eq(d3.status, 200, '٣) حفظ على مسودة قديمة ⇒ ٢٠٠', d3.body);
  let code3 = ''; try { code3 = JSON.parse(String(d3.body)).code; } catch (e) { }
  eq(code3, 'ORD-DS-OLD', '٣) كمّل على المسودة القديمة بنفس كودها', code3);
  const old = H.db.prepare("SELECT truck_type, to_place, pay_terms_requested FROM offers WHERE code='ORD-DS-OLD'").get() || {};
  eq(old.truck_type, 'جامبو', '٣) نوع النقل اتملى على المسودة القديمة');
  eq(old.to_place, 'الأقصر', '٣) مكان التسليم اتملى');
  eq(old.pay_terms_requested, 'installments', '٣) السداد اتملى', old.pay_terms_requested);

  console.log((fails ? 'FAIL' : 'OK') + ' draft-step-save — ' + (checks - fails) + '/' + checks);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
