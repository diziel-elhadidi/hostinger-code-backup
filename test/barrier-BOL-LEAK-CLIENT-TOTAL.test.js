'use strict';
// ============================================================================
// test/barrier-BOL-LEAK-CLIENT-TOTAL.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «تسريب سعر العميل للجهة المشغّلة: bolPublic بيمسح سعر المورد وبيسيب إجمالي العميل».
//   الفحص: الدالة الحقيقية اللي كل مسار قراءة بوليصة بيمرّ منها (portal.bolPublic) —
//   نسخة غير العميل (مالك/وكيل/مورد) مفيش فيها أي رقم من أرقام العميل، ونسخة العميل فيها.
//   node test/barrier-BOL-LEAK-CLIENT-TOTAL.test.js
// ============================================================================
const B = require('./_barrier').boot('bol-leak');
const T = require('./_barrier').harness('BOL-LEAK-CLIENT-TOTAL');
const P = require('../portal');

const money = { client_prevat: 9000, client_total: 10260, admin_client: 270, admin3: 270, supplier_total: 7000, margin: 2000, nawlon: 9000, C: 7000, rule: 'x' };
const mk = () => ({ bol_no: 'DZL-1', op_code: 'OP-1', issued_by: 'u', is_test: 1, lawyer_draft: 1, versions: [{ version: 1, changed_at: 'x', by: 'y' }], snapshot: { money: Object.assign({}, money), route: { from_place: 'Cairo' } } });

const pub = P.bolPublic(mk(), false);
const json = JSON.stringify(pub);
T.ok(!('client_total' in (pub.snapshot.money || {})), 'نسخة غير العميل: client_total اتشال', pub.snapshot.money);
T.ok(!('client_prevat' in (pub.snapshot.money || {})), 'نسخة غير العميل: client_prevat اتشال', pub.snapshot.money);
T.ok(!('admin_client' in (pub.snapshot.money || {})), 'نسخة غير العميل: admin_client اتشال', pub.snapshot.money);
T.ok(!json.includes('10260') && !json.includes('9000'), 'مفيش أي رقم من أرقام العميل في JSON البوليصة', json.slice(0, 240));
T.ok(!('margin' in (pub.snapshot.money || {})) && !('supplier_total' in (pub.snapshot.money || {})), 'سعر المورد والهامش اتشالوا كمان');
T.ok(!('issued_by' in pub) && !('is_test' in pub), 'حقول داخلية (issued_by/is_test) اتشالت');
T.ok(Array.isArray(pub.versions) && pub.versions.length === 1 && !('by' in pub.versions[0]), 'نسخ البوليصة بترجع بالنسخة والتاريخ بس');

const own = P.bolPublic(mk(), true);
T.ok(own.snapshot.money.client_total === 10260, 'نسخة العميل: إجمالي العميل موجود (بيشوف فلوسه)', own.snapshot.money);
T.ok(!('supplier_total' in own.snapshot.money) && !('margin' in own.snapshot.money), 'ونسخة العميل مفيهاش سعر المورد ولا الهامش');
T.done();
