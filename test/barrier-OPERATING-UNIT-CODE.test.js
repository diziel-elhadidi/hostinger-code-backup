'use strict';
// ============================================================================
// test/barrier-OPERATING-UNIT-CODE.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   قرار محمد ٢٩ ديسمبر ١:١٨ص: الوحدة التشغيلية = قاطرة + مقطورة + سائق **بكود واحد**.
//   • السائق لو اتغير ⇒ الكود ثابت   • القاطرة/المقطورة لو اتبدلت ⇒ كود جديد   • مفيش تشغيل من غير سائق
//   الفحص على راوت النقلات الحقيقي + جدول الوحدات الحقيقي.
//   node test/barrier-OPERATING-UNIT-CODE.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('unit-code');
const T = H.harness('OPERATING-UNIT-CODE');
const TU = require('../truckunit');

(async () => {
  TU.ensure();
  try { B.D.setSetting('docs_gate_min_trucks', 0, 'qa'); B.D.setSetting('docs_gate_min_drivers', 0, 'qa'); } catch (e) { }
  B.ins('places', { code: 'PL-CAI', name: 'القاهرة', lat: 30.0444, lng: 31.2357, kind: 'مدينة', active: 1 });
  B.ins('places', { code: 'PL-ASY', name: 'أسيوط', lat: 27.1809, lng: 31.1837, kind: 'مدينة', active: 1 });
  for (const [code, name, nid] of [['DRV-U1', 'سواق أول', '29001011234567'], ['DRV-U2', 'سواق تاني', '29101011234568']]) {
    B.ins('drivers', { code, name, phone: '0100000888' + code.slice(-1), national_id: nid, license_no: '9', license_exp: '2028-12-31', status: 'نشط', approval: 'معتمد' });
    for (const k of ['صورة', 'بطاقة / سجل تجاري', 'التأمين']) B.ins('attachments', { entity: 'drivers', ref_code: code, kind: k, name: 'd.jpg', mime: 'image/jpeg', size: 10, stored: 'qa', review: 'معتمد', created_at: new Date().toISOString(), created_by: 'qa' });
  }
  B.ins('trailers', { code: 'TRL-U1', plate: 'م ق ط 3001', type: 'تريلا', status: 'متاحة', approval: 'معتمد' });
  B.ins('trailers', { code: 'TRL-U2', plate: 'م ق ط 3002', type: 'تريلا', status: 'متاحة', approval: 'معتمد' });
  B.ins('trucks', { code: 'TRK-U1', head_plate: 'ن ق ل 3001', type: 'تريلا', status: 'متاحة', trailer: 'TRL-U1', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31' });
  B.ins('trucks', { code: 'TRK-U2', head_plate: 'ن ق ل 3002', type: 'تريلا', status: 'متاحة', trailer: 'TRL-U2', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31' });
  const uid = B.user('qa.ops.uc', 'operations');
  const CK = 'sid=' + B.sess(uid);

  const body = (truck, driver) => ({ truck, driver, from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'PL-CAI', to_place_id: 'PL-ASY', cargo: 'أسمنت', status: 'جاري التنفيذ', start_date: '2026-12-31' });

  // ١) أول إسناد: كود الوحدة بيتولد من القاطرة + المقطورة
  const r1 = await B.call('POST', '/api/operations', { cookie: CK, body: body('TRK-U1', 'DRV-U1') });
  T.ok(r1.status === 200, 'النقلة اتعملت: ٢٠٠', r1.status + ' ' + String(r1.body).slice(0, 140));
  const code = (r1.json || {}).code;
  const row1 = code ? B.D.db.prepare('SELECT code, truck, trailer_code, driver, unit_code FROM operations WHERE code=?').get(code) : null;
  const want1 = TU.unitCode('TRK-U1', 'TRL-U1');
  T.ok(row1 && String(row1.unit_code || '') === want1, 'كود الوحدة = قاطرة + مقطورة', row1 && row1.unit_code);
  const unitRow = B.D.db.prepare('SELECT * FROM operating_units WHERE code=?').get(want1);
  T.ok(!!unitRow, 'الوحدة اتسجلت في جدول الوحدات', !!unitRow);
  T.ok(unitRow && String(unitRow.driver || '') === 'DRV-U1', 'والوحدة متجمّدة على السواق الأول', unitRow && unitRow.driver);

  // ٢) تغيير السائق: الكود ثابت
  T.ok(!!code, 'النقلة ليها كود', code);
  try { B.D.db.prepare("UPDATE operations SET status='جاري التنفيذ' WHERE code=?").run(code); B.D.bump(); } catch (e) { }   // الراوت بيحط الحالة من سير العمل — الفيكستشر بيثبتها قبل التعديل
  const p1 = await B.call('PUT', '/api/operations/' + encodeURIComponent(code), { cookie: CK, body: { driver: 'DRV-U2', change_reason: 'عطل في العربية الأولى' } });
  T.ok(p1.status === 200, 'تغيير السواق نجح: ٢٠٠', p1.status + ' ' + String(p1.body).slice(0, 140));
  const row2 = B.D.db.prepare('SELECT driver, unit_code FROM operations WHERE code=?').get(code) || {};
  T.ok(String(row2.unit_code || '') === want1, 'الكود ما اتغيّرش مع تغيير السواق', row2.unit_code);
  T.ok(String(row2.driver || '') === 'DRV-U2', 'والسواق اتغير فعلًا على النقلة', row2.driver);
  const unitRow2 = B.D.db.prepare('SELECT driver FROM operating_units WHERE code=?').get(want1) || {};
  T.ok(String(unitRow2.driver || '') === 'DRV-U2', 'والوحدة اتحرّك عليها السواق الجديد', unitRow2.driver);

  // ٣) تغيير القاطرة (ومعاها المقطورة): كود جديد
  const p2 = await B.call('PUT', '/api/operations/' + encodeURIComponent(code), { cookie: CK, body: { truck: 'TRK-U2', trailer_code: 'TRL-U2', change_reason: 'عطل في العربية الأولى' } });
  T.ok(p2.status === 200, 'تغيير العربية نجح: ٢٠٠', p2.status + ' ' + String(p2.body).slice(0, 140));
  const row3 = B.D.db.prepare('SELECT truck, trailer_code, unit_code FROM operations WHERE code=?').get(code) || {};
  const want2 = TU.unitCode('TRK-U2', 'TRL-U2');
  T.ok(String(row3.unit_code || '') === want2, 'الكود اتجدد مع تغيير القاطرة/المقطورة', row3.unit_code);
  T.ok(want2 !== want1, 'والكود الجديد مختلف عن القديم', want1 + ' → ' + want2);
  T.ok(!!B.D.db.prepare('SELECT 1 AS x FROM operating_units WHERE code=?').get(want2), 'والوحدة الجديدة اتسجلت', want2);

  // ٤) مفيش تشغيل من غير سائق: الوحدة ما بتتولّدش
  const noDrv = TU.assign(code, { driver: '' });
  T.ok(noDrv && noDrv.ok === false && noDrv.why === 'NO_DRIVER', 'من غير سواق ⇒ مفيش كود وحدة', noDrv);
  const stillThere = B.D.db.prepare('SELECT unit_code FROM operations WHERE code=?').get(code) || {};
  T.ok(String(stillThere.unit_code || '') === want2, 'وكود النقلة ما اتلمسش', stillThere.unit_code);

  // ٥) الوحدة ثابتة عبر نقلتين مختلفتين بنفس القاطرة والمقطورة (بعد ما الأولى سابت العربية)
  const r2 = await B.call('POST', '/api/operations', { cookie: CK, body: Object.assign(body('TRK-U1', 'DRV-U1'), { start_date: '2027-01-01' }) });
  T.ok(r2.status === 200, 'نقلة تانية على نفس العربية: ٢٠٠', r2.status + ' ' + String(r2.body).slice(0, 140));
  const code2 = (r2.json || {}).code;
  const row4 = code2 ? B.D.db.prepare('SELECT unit_code FROM operations WHERE code=?').get(code2) || {} : {};
  T.ok(String(row4.unit_code || '') === want1, 'نفس الوحدة (قاطرة + مقطورة) ⇒ نفس الكود على نقلة تانية', row4.unit_code);
  T.done();
})();
