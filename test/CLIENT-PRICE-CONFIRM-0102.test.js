'use strict';
// ============================================================================
// CLIENT-PRICE-CONFIRM-0102 — ٢ يناير ٢٠٢٧
//   العميل ماكانش يقدر يأكد السعر على عرض معتمد: الراوت بيكتب price_confirmed_at/by،
//   وجارد المبالغ في db.js كان بيعدّهم «حقل فلوس» فبيرمي ٤٠٠ EDIT_REASON_REQUIRED.
//   الإصلاح: أختام التأكيد مش مبالغ — وأي تغيير فعلي في price/amount لسه بيطلب سبب مكتوب.
//   وكمان: الهيدر X-Edit-Reason بقى يوصل لسياق الطلب (كان بيضيع قبل الجارد).
//
//   node test/CLIENT-PRICE-CONFIRM-0102.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('confirm0102');
const D = H.D;

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const S = (r) => r.status + ' ' + String((r && r.body) || '').slice(0, 140);

const now = D.now();
H.ins('employees', { code: 'EMP-CP', name: 'سيلز تأكيد', role: 'سيلز', status: 'نشط', created_at: now });
H.ins('parties', { code: 'CL-CP', type: 'عميل مباشر', name: 'عميل تأكيد', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'شركة', created_at: now });
H.ins('offers', { code: 'OF-CP', date: '2026-12-01', client: 'CL-CP', from_place: 'القاهرة', to_place: 'أسيوط', status: 'مرسل للعميل', approval: 'معتمد', price: 9000, tons: 20, unit: 'طن', pay_terms: 'on_delivery', created_at: now, created_by: 'qa.sal', sales_emp: 'EMP-CP' });
// وثائق العميل معتمدة (بوابة التسعير في orderflow) — مش موضوع الاختبار
for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) {
  try { H.ins('attachments', { entity: 'parties', ref_code: 'CL-CP', kind, name: kind + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: now }); } catch (e) { }
}
try { D.bump(); } catch (e) { }

const CLIENT = H.sess(H.user('qa.client', 'portal', { party: 'CL-CP' }));
const ADMIN = H.sess(H.user('qa.admin', 'admin'));

(async () => {
  // ---------- ١) الإيجابي: العميل يأكد السعر على عرض معتمد ----------
  const c1 = await H.call('POST', '/api/portal/requests/OF-CP/confirm-price', { cookie: CLIENT, body: { price: 9000 } });
  ok('١) تأكيد السعر على عرض معتمد ⇒ ٢٠٠ (كان ٤٠٠ EDIT_REASON_REQUIRED)', c1.status === 200, S(c1));
  try { D.bump(); } catch (e) { }
  const row = D.db.prepare('SELECT price_confirmed_at, price_confirmed_by FROM offers WHERE code=?').get('OF-CP');
  ok('١) التأكيد اتسجل بالوقت والهوية', !!row && !!row.price_confirmed_at && !!row.price_confirmed_by, row);

  // ---------- ٢) السلبي: تعديل السعر نفسه من غير سبب ⇒ لسه ٤٠٠ ----------
  const c2 = await H.call('POST', '/api/orderflow/price/OF-CP', { cookie: ADMIN, body: { price: 12000 } });
  ok('٢) تعديل السعر ٩٬٠٠٠ ⇒ ١٢٬٠٠٠ من غير سبب ⇒ ٤٠٠ (مرفوض بسبب مطلوب)', c2.status === 400 && /سبب/.test(String(c2.body || '')), S(c2));
  try { D.bump(); } catch (e) { }
  const row2 = D.db.prepare('SELECT price FROM offers WHERE code=?').get('OF-CP');
  ok('٢) السعر ما اتغيّرش', Number(row2.price) === 9000, row2.price);

  // ---------- ٣) الهيدر بقى يوصل: نفس التعديل بسبب مكتوب ⇒ ٢٠٠ ----------
  const c3 = await H.call('POST', '/api/orderflow/price/OF-CP', { cookie: ADMIN, body: { price: 12000, reason: 'العميل وافق على سعر جديد بعد تفاوض' }, headers: { 'X-Edit-Reason': 'العميل وافق على سعر جديد بعد تفاوض' } });
  ok('٣) نفس التعديل بسبب في الجسم + الهيدر ⇒ ٢٠٠ (الهيدر بقى يوصل للجارد)', c3.status === 200, S(c3));
  try { D.bump(); } catch (e) { }
  const row3 = D.db.prepare('SELECT price FROM offers WHERE code=?').get('OF-CP');
  ok('٣) السعر اتغيّر فعلًا لـ١٢٬٠٠٠', Number(row3.price) === 12000, row3.price);

  // ---------- ٤) السالب: قيمة سالبة من غير سبب ⇒ ٤٠٠ ----------
  const c4 = await H.call('POST', '/api/orderflow/price/OF-CP', { cookie: ADMIN, body: { price: -5000 } });
  ok('٤) تعديل السعر لقيمة سالبة من غير سبب ⇒ ٤٠٠', c4.status === 400, S(c4));

  // ---------- ٥) تجاوز المستندات + سبب التعديل مع بعض (DOCS-OVERRIDE-KILLS-EDIT-REASON) ----------
  //   عرض لعميل وثائقه ناقصة: الأدمن بيسعّر بسبب تجاوز مستندات + سبب تعديل في الهيدر.
  //   المطلوب: التجاوز يعدّي (٢٠٠) — مش ٤٠٠ «ابعت الهيدر» والهيدر موجود.
  H.ins('parties', { code: 'CL-CP2', type: 'عميل مباشر', name: 'عميل بلا وثائق', status: 'نشط', approval: 'معتمد', credit_limit: 0, client_class: 'شركة', created_at: now });
  H.ins('offers', { code: 'OF-CP2', date: '2026-12-01', client: 'CL-CP2', from_place: 'القاهرة', to_place: 'أسيوط', status: 'مرسل للعميل', approval: 'معتمد', price: 9000, tons: 20, unit: 'طن', pay_terms: 'on_delivery', created_at: now, created_by: 'qa.sal', sales_emp: 'EMP-CP' });
  try { D.bump(); } catch (e) { }
  const c5 = await H.call('PUT', '/api/offers/OF-CP2', { cookie: ADMIN, body: { price: 9200, price_reason: 'سعر جديد بعد تفاوض', docs_override_reason: 'محمد وافق على التسعير قبل استكمال الوثائق' }, headers: { 'X-Edit-Reason': 'سعر جديد بعد تفاوض' } });
  ok('٥) تجاوز مستندات + سبب تعديل مع بعض ⇒ ٢٠٠ (مش ٤٠٠)', c5.status === 200, S(c5));
  try { D.bump(); } catch (e) { }
  const row5 = D.db.prepare('SELECT price FROM offers WHERE code=?').get('OF-CP2');
  ok('٥) السعر اتسعّر فعلًا ٩٬٠٠٠ ⇒ ٩٬٢٠٠', Number(row5.price) === 9200, row5.price);

  // ---------- ٦) ونفس التجاوز من غير سبب تعديل ⇒ لسه ٤٠٠ ----------
  H.ins('offers', { code: 'OF-CP3', date: '2026-12-01', client: 'CL-CP2', from_place: 'القاهرة', to_place: 'أسيوط', status: 'مرسل للعميل', approval: 'معتمد', price: 9000, tons: 20, unit: 'طن', pay_terms: 'on_delivery', created_at: now, created_by: 'qa.sal', sales_emp: 'EMP-CP' });
  try { D.bump(); } catch (e) { }
  const c6 = await H.call('PUT', '/api/offers/OF-CP3', { cookie: ADMIN, body: { price: 11000, docs_override_reason: 'تجاوز مستندات بسبب مكتوب' } });
  ok('٦) نفس التجاوز من غير أي سبب تعديل ⇒ لسه ٤٠٠ (البوابة لسه شغالة لوحدها)', c6.status === 400 && /سبب/.test(String(c6.body || '')), S(c6));
  try { D.bump(); } catch (e) { }
  const row6 = D.db.prepare('SELECT price FROM offers WHERE code=?').get('OF-CP3');
  ok('٦) سعر OF-CP3 ما اتغيّرش (٩٬٠٠٠)', Number(row6.price) === 9000, row6.price);

  // ---------- ٧) الهيدر لوحده على مبلغ نقلة مسلّمة (بحروف صغيرة زي السلك) ⇒ ٢٠٠ ----------
  H.ins('operations', { code: 'OP-CP1', client: 'CL-CP', truck: 'TRK-CP', status: 'تم التسليم', start_date: '2027-01-02', delivery_date: '2027-01-02', c_cur: 'EGP', client_price: 5000, c_rate: 5000, qty_plan: 1, tons: 3 });
  const c7 = await H.call('PUT', '/api/operations/OP-CP1', { cookie: ADMIN, body: { agreed_price: 5200 }, headers: { 'x-edit-reason': 'تصحيح سعر متفق عليه' } });
  ok('٧) سبب في الهيدر بس (بدون سبب في الجسم) ⇒ ٢٠٠', c7.status === 200, S(c7));
  try { D.bump(); } catch (e) { }
  const row7 = D.db.prepare('SELECT agreed_price FROM operations WHERE code=?').get('OP-CP1');
  ok('٧) المبلغ اتكتب فعلًا (٥٬٢٠٠)', Number(row7.agreed_price) === 5200, row7.agreed_price);

  // ---------- ٨) سلبي للهيدر: نفس المبلغ بدون سبب خالص ⇒ لسه ٤٠٠ ----------
  const c8 = await H.call('PUT', '/api/operations/OP-CP1', { cookie: ADMIN, body: { agreed_price: 5400 } });
  ok('٨) بدون سبب خالص ⇒ ٤٠٠', c8.status === 400 && /سبب/.test(String(c8.body || '')), S(c8));
  try { D.bump(); } catch (e) { }
  const row8 = D.db.prepare('SELECT agreed_price FROM operations WHERE code=?').get('OP-CP1');
  ok('٨) المبلغ ما اتغيّرش (٥٬٢٠٠)', Number(row8.agreed_price) === 5200, row8.agreed_price);

  console.log('\nCLIENT-PRICE-CONFIRM-0102: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
