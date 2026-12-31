'use strict';
// ============================================================================
// test/barrier-CLIENT-CONTRACTOR-NOT-CREATABLE.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «عميل جديد مش قادر يحفظ خطة نقل لأن المقاول لازم يكون طرف مسجل، ومفيش طريقة
//   يعمل مقاول من الشاشة». الفحص على موديول خطط التعاقد الحقيقي: اسم مقاول جديد بيتعمل طرف
//   «عميل باطن/مقاول» ويرجع كوده، والاسم الموجود بيرجع نفس الكود، والكود الموجود زي ما هو.
//   node test/barrier-CLIENT-CONTRACTOR-NOT-CREATABLE.test.js
// ============================================================================
const B = require('./_barrier').boot('contractor');
const T = require('./_barrier').harness('CLIENT-CONTRACTOR-NOT-CREATABLE');
const CP = require('../contractplans');

// الموديول مستقل وبيحقن db — بنبني نسخة مربوطة بقاعدة التيست
const svc = CP.create({ db: B.D.db, now: () => new Date().toISOString(), audit: () => { }, settings: () => ({}) });
T.ok(!!svc, 'موديول خطط التعاقد بيتبني على قاعدة التيست', !!svc);
if (!svc) { T.done(); }

B.ins('parties', { code: 'CD-OWN', name: 'عميل خطة', type: 'عميل مباشر', status: 'نشط', tax_class: 'شركة' });

const made = svc.contractorOf('مقاول المنيا للنقل');
T.ok(!!made, 'اسم مقاول جديد بيرجع كود', made);
const row = B.D.db.prepare('SELECT * FROM parties WHERE code=?').get(made);
T.ok(!!row, 'اتعمل صف طرف للمقاول', !!row);
T.ok(row && row.type === 'عميل باطن', 'نوعه «عميل باطن»', row && row.type);
T.ok(row && row.tax_class === 'مقاول', 'تصنيفه الضريبي «مقاول»', row && row.tax_class);

const again = svc.contractorOf('مقاول المنيا للنقل');
T.ok(again === made, 'نفس الاسم مايعملش طرف تاني (بيرجع نفس الكود)', { made, again });
const byCode = svc.contractorOf(made);
T.ok(byCode === made, 'الكود الموجود بيرجع زي ما هو', byCode);
T.ok(B.D.db.prepare("SELECT COUNT(*) c FROM parties WHERE name_ar='مقاول المنيا للنقل'").get().c === 1, 'صف واحد بس لنفس الاسم');
T.done();
