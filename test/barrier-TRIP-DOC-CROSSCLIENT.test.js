'use strict';
// ============================================================================
// test/barrier-TRIP-DOC-CROSSCLIENT.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «مفيش تست بيثبت إن عميل تاني مرفوض على مستند نقلة — اللي متغطي بالتيست هو الرخص بس».
//   الفحص نداءات HTTP حقيقية على مسارات العميل:
//     (١) مرفق على طلب عميل أ: عميل أ يفتحه (٢٠٠)، عميل ب مرفوض (٤٠٤ — نفس رد «مش موجود»).
//     (٢) بوليصة عميل أ: عميل ب مرفوض (٤٠٣).
//     (٣) الموظف ما يقدرش يفتح مرفق طلب من مسار العميل.
//   node test/barrier-TRIP-DOC-CROSSCLIENT.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('tripdoc-cross');
const T = H.harness('TRIP-DOC-CROSSCLIENT');

for (const c of ['CL-A', 'CL-B']) B.ins('parties', { code: c, name: 'عميل ' + c, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-A', head_plate: 'ط أ ١', type: 'تريلا', status: 'متاحة' });
B.ins('drivers', { code: 'DR-A', name: 'سواق أ', phone: '01000000008', license_no: 'LIC-A', status: 'نشط' });
B.ins('offers', { code: 'OF-A', client: 'CL-A', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', { code: 'OP-A', offer: 'OF-A', truck: 'TR-A', driver: 'DR-A', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'EGP', s_cur: 'EGP', has_custody: 'لا' });
// ملف حقيقي على القرص — المسار بيرفض المرفق لو الملف مش موجود
try { const fs = require('node:fs'), path = require('node:path'); const fd = path.join(require('../db').DATA_DIR, 'files'); fs.mkdirSync(fd, { recursive: true }); fs.writeFileSync(path.join(fd, 'fixture.jpg'), Buffer.alloc(2048, 7)); } catch (e) {}
const ATT = B.ins('attachments', { entity: 'offers', ref_code: 'OF-A', kind: 'مرفقات الطلب', name: 'بضاعة.jpg', mime: 'image/jpeg', size: 1024, stored: 'fixture.jpg', created_at: new Date().toISOString(), created_by: 'tester' });

const BOL = require('../bol');
const bolNo = BOL.issue({ opCode: 'OP-A', snapshot: BOL.buildSnapshot(B.D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-A'), {}), isTest: false }, 'tester').bol_no;

const CKA = 'csid=' + B.sess(B.user('cla2', 'portal', { party: 'CL-A' }));
const CKB = 'csid=' + B.sess(B.user('clb2', 'portal', { party: 'CL-B' }));
const CKS = 'sid=' + B.sess(B.user('ops2', 'operations'));

(async () => {
  const photo = (ck) => B.call('GET', '/api/portal/requests/OF-A/photo/' + ATT, { cookie: ck });
  const a = await photo(CKA);
  T.ok(a.status === 200, '١ · عميل أ يفتح مرفق طلبه: ٢٠٠', a.status);
  const b = await photo(CKB);
  T.ok(b.status === 404 || b.status === 403, '١ · عميل ب مرفوض على مرفق طلب عميل أ', b.status);
  T.ok(b.status !== 200, '١ · ومفيش أي محتوى رجع له', b.status);

  const s = await photo(CKS);
  T.ok(s.status === 404 || s.status === 403, '٣ · الموظف مرفوض على مسار مرفقات العميل', s.status);

  const bolUrl = '/api/portal/bols/' + encodeURIComponent(bolNo) + '/print';
  const bA = await B.call('GET', bolUrl, { cookie: CKA });
  T.ok(bA.status === 409 || bA.status === 200, '٢ · عميل أ: عدّى فحص الملكية على بوليصلته', bA.status);
  const bB = await B.call('GET', bolUrl, { cookie: CKB });
  T.ok(bB.status === 403, '٢ · عميل ب مرفوض على بوليصة عميل أ: 403', bB.status);
  T.done();
})();
