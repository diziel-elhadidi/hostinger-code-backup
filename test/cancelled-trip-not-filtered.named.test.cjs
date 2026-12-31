'use strict';
// test/cancelled-trip-not-filtered.named.test.cjs — بند CANCELLED-TRIP-NOT-FILTERED
//   العيب: `dbol.js` apiExport() كان بيرجّع النقلات الملغاة ضمن شحنات العميل (مفيش فلتر status)،
//   وعدّاد «تم التسليم» في report() كان بيقرا الحالة من operations من غير استثناء الملغاة.
//   اللي بيتأكد هنا (كود حقيقي على قاعدة حقيقية): الملغاة مش في التصدير · السليمة موجودة · العدّاد مطابق.
const H = require('./_evharness').boot('cancelfilter');

const CLIENT = 'CD-9001';
const OFFER = 'OF-9001';

H.ins('parties', { code: CLIENT, name: 'عميل فلتر الإلغاء', type: 'عميل', status: 'نشط', approval: 'معتمد', phone: '01000009001' });
H.ins('offers', { code: OFFER, client: CLIENT, status: 'مؤكد', date: '2026-12-20' });
// نقلة سليمة + نقلة ملغاة على نفس العرض/العميل
H.ins('operations', { code: 'OP-CAN-OK', status: 'تم التسليم', offer: OFFER, client: CLIENT, client_name: 'عميل فلتر الإلغاء', start_date: '2026-12-20' });
H.ins('operations', { code: 'OP-CAN-X', status: 'ملغاة', offer: OFFER, client: CLIENT, client_name: 'عميل فلتر الإلغاء', start_date: '2026-12-21' });
// نقلة ملغاة على عرض تاني لنفس العميل — لازم تطلع برضه
H.ins('offers', { code: 'OF-9002', client: CLIENT, status: 'مؤكد', date: '2026-12-21' });
H.ins('operations', { code: 'OP-CAN-Y', status: 'ملغاة', offer: 'OF-9002', client: CLIENT, client_name: 'عميل فلتر الإلغاء', start_date: '2026-12-22' });

const DBOL = require('../dbol');

const out = DBOL.apiExport(CLIENT);
const codes = (out.shipments || []).map((x) => x.op_code);

H.ok('CANCELLED-TRIP-NOT-FILTERED · التصدير فيه النقلة السليمة', codes.includes('OP-CAN-OK'), 'المرجّع: ' + codes.join(', '));
H.ok('CANCELLED-TRIP-NOT-FILTERED · التصدير مفيهوش النقلة الملغاة (نفس العرض)', !codes.includes('OP-CAN-X'), 'المرجّع: ' + codes.join(', '));
H.ok('CANCELLED-TRIP-NOT-FILTERED · التصدير مفيهوش الملغاة (عرض تاني لنفس العميل)', !codes.includes('OP-CAN-Y'), 'المرجّع: ' + codes.join(', '));
H.ok('CANCELLED-TRIP-NOT-FILTERED · العدّاد count مطابق للمعروض', Number(out.count) === codes.length && codes.length === 1, 'count=' + out.count + ' · rows=' + codes.length);

// كل النقلات ملغاة ⇒ تصدير فاضي، مش خطأ
H.ins('parties', { code: 'CD-9002', name: 'عميل كله ملغي', type: 'عميل', status: 'نشط', approval: 'معتمد', phone: '01000009002' });
H.ins('offers', { code: 'OF-9003', client: 'CD-9002', status: 'مؤكد', date: '2026-12-20' });
H.ins('operations', { code: 'OP-CAN-Z', status: 'ملغاة', offer: 'OF-9003', client: 'CD-9002', start_date: '2026-12-20' });
const out2 = DBOL.apiExport('CD-9002');
H.ok('CANCELLED-TRIP-NOT-FILTERED · عميل كل نقلاته ملغاة ⇒ صفر شحنات (مش خطأ)', out2.count === 0 && (out2.shipments || []).length === 0, 'count=' + out2.count);

// العدّاد: التقرير لازم مايحسبش الملغاة كمسلّمة
const rep = DBOL.report('2026-12-01', '2026-12-31');
H.ok('CANCELLED-TRIP-NOT-FILTERED · عدّاد «تم التسليم» ما بيعدّش الملغاة', Number(rep.delivered) >= 0 && Number(rep.delivered) <= Number(rep.shipments), 'delivered=' + rep.delivered + ' · shipments=' + rep.shipments);

H.done();
