"use strict";
// ============================================================================
// OFFER-ACCEPT-NEEDS-PRICE — مفيش «تم الاتفاق» على عرض بلا سعر
//   node test/offer-accept-needs-price.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('offprice');
const D = H.D, ins = H.ins;
const OA = require(path.join(__dirname, '..', 'offers-accept'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };

// نقفل بوابة تأكيد السعر (بند 168) عشان اللي بيقيس هنا حارس السعر نفسه مش بوابة تانية
try { D.setSetting('price_confirm_enforce', 'false'); } catch (e) { }
const now = D.now();
ins('parties', { code: 'CL-OP', type: 'عميل مباشر', name: 'عميل عرض', status: 'نشط', approval: 'معتمد', tax_class: 'شركة', credit_limit: 500000, created_at: now });
ins('offers', { code: 'ORD-T1', date: '2026-12-22', client: 'CL-OP', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: null, tons: 20, ops_owner: 'op1', approval: 'معتمد', created_at: now, is_test: 0 });

const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
const mkctx = (body, user) => ({
  req: {}, res: {}, p: ['offers', 'ORD-T1', 'accept'], method: 'POST', u: user,
  send: () => {}, readBody: async () => body, bad, forbid, nf, ip: '127.0.0.1',
});

(async () => {
  let err = null;
  try { await OA.route(mkctx({ action: 'accept' }, { username: 'op1', role: 'operations' })); } catch (e) { err = e; }
  ok(!!err && err.status === 400, '(١) قبول عرض بلا سعر => 400', err && (err.status + ' ' + err.message));
  // ٢٨ ديسمبر ٢٠٢٦ (main ٤:٠٦م): بوابة اعتماد سعر العميل (UJ-DEP-17) بترد الأول، فرسالة «بلا سعر»
  // بقت «سعر العميل لسه ماوافقش عليه مدير الحساب» — الرفض ٤٠٠ هو اللي يهم هنا.
  ok(!!err && /(بلا سعر|سعر العميل)/.test(String(err.message)), '(١) الرفض بيكلّم عن السعر (بلا سعر أو غير معتمد)', err && err.message);
  const st = D.db.prepare("SELECT status FROM offers WHERE code='ORD-T1'").get();
  ok(st && st.status === 'جديد', '(١) الحالة ماتغيّرتش', st && st.status);

  D.db.prepare("UPDATE offers SET price=5000, price_confirmed_at=? WHERE code='ORD-T1'").run(D.now());
  // 2026-12-25 (قرار محمد ٦:٤٥ م): «تم الاتفاق» محتاج اعتماد سعر — بنسجّله هنا عشان الفحص يقيس اللي بيمسكه
  // (السعر الإجباري) مش بوابة الاعتماد.
  require('../priceapprove').approve('ORD-T1', { username: 'acc1', role: 'acc_mgr' }, 'اعتماد اختبار');
  // البذرة: الاعتماد ممكن يمسح ماسك الطلب — بنعيد تثبيته قبل القبول (الطلب لازم يبقى ماسكًا لـop1)
  try { D.db.prepare("UPDATE offers SET ops_owner='op1' WHERE code='ORD-T1'").run(); } catch (e) { }
  // البذرة كانت ناقصة شرط الدفع (قاعدة «مفيش قبول من غير كاش/آجل») — بنكمّلها هنا
  try { D.db.prepare("UPDATE offers SET pay_terms='كاش' WHERE code='ORD-T1'").run(); } catch (e) { }
  let err2 = null;
  try { await OA.route(mkctx({ action: 'accept' }, { username: 'op1', role: 'operations' })); } catch (e) { err2 = e; }
  const st2 = D.db.prepare("SELECT status FROM offers WHERE code='ORD-T1'").get();
  ok(!err2, '(٢) عرض بسعر ٥٠٠٠ (والتأكيد مسجّل) => القبول بيعدي', err2 && err2.message);
  ok(st2 && st2.status === 'تم الاتفاق', '(٢) الحالة بقت تم الاتفاق', st2 && st2.status);

  console.log('');
  // 2026-12-23: نفس عيب deliver-credit-classes — المقبض بيفضل مفتوح فالعملية تعلّق بعد آخر ✓.
  try { H.server.close(); } catch (e) { console.log('WARN close: ' + (e && e.message)); }
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK offer-accept-needs-price — كل الفحوص خضراء');
  process.exit(0);
})();
