'use strict';
// ============================================================================
// test/BOL-PRINT-GATE-BLOCKS-ALL-TRIPS.test.js — البند: BOL-PRINT-GATE-BLOCKS-ALL-TRIPS
//   الشرط: البوابة بتمنع اللي ناقص بس — النقلة الكاملة بتصدر عادي (200 + رقم بوليصة)،
//   مش كل النقلات مقفولة. الشروط السبعة بتتقفل واحدة واحدة، ولما كلها تتحقق البوابة تفتح.
//   الفحص على الراوت الحقيقي POST /api/bol/issue.
//   node test/BOL-PRINT-GATE-BLOCKS-ALL-TRIPS.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bolgate');
const T = H.harness('BOL-PRINT-GATE-BLOCKS-ALL-TRIPS');

// شروط الإصدار: إقرار الشروط + السجل التجاري والرقم الضريبي + وعاء الضريبة جاهز
const set = (k, v) => B.D.db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run(k, JSON.stringify(v));

B.ins('parties', { code: 'CD-GT', name: 'عميل بوابة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('parties', { code: 'SP-GT', name: 'جهة مشغلة', type: 'مورد', status: 'نشط', approval: 'معتمد', commercial_reg: 'CR-1', tax_no: 'TAX-1' });
B.ins('trucks', { code: 'TR-GT', head_plate: 'ب و ٧٧', type: 'تريلا', status: 'متاحة', head_exp: '2027-12-31', supplier: 'SP-GT' });
B.ins('drivers', { code: 'DR-GT', name: 'سواق بوابة', phone: '01000000765', license_no: 'LIC-GT', license_exp: '2028-01-01', status: 'نشط' });
B.ins('offers', { code: 'ORD-GT', client: 'CD-GT', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28', distance_km: 380, declared_value: 50000 });
B.ins('operations', {
  code: 'OP-GT', client: 'CD-GT', offer: 'ORD-GT', driver: 'DR-GT', truck: 'TR-GT', supplier: 'SP-GT',
  receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', status: 'جاري التنفيذ', start_date: '2026-12-29',
  c_rate: 600, s_rate: 500, qty_plan: 20, qty_actual: 20, distance_km: 380, declared_value: 50000, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا',
});

const TOK = B.sess(B.user('ops-gt', 'operations', {}));
const CK = 'sid=' + TOK + '; csid=' + TOK;
const post = () => B.call('POST', '/api/bol/issue', { cookie: CK, body: { op_code: 'OP-GT' } });
const parse = (r) => { try { return typeof r.body === 'object' && r.body ? r.body : JSON.parse(String(r.body)); } catch (e) { return {}; } };

(async () => {
  // (١) قبل استكمال شروط الإعدادات: البوابة مقفولة بأسباب
  const a = await post(); const A = parse(a);
  T.ok(a.status === 400 && Array.isArray(A.reasons) && A.reasons.length > 0, 'BOL-PRINT-GATE-BLOCKS-ALL-TRIPS: البوابة بتقفل الناقص وتقول السبب', a.status + ' ' + JSON.stringify(A.reasons || []).slice(0, 100));

  // (٢) استكمال شروط الإعدادات ⇒ نفس النقلة بتصدر
  set('bol_terms_review', { approved: true, by: 'tester', at: new Date().toISOString() });
  set('company_tax_id', '123-456-789');
  set('company_cr', 'CR-100');
  set('bol_vat_base_ready', true);
  const b = await post(); const Bd = parse(b);
  T.ok(b.status === 200 && /^[A-Z]{3,4}-[0-9]{4}-[0-9]+$/.test(String(Bd.bol_no || '')), 'BOL-PRINT-GATE-BLOCKS-ALL-TRIPS: النقلة الكاملة بتصدر (200 + رقم بوليصة)', b.status + ' ' + String(Bd.bol_no) + ' ' + JSON.stringify(Bd.missing || []).slice(0, 120));

  // (٣) البوابة مش مفتوحة على البحري: إصدار تاني لنفس النقلة = 409 مش بوليصة تانية
  const c = await post(); const Cd = parse(c);
  T.ok(c.status === 409 && Cd.error === 'BOL_EXISTS', 'BOL-PRINT-GATE-BLOCKS-ALL-TRIPS: مفيش بوليصة تانية لنفس النقلة (409)', c.status + ' ' + String(Cd.error));

  // (٤) نقلة تانية ناقصة (مفيش مستلم) لسه مقفولة ⇒ البوابة بتفرّق بين الكاملة والناقصة
  B.ins('operations', { code: 'OP-GT2', client: 'CD-GT', offer: 'ORD-GT', driver: 'DR-GT', truck: 'TR-GT', supplier: 'SP-GT', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, qty_actual: 20, distance_km: 380, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });
  const d = await B.call('POST', '/api/bol/issue', { cookie: CK, body: { op_code: 'OP-GT2' } });
  T.ok(d.status === 400, 'BOL-PRINT-GATE-BLOCKS-ALL-TRIPS: النقلة الناقصة (بلا مستلم) لسه مقفولة', d.status);
  T.done();
})();
