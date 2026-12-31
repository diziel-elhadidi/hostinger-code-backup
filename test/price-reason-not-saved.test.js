'use strict';
// ============================================================================
// test/price-reason-not-saved.test.js — PRICE-REASON-NOT-SAVED (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   العيب: «سبب تعديل السعر» مطلوب في الواجهة، وبعد الحفظ بيتكتب null على صف العرض
//   (offers.price_reason) — فالسبب يضيع من الشاشة/التصدير، والقراءة بترجع فاضي.
//   المطلوب: (١) السبب يتحفظ على العرض زي ما بيتحفظ في سجل التفاوض offer_prices
//            (٢) إجباري على السيرفر لأي تغيير سعر على عرض سبق له سعر (حتى لو العمود فاضي والسجل فيه سعر)
//            (٣) تغيير سعر من غير سبب = رفض برسالة، مش حفظ صامت
//   node test/price-reason-not-saved.test.js
// ============================================================================
process.env.CREDIT_GATE_MODE = 'off';   // البند عن سبب السعر مش عن بوابة الائتمان — البوابة مقفولة في الفيكستشر
const H = require('./_evharness').boot('pricereason');
const D = H.D;

(async () => {
  const uid = H.user('adm-pr', 'admin');
  const cookie = H.sess(uid);
  H.ins('employees', { code: 'EMP-PR', name: 'سيلز سبب السعر', role: 'سيلز', status: 'نشط', created_at: D.now() });
  H.ins('parties', { code: 'CL-PR', name: 'عميل سبب السعر', type: 'عميل مباشر', tax_class: 'شركة', client_class: 'شركة', national_id: '29001013333311', tax_no: '700-123-456', address: 'القاهرة', contact: 'مسؤول', phone: '01000003311', approval: 'معتمد', status: 'نشط', created_at: D.now() });
  D.setSetting('credit_gate_mode', 'off'); D.setSetting('credit_gate_off', true);   // البند عن سبب السعر مش عن بوابة الائتمان — البوابة مقفولة في الفيكستشر
  // بوابة توزيع المبيعات (٢٩ ديسمبر): العرض لازم يكون موزّع على مبيعات قبل تعديل سعره
  const base = { client: 'CL-PR', sales_emp: 'EMP-PR', from_place: 'أ', to_place: 'ب', currency: 'EGP', s_currency: 'EGP', tons: 30, trucks_needed: 1, deliver_by: '2027-01-10', weigh_tol: 0.003, start_date: '2026-12-22', calc: 'بالوزن (طن)', unit: 'طن', credit_override: 'استثناء إداري معتمد من المالك' };
  const codeOf = (r) => (r.json && (r.json.code || (r.json.row && r.json.row.code) || (r.json.offer && r.json.offer.code))) || null;
  const offerRow = (c) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(c)) || {};
  const priceRows = (c) => D.db.prepare('SELECT price, reason FROM offer_prices WHERE offer=? ORDER BY id').all(String(c));

  // ---------- ١) أول سعر: مفيش سبب مطلوب، ومفيش null بيتكتب بالغلط ----------
  const r1 = await H.call('POST', '/api/offers', { cookie, body: Object.assign({}, base, { price: 3000 }) });
  const c1 = codeOf(r1);
  // sales_emp حقل noform — مش بيتكتب من الـAPI، فبيتحدد على الصف مباشرة (زي طابور التوزيع)
  if (c1) { try { D.db.prepare("UPDATE offers SET sales_emp='EMP-PR' WHERE code=?").run(String(c1)); D.bump(); } catch (e) {} }
  // وثائق العميل معتمدة — بوابة التسعير بتقرا docscore
  for (const kind of ['بطاقة الرقم القومي', 'السجل التجاري', 'البطاقة الضريبية']) {
    const aid = H.ins('attachments', { entity: 'parties', ref_code: 'CL-PR', kind, name: 'd.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: D.now() });
    try { H.ins('docscore_approvals', { entity: 'parties', ref_code: 'CL-PR', kind, attachment_id: aid, state: 'معتمد', by_user: 'acc', at: D.now() }); } catch (e) {}
  }
  try { D.bump(); } catch (e) {}
  H.ok('١) العرض اتعمل', (r1.status === 200 || r1.status === 201) && !!c1, r1.status + ' · ' + String(r1.body).slice(0, 160));
  H.ok('١) أول سعر بيتسجل في سجل التفاوض', priceRows(c1).length === 1, JSON.stringify(priceRows(c1)));

  // ---------- ٢) تغيير السعر بسبب: السبب يتحفظ على العرض وعلى السجل ----------
  const r2 = await H.call('PUT', '/api/offers/' + c1, { cookie, body: { price: 3050, price_reason: 'تفاوض العميل على ٣٠٥٠' } });
  H.ok('٢) التعديل بسبب اتحفظ', r2.status === 200, r2.status + ' · ' + String(r2.body).slice(0, 160));
  H.ok('٢) السبب اتحفظ على صف العرض (مش null)', offerRow(c1).price_reason === 'تفاوض العميل على ٣٠٥٠', JSON.stringify(offerRow(c1).price_reason));
  const pr = priceRows(c1);
  H.ok('٢) السبب اتحفظ في سجل التفاوض كمان', pr.length === 2 && pr[pr.length - 1].reason === 'تفاوض العميل على ٣٠٥٠', JSON.stringify(pr));
  H.ok('٢) السعر القديم لسه في السجل (مفيش مسح)', pr[0].price === 3000, JSON.stringify(pr[0]));

  // ---------- ٣) تغيير سعر من غير سبب = رفض برسالة ----------
  const r3 = await H.call('PUT', '/api/offers/' + c1, { cookie, body: { price: 3060 } });
  H.ok('٣) تغيير سعر من غير سبب مرفوض', r3.status >= 400 && r3.status < 500, r3.status + ' · ' + String(r3.body).slice(0, 160));
  H.ok('٣) الرفض فيه رسالة بتطلب السبب', /سبب/.test(String(r3.body || '')), String(r3.body).slice(0, 200));
  H.ok('٣) السعر ماتغيّرش في القاعدة', +offerRow(c1).price === 3050, String(offerRow(c1).price));
  H.ok('٣) السبب القديم ماتمسحش', offerRow(c1).price_reason === 'تفاوض العميل على ٣٠٥٠', JSON.stringify(offerRow(c1).price_reason));

  // ---------- ٤) العمود فاضي والسجل فيه سعر: السبب إجباري برضه ----------
  D.db.prepare('UPDATE offers SET price=NULL, price_reason=NULL WHERE code=?').run(String(c1));
  D.bump();
  const r4 = await H.call('PUT', '/api/offers/' + c1, { cookie, body: { price: 3200 } });
  H.ok('٤) عرض سبق له سعر في السجل: من غير سبب مرفوض', r4.status >= 400 && r4.status < 500, r4.status + ' · ' + String(r4.body).slice(0, 160));

  // ---------- ٥) نفس السبب بيظهر في قراءة العرض (الشاشة بتقرا من صف العرض) ----------
  const r5 = await H.call('PUT', '/api/offers/' + c1, { cookie, body: { price: 3200, price_reason: 'رجوع للسعر القديم بعد شكوى' } });
  H.ok('٥) التعديل اتحفظ', r5.status === 200, r5.status);
  const rd = await H.call('GET', '/api/offers/' + c1, { cookie });
  H.ok('٥) قراءة العرض بترجّع السبب مش null', rd.status === 200 && (rd.json && (rd.json.price_reason === 'رجوع للسعر القديم بعد شكوى' || (rd.json.row && rd.json.row.price_reason === 'رجوع للسعر القديم بعد شكوى'))), JSON.stringify(rd.json && (rd.json.price_reason || (rd.json.row || {}).price_reason)));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
