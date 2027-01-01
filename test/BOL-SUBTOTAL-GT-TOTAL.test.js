'use strict';
// ============================================================================
// test/BOL-SUBTOTAL-GT-TOTAL.test.js — البند: BOL-SUBTOTAL-GT-TOTAL
//   العيب: subtotal ٧١٬٣٤٠ أكبر من total ٦٣٬٣٤٥ لنفس النقلة — الفرق = التأمين المحجوز ١٣٪.
//   القرار (محمد، (أ)): التأمين المحجوز **جوّه** إجمالي العميل ⇒ الاتنين ٧١٬٣٤٠.
//   النقلة بتتعمل من **راوت التطبيق** (`POST /api/operations`) + الاعتماد من راوت الموافقات،
//   مش INSERT مباشر — عشان stampNew و _due و adminfee يشتغلوا زي الإنتاج.
//   node test/BOL-SUBTOTAL-GT-TOTAL.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bolsub');
const T = H.harness('BOL-SUBTOTAL-GT-TOTAL');

B.ins('places', { code: 'PL-CAI', name: 'القاهرة', kind: 'مدينة', active: 1 });
B.ins('places', { code: 'PL-ASY', name: 'أسيوط', kind: 'مدينة', active: 1 });
B.ins('parties', { code: 'CD-B2', name: 'عميل B2', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trailers', { code: 'TL-B2', plate: 'م ق ٤', type: 'مقطورة', status: 'متاحة', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-B2', head_plate: 'ب ت ٤', type: 'تريلا', status: 'متاحة', approval: 'معتمد', head_exp: '2027-12-31', insurance_exp: '2027-12-31', trailer: 'TL-B2' });
B.ins('drivers', { code: 'DR-B2', name: 'سواق', phone: '01000000777', license_no: 'LIC-B2', license_exp: '2028-01-01', national_id: '29001011234567', status: 'نشط', approval: 'معتمد' });
for (const k of ['صورة', 'بطاقة / سجل تجاري', 'التأمين']) B.ins('attachments', { entity: 'drivers', ref_code: 'DR-B2', kind: k, name: k + '.pdf', mime: 'application/pdf', size: 10, stored: k + '.pdf', review: 'معتمد', created_at: '2026-12-01' });
B.ins('offers', { code: 'ORD-B2', client: 'CD-B2', from_place: 'PL-CAI', to_place: 'PL-ASY', cargo: 'أسمنت', tons: 30, qty_plan: 1, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.D.db.prepare("INSERT OR REPLACE INTO settings (k,v) VALUES ('docs_gate_min_trucks','0'),('docs_gate_min_drivers','0')").run(); B.D.bump();

const A = B.sess(B.user('adm-b2', 'admin', {})); const ACK = 'sid=' + A + '; csid=' + A;
const E = B.sess(B.user('exec-b2', 'executive', {})); const ECK = 'sid=' + E + '; csid=' + E;
const r2 = (x) => Math.round((+x || 0) * 100) / 100;

(async () => {
  // (١) النقلة من الراوت الحقيقي — نفس أرقام العيب (c_rate ٦١٬٥٠٠ · s_rate ٤٩٬٥٠٠ · c_vat «لا»)
  const cr = await B.call('POST', '/api/operations', { cookie: ACK, body: { client: 'CD-B2', offer: 'ORD-B2', truck: 'TR-B2', driver: 'DR-B2', from_place_id: 'PL-CAI', to_place_id: 'PL-ASY', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 61500, s_rate: 49500, qty_plan: 1, qty_actual: 1, c_vat: 'لا', c_cur: 'EGP', s_cur: 'EGP' } });
  const code = (() => { try { return JSON.parse(String(cr.body)).code; } catch (e) { return null; } })();
  T.ok(cr.status === 200 && !!code, 'BOL-SUBTOTAL-GT-TOTAL: النقلة اتخلقت من راوت التطبيق', cr.status + ' ' + code);

  // (٢) الاعتماد من راوت الموافقات (لازم _due يتحقق عشان cinv يتحسب)
  const ap = await B.call('POST', '/api/approvals/operations/' + code + '/approve', { cookie: ECK, body: {} });
  T.ok(ap.status === 200, 'BOL-SUBTOTAL-GT-TOTAL: النقلة اتعمدت من راوت الموافقات', ap.status + ' ' + String(ap.body).slice(0, 100));

  const o = require('../compute').computeAll().maps.ops.get(code) || {};
  T.ok(o._due === true, 'BOL-SUBTOTAL-GT-TOTAL: النقلة مستحقة بعد الاعتماد (_due=true)', String(o._due));
  T.ok(o.insurance_reserved === 7995, 'BOL-SUBTOTAL-GT-TOTAL: التأمين المحجوز = ١٣٪ × ٦١٬٥٠٠ = ٧٬٩٩٥', o.insurance_reserved);

  const ST = require('../settle').settle(code);
  T.ok(ST.subtotal === 71340 && ST.total === 71340, 'BOL-SUBTOTAL-GT-TOTAL: settle — subtotal = total = ٧١٬٣٤٠', ST.subtotal + '/' + ST.total);

  const M = require('../bol').buildSnapshot(o, {}).money || {};
  T.ok(r2(M.client_total) === 71340, 'BOL-SUBTOTAL-GT-TOTAL: إجمالي البوليصة = ٧١٬٣٤٠ (كان ٦٣٬٣٤٥)', M.client_total);
  T.ok(r2(M.client_total) === r2(ST.subtotal), 'BOL-SUBTOTAL-GT-TOTAL: البوليصة والفاتورة على نفس الرقم (مصدر واحد)', 'bol=' + M.client_total + ' settle=' + ST.subtotal);
  T.ok(r2(M.insurance_reserved) === 7995, 'BOL-SUBTOTAL-GT-TOTAL: التأمين ظاهر في لقطة البوليصة (سطر مطبوع)', M.insurance_reserved);
  const lines = r2(M.transport_value || 0) + r2(M.admin_client || 0) + r2(M.expenses_customer || 0) + r2(M.insurance_reserved || 0) + r2(M.vat || 0);
  T.ok(r2(lines - r2(M.client_total)) === 0, 'BOL-SUBTOTAL-GT-TOTAL: مجموع السطور المطبوعة = الإجمالي', 'lines=' + lines + ' total=' + M.client_total);
  T.ok(r2(r2(M.client_total) - 63345) === 7995, 'BOL-SUBTOTAL-GT-TOTAL: الفرق عن الرقم القديم = التأمين بالظبط', r2(r2(M.client_total) - 63345));
  T.done();
})();
