'use strict';
// ============================================================================
// PRICE-AGREEMENT-RECORDED — قرار محمد ١ يناير ٢٠٢٧: «التسعير بالاتفاق سجل».
//   القاعدة المطلوبة: طلب أساسه اتفاق (السعر بيتحدد لكل نقلة مع ديزل/مدير تشغيل العربية)
//   **ميتفعّلش («تم الاتفاق») من غير قبول العميل مسجل بالوقت والهوية** — والسيرفر يرفض.
//   التيست ده بيشغّل مسار القبول الحقيقي (offers-accept.route) على قاعدة حقيقية:
//     الضابط السالب: سعر موجود + مفيش قبول مسجل ⇒ ٤٠٠ والحالة ماتغيّرتش.
//     الضابط الموجب: نفس الطلب + قبول مسجل ⇒ «تم الاتفاق»، وسطر تدقيق فيه السعر ومين قبله.
//     والقاعدة نفسها (pricegate): مفتوحة افتراضيًا، ومابتتقفلش إلا بإعداد صريح.
//   التشغيل: node test/PRICE-AGREEMENT-RECORDED.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('priceargeement');
const D = H.D, ins = H.ins;
const OA = require(path.join(__dirname, '..', 'offers-accept'));
const PG = require(path.join(__dirname, '..', 'pricegate'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
const mkctx = (body, user, code) => ({ req: {}, res: {}, p: ['offers', code, 'accept'], method: 'POST', u: user, send: () => { }, readBody: async () => body, bad, forbid, nf, ip: '127.0.0.1' });

(async () => {
  // (٠) القاعدة نفسها: البوابة مفتوحة افتراضيًا
  ok(PG.enabled({}) === true, '(٠) بوابة تأكيد السعر مفتوحة افتراضيًا');
  ok(PG.enabled({ price_confirm_enforce: false }) === false, '(٠ب) ومابتتقفلش إلا بإعداد صريح');
  { const r = PG.acceptBlocked({ price: 5000, price_confirmed_at: null }, {});
    ok(r.ok === false && r.why === 'PRICE_NOT_CONFIRMED' && /لم يؤكد/.test(String(r.message)), '(٠ج) سعر بلا قبول ⇒ ممنوع برسالة واضحة', r); }

  const now = D.now();
  ins('parties', { code: 'CL-AG', type: 'عميل مباشر', name: 'عميل اتفاق', status: 'نشط', approval: 'معتمد', tax_class: 'شركة', credit_limit: 500000, created_at: now });
  ins('offers', { code: 'ORD-AG', date: '2027-01-01', client: 'CL-AG', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 7000, tons: 20, ops_owner: 'op9', approval: 'معتمد', pay_terms: 'كاش', created_at: now });
  // اعتماد مدير الحساب على السعر (بوابة تانية منفصلة) — عشان التيست يقيس بوابة قبول العميل بس
  require(path.join(__dirname, '..', 'priceapprove')).approve('ORD-AG', { username: 'acc9', role: 'acc_mgr' }, 'اعتماد اختبار');
  try { D.db.prepare("UPDATE offers SET ops_owner='op9' WHERE code='ORD-AG'").run(); } catch (e) { }

  // (١) الضابط السالب: السعر موجود، قبول العميل مش مسجل
  let err = null;
  try { await OA.route(mkctx({ action: 'accept' }, { username: 'op9', role: 'operations' }, 'ORD-AG')); } catch (e) { err = e; }
  ok(!!err && err.status === 400, '(١) سعر بلا قبول عميل ⇒ رفض ٤٠٠', err && (err.status + ' ' + err.message));
  ok(!!err && /(لم يؤكد|تأكيد السعر|السعر النهائي)/.test(String(err.message)), '(١ب) الرفض بيقول إن قبول السعر ناقص', err && err.message);
  { const st = D.db.prepare("SELECT status FROM offers WHERE code='ORD-AG'").get();
    ok(st && st.status !== 'تم الاتفاق', '(١ج) الحالة ماتغيّرتش', st && st.status); }

  // (٢) الضابط الموجب: قبول العميل مسجل بالوقت والهوية
  D.db.prepare("UPDATE offers SET price_confirmed_at=?, price_confirmed_by=? WHERE code='ORD-AG'").run(D.now(), 'client.ag (عميل اتفاق)');
  let err2 = null;
  try { await OA.route(mkctx({ action: 'accept' }, { username: 'op9', role: 'operations' }, 'ORD-AG')); } catch (e) { err2 = e; }
  ok(!err2, '(٢) مع قبول مسجل ⇒ القبول بيعدي', err2 && err2.message);
  { const st = D.db.prepare("SELECT status FROM offers WHERE code='ORD-AG'").get();
    ok(st && st.status === 'تم الاتفاق', '(٢ب) الحالة بقت تم الاتفاق', st && st.status); }

  // (٣) الاتفاق نفسه مسجل: مين قبله وبأي سعر
  { let row = null;
    try { row = D.db.prepare("SELECT user, detail FROM audit WHERE action='offers_accept' AND code='ORD-AG' ORDER BY rowid DESC LIMIT 1").get(); } catch (e) { row = null; }
    const det = row ? String(row.detail || '') : '';
    ok(!!row, '(٣) سطر تدقيق offers_accept اتكتب', row ? 'found' : 'missing');
    ok(/7000/.test(det), '(٣ب) السعر مسجل في سطر التدقيق', det.slice(0, 160));
    ok(String(row && row.user || '') === 'op9', '(٣ج) اللي قبله مسجل بالاسم', row && row.user); }

  console.log('');
  try { H.server.close(); } catch (e) { console.log('WARN close: ' + (e && e.message)); }
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK PRICE-AGREEMENT-RECORDED — كل الفحوص خضراء');
  process.exit(0);
})();
