'use strict';
// ============================================================================
// OFFER-PRICE-FIELD-NAME-SILENT — حقل باسم غلط على العرض (client_price) كان بيرجع ٢٠٠
//   ويعدّل الوحدة ويسيب السعر فاضي. القرار (main ٣١ ديسمبر ٢٠٢٦): العرض يرفض أي حقل
//   مش في تعريفه، ٤٠٠ برسالة بتقول اسم الحقل الصح. باقي الكيانات زي ما هي.
//   node test/OFFER-PRICE-FIELD-NAME-SILENT.test.js
// ============================================================================
const H = require('./_evharness').boot('offerprice');
const D = H.D;
const ADMIN = H.sess(H.user('op_admin', 'admin', {}));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 160).replace(/\n/g, ' ');

const base = { from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, date: '2026-12-31', status: 'جديد', pay_terms: 'كاش', unit: 'طن', qty_plan: 20, deliver_by: '2027-01-10', weigh_tol: 0.003, cargo_type: 'بضائع عامة', receiver_name: 'مستلم', receiver_phone: '01000000000' };

(async () => {
  H.ins('parties', { code: 'CL-OP1', name: 'عميل إثبات الحقل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', phone: '01000000777', created_at: D.now() });
  try { D.bump(); } catch (e) {}

  // ١) الحقل الغلط بيترفض وبيقول الاسم الصح
  const r1 = await H.call('POST', '/api/offers', { cookie: ADMIN, body: Object.assign({}, base, { client_price: 25000 }) });
  ok(r1.status === 400, 'client_price على العرض = ٤٠٠ (مش ٢٠٠ صامت)', S(r1));
  ok(/client_price/.test(String(r1.body || '')), 'الرسالة بتسمّي الحقل الغلط', String(r1.body || '').slice(0, 120));
  ok(/price/.test(String(r1.body || '')), 'الرسالة بتقول اسم الحقل الصح', String(r1.body || '').slice(0, 160));

  // ٢) مفيش عرض اتكتب بالغلط
  const n0 = D.db.prepare("SELECT COUNT(*) c FROM offers WHERE from_place='القاهرة'").get().c;
  ok(n0 === 0, 'مفيش عرض اتسجل من الطلب المرفوض', 'count=' + n0);

  // ٣) الحقل الصح بيمشي والسعر بيتحفظ
  const r2 = await H.call('POST', '/api/offers', { cookie: ADMIN, body: Object.assign({}, base, { client: 'CL-OP1', price: 25000 }) });
  ok(r2.status === 200, 'price على العرض عدّى', S(r2));
  const code = (r2.json && (r2.json.code || (r2.json.row && r2.json.row.code))) || null;
  ok(!!code, 'كود العرض رجع', code || S(r2));
  const row = code ? D.db.prepare('SELECT price FROM offers WHERE code=?').get(code) : null;
  ok(row && Number(row.price) === 25000, 'السعر اتحفظ فعلًا', row && row.price);

  // ٤) أي حقل غريب تاني بيترفض كمان (مش client_price بس)
  const r3 = await H.call('POST', '/api/offers', { cookie: ADMIN, body: Object.assign({}, base, { supplier_price: 1 }) });
  ok(r3.status === 400 && /supplier_price/.test(String(r3.body || '')), 'أي حقل مش معروف بيترفض', S(r3));

  // ٥) الكيانات التانية زي ما هي — عمليات بحقل client_price (شرعي هناك) لسه شغالة
  const r4 = await H.call('POST', '/api/operations', { cookie: ADMIN, body: { from_place_id: 'PL-X', to_place_id: 'PL-Y', start_date: '2026-12-31', c_rate: 1, s_rate: 1, c_cur: 'EGP', s_cur: 'EGP' } });
  ok(r4.status === 400 && !/حقل غير معروف/.test(String(r4.body || '')), 'الحارس على العروض بس (العمليات ردّت بسبب بياناتها مش الحقل)', S(r4));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
