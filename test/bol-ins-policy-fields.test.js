'use strict';
// ============================================================================
// test/bol-ins-policy-fields.test.js — BOL-INS-POLICY-FIELDS-NO-ENTRY (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   العيب: البوليصة فيها خانتين لرقم وثيقة التأمين وشركة التأمين ومفيش شاشة أو API بيكتب فيهم —
//   صف «تأمين الناقل» بيوري تاريخ السريان بس.
//   اللي الفحص بيثبته:
//     (١) الحقلين موجودين في فورم العربية (شاشة) — يعني فيه مسار كتابة
//     (٢) الحفظ من الـAPI بيكتبهم على العربية فعلًا
//     (٣) لقطة البوليصة بتحملهم، وسطر «تأمين الناقل» بيطبع الشركة والرقم
//   node test/bol-ins-policy-fields.test.js
// ============================================================================
const H = require('./_evharness').boot('bolinspol');
const D = H.D;
const M = require('../meta');
const B = require('../bol');
const INS = require('../insure');

(async () => {
  const fields = (M.entities.trucks.fields || []).map((f) => f.k);
  H.ok('١) فورم العربية فيه «شركة التأمين»', fields.includes('insurance_company'), fields.filter((k) => /insur/.test(k)).join(','));
  H.ok('١) فورم العربية فيه «رقم وثيقة التأمين»', fields.includes('insurance_policy_no'), fields.filter((k) => /insur/.test(k)).join(','));

  const uid = H.user('adm-ins', 'admin');
  const cookie = H.sess(uid);
  H.ins('parties', { code: 'SP-IN', name: 'مالك', type: 'مالك فرد', status: 'نشط' });
  H.ins('trucks', { code: 'TR-IN', head_plate: 'س ص ع 999', supplier: 'SP-IN', type: 'قلاب', status: 'متاحة', axles: 4, head_exp: '2027-06-01', insurance_exp: '2027-03-01' });
  D.bump();

  const put = await H.call('PUT', '/api/trucks/TR-IN', { cookie, body: { insurance_company: 'الوطنية للتأمين', insurance_policy_no: 'POL-2026-778' } });
  H.ok('٢) الحفظ من الـAPI بينجح', put.status === 200, put.status + ' · ' + String(put.body).slice(0, 160));
  const row = D.db.prepare('SELECT insurance_company, insurance_policy_no FROM trucks WHERE code=?').get('TR-IN') || {};
  H.ok('٢) القيمتين اتحفظوا على العربية', row.insurance_company === 'الوطنية للتأمين' && row.insurance_policy_no === 'POL-2026-778', JSON.stringify(row));

  H.ins('operations', { code: 'OP-IN', truck: 'TR-IN', supplier: 'SP-IN', status: 'جاري التنفيذ', approval: 'معتمد', start_date: '2026-12-22' });
  D.bump();
  const o = require('../compute').computeAll().maps.ops.get('OP-IN') || {};
  const snap = B.buildSnapshot(Object.assign({}, o), {});
  H.ok('٣) لقطة البوليصة فيها شركة التأمين', snap.truck && snap.truck.ins_company === 'الوطنية للتأمين', JSON.stringify(snap.truck && snap.truck.ins_company));
  H.ok('٣) لقطة البوليصة فيها رقم الوثيقة', snap.truck && snap.truck.ins_policy_no === 'POL-2026-778', JSON.stringify(snap.truck && snap.truck.ins_policy_no));
  const line = INS.carrierLine({ insurance_policy_no: snap.truck.ins_policy_no, insurance_company: snap.truck.ins_company, insurance_exp: snap.truck.ins_exp });
  H.ok('٣) سطر «تأمين الناقل» فيه الشركة والرقم مش تاريخ السريان بس', /الوطنية/.test(line.text) && /POL-2026-778/.test(line.text), JSON.stringify(line.text));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
