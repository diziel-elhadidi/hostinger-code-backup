'use strict';
// ============================================================================
// BOL-ISSUE-PRINT-GATE-400 — «البوليصة مش بتطلع — 400 PRINT_GATE».
//   الحكم بالدريل (أمر الوالد ٢٦ ديسمبر): بنبني نقلة كاملة ونطبعها.
//   النتيجة المقيسة: البوابة بترفض بأسباب مسمّاة لما الربط ناقص (الجهة المشغّلة/الشاحن/المسافة)،
//   وبتعدّي ٢٠٠ لما النقلة كاملة — يعني العيب في البيانات المربوطة مش في الكود.
//   node test/bol-issue-print-gate-400.named.test.cjs
// ============================================================================
const H = require('./_evharness').boot('bol-print-gate');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

(async () => {
  const now = H.D.now();
  H.ins('parties', { code: 'CL-B1', name: 'عميل بوليصة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
  H.ins('parties', { code: 'SUP-B1', name: 'مورد بوليصة', type: 'مورد', status: 'نشط', approval: 'معتمد', created_at: now });
  H.ins('places', { code: 'PL-CAI', name: 'القاهرة', city: 'القاهرة', created_at: now });
  H.ins('places', { code: 'PL-ALX', name: 'الإسكندرية', city: 'الإسكندرية', created_at: now });
  H.ins('trucks', { code: 'TR-B1', head_plate: 'ب و ل 1', type: 'تريلا', status: 'متاحة', owner1: 'SUP-B1', supplier: 'SUP-B1', license_owner_name: 'مورد بوليصة', insurance_exp: '2027-12-31', head_exp: '2027-12-31', gps_no: 'G1', created_at: now });
  H.ins('drivers', { code: 'DR-B1', name: 'سواق بوليصة', phone: '01000000031', status: 'نشط', national_id: '29001011234567', license_exp: '2027-12-31', license_no: 'L-1', face_ref_doc: 'DOC-F1', face_ref_approved: 'admin', created_at: now });
  H.ins('documents', { code: 'DOC-F1', kind: 'صورة الوش', name: 'f.jpg', stored: 'f.jpg', uploaded_at: now, created_at: now });
  H.ins('offers', { code: 'OF-B1', date: '2026-12-18', client: 'CL-B1', operator: 'OPR-B1', shipper: 'SHP-B1', from_place: 'القاهرة', to_place: 'الإسكندرية', from_place_id: 'PL-CAI', to_place_id: 'PL-ALX', status: 'مقبول', price: 20000, tons: 20, pay_terms: 'cash', created_at: now });
  H.ins('operations', { code: 'OP-B1', offer: 'OF-B1', status: 'تم التسليم', start_date: '2026-12-20', delivery_date: '2026-12-22', on_time: 'نعم', client: 'CL-B1', supplier: 'SUP-B1', truck: 'TR-B1', driver: 'DR-B1', tons: 20, c_rate: 1000, s_rate: 800, shipper: 'SHP-B1', operator: 'OPR-B1', distance_km: 220, client_name: 'عميل بوليصة', operator_name: 'المشغل', from_place_id: 'PL-CAI', to_place_id: 'PL-ALX', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'جاف', created_at: now });
  H.D.setSetting('company_tax_id', '123-456-789');
  H.D.setSetting('company_cr', 'CR-99887');
  H.D.setSetting('bol_vat_base_ready', true);
  H.D.setSetting('bol_terms_review', { approved: true, by: 'admin', at: now });
  H.D.setSetting('vat_registered', true);
  const ck = H.sess(H.user('bol_admin', 'admin'));

  // (١) نقلة مربوطة بالكامل ⇒ البوليصة بتطلع
  const a = await H.call('POST', '/api/bol/issue', { cookie: ck, body: { op_code: 'OP-B1' } });
  let aJson = {}; try { aJson = JSON.parse(a.body); } catch (e) {}
  ok(a.status === 200 && !!aJson.bol_no, 'نقلة كاملة ⇒ البوليصة بتطلع ٢٠٠ برقم بوليصة', a.status + ' ' + String(a.body).slice(0, 160));
  ok(aJson.missing && aJson.missing.length === 0, 'مفيش نواقص في السنابشوت وقت الإصدار', JSON.stringify(aJson.missing));

  // (٢) نفس النقلة من غير ربط المورد على العربية ⇒ ٤٠٠ بسبب مسمّى (البوابة شغالة، مش عطل)
  H.D.db.prepare("UPDATE trucks SET supplier=NULL WHERE code='TR-B1'").run(); try { H.D.bump(); } catch (e) {}
  H.ins('operations', { code: 'OP-B2', offer: 'OF-B1', status: 'تم التسليم', start_date: '2026-12-20', delivery_date: '2026-12-22', client: 'CL-B1', supplier: '', truck: 'TR-B1', driver: 'DR-B1', tons: 20, c_rate: 1000, s_rate: 800, shipper: 'SHP-B1', operator: 'OPR-B1', distance_km: 220, client_name: 'عميل بوليصة', operator_name: 'المشغل', from_place_id: 'PL-CAI', to_place_id: 'PL-ALX', cargo: 'جاف', created_at: now });
  const b = await H.call('POST', '/api/bol/issue', { cookie: ck, body: { op_code: 'OP-B2' } });
  let bJson = {}; try { bJson = JSON.parse(b.body); } catch (e) {}
  ok(b.status === 400 && bJson.error === 'PRINT_GATE', 'ربط ناقص ⇒ ٤٠٠ PRINT_GATE', b.status + ' ' + String(b.body).slice(0, 160));
  ok(Array.isArray(bJson.reasons) && bJson.reasons.some((r) => /operator|supplier|الجهة المشغّلة/.test(String(r))), 'السبب مسمّى: الجهة المشغّلة ناقصة', JSON.stringify(bJson.reasons));

  // (٣) بعد ربط المورد ⇒ البوليصة بتطلع تاني
  H.D.db.prepare("UPDATE trucks SET supplier='SUP-B1' WHERE code='TR-B1'").run(); try { H.D.bump(); } catch (e) {}
  const c = await H.call('POST', '/api/bol/issue', { cookie: ck, body: { op_code: 'OP-B2' } });
  let cJson = {}; try { cJson = JSON.parse(c.body); } catch (e) {}
  ok(c.status === 200 && !!cJson.bol_no, 'بعد ربط المورد ⇒ ٢٠٠ برقم بوليصة', c.status + ' ' + String(c.body).slice(0, 300));

  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
