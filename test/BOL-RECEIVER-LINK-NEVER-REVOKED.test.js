'use strict';
// ============================================================================
// test/BOL-RECEIVER-LINK-NEVER-REVOKED.test.js — البند: BOL-RECEIVER-LINK-NEVER-REVOKED
//   الشرط: لينك المستلم بيتلغي بالـrevoke مش بالوقت بس (bolrecv.js:133). القاعدة: لينك واحد ساري
//   للبوليصة — إنشاء لينك جديد بيلغي اللي قبله ويسجّل التدقيق، واللينك الملغي مايفتحش.
//   node test/BOL-RECEIVER-LINK-NEVER-REVOKED.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bolrev');
const T = H.harness('BOL-RECEIVER-LINK-NEVER-REVOKED');

B.ins('parties', { code: 'CD-RV', name: 'عميل لينك', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-RV', head_plate: 'ل ن ٤٤', type: 'تريلا', status: 'متاحة', head_exp: '2027-12-31', insurance_exp: '2027-12-31' });
B.ins('drivers', { code: 'DR-RV', name: 'سواق لينك', phone: '01000000123', license_no: 'LIC-RV', license_exp: '2028-01-01', national_id: '29001011234567', status: 'نشط' });
B.ins('offers', { code: 'ORD-RV', client: 'CD-RV', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', { code: 'OP-RV', client: 'CD-RV', offer: 'ORD-RV', driver: 'DR-RV', truck: 'TR-RV', receiver_name: 'مخزن', receiver_phone: '01000000001', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, qty_actual: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });

const BOL = require('../bol');
const RCV = require('../bolrecv');
const bolNo = BOL.issue({ opCode: 'OP-RV', snapshot: BOL.buildSnapshot(B.D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-RV'), {}), isTest: false }, 'tester').bol_no;

const l1 = RCV.create(bolNo, 'ops-rv', { days: 7 });
T.ok(!!l1.token, 'BOL-RECEIVER-LINK-NEVER-REVOKED: اللينك الأول ات.create', l1.url);
T.ok(RCV.resolve(l1.token).ok === true, 'BOL-RECEIVER-LINK-NEVER-REVOKED: اللينك الأول شغال قبل الإنشاء التاني', JSON.stringify(RCV.resolve(l1.token)).slice(0, 120));

const l2 = RCV.create(bolNo, 'ops-rv', { days: 7 });
T.ok(l2.revoked_previous === 1, 'BOL-RECEIVER-LINK-NEVER-REVOKED: إنشاء لينك جديد ألغى اللي قبله (١)', String(l2.revoked_previous));
T.ok(RCV.resolve(l1.token).ok === false, 'BOL-RECEIVER-LINK-NEVER-REVOKED: اللينك القديم مابقاش يفتح (متلغي مش منتهي)', JSON.stringify(RCV.resolve(l1.token)).slice(0, 140));
T.ok(RCV.resolve(l2.token).ok === true, 'BOL-RECEIVER-LINK-NEVER-REVOKED: اللينك الجديد شغال', JSON.stringify(RCV.resolve(l2.token)).slice(0, 120));
const row = B.D.db.prepare('SELECT revoked_at FROM bol_recv_links WHERE token=?').get(l1.token);
T.ok(!!row && !!row.revoked_at, 'BOL-RECEIVER-LINK-NEVER-REVOKED: عمود revoked_at متسجل على القديم', JSON.stringify(row));
const aud = B.D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='bol_recv_link_revoked'").get().c;
T.ok(aud >= 1, 'BOL-RECEIVER-LINK-NEVER-REVOKED: الإلغاء متسجل في التدقيق', String(aud));
// مفيش أكتر من لينك ساري واحد لنفس البوليصة
const openCnt = B.D.db.prepare('SELECT COUNT(*) c FROM bol_recv_links WHERE bol_no=? AND revoked_at IS NULL').get(bolNo).c;
T.ok(openCnt === 1, 'BOL-RECEIVER-LINK-NEVER-REVOKED: لينك ساري واحد بس للبوليصة', String(openCnt));
T.done();
