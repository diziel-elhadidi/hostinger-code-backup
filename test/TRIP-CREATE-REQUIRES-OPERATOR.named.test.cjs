'use strict';
// test/TRIP-CREATE-REQUIRES-OPERATOR.named.test.cjs — النقلة ماتتعملش من غير مشغّل مربوط
//   العربية لازم يكون لها مورد أو مالك أو ربط مالك نشط. عربية بلا مشغّل = نقلة مش منسوبة لحد.
const H = require('./_evharness').boot('tripop');
const D = require('../db');

const mk = (code, extra) => Object.assign({ code, status: 'جاري التنفيذ', start_date: '2026-12-20' }, extra || {});
const tryIt = (fn) => { try { fn(); return null; } catch (e) { return e; } };

H.ins('parties', { code: 'SP-T1', name: 'مورد', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000301' });
H.ins('parties', { code: 'OW-T1', name: 'مالك', type: 'مالك', status: 'نشط', approval: 'معتمد', phone: '01000000302' });
H.ins('trucks', { code: 'TR-ORPHAN', head_plate: 'أ أ ١', status: 'متاحة', approval: 'معتمد' });
H.ins('trucks', { code: 'TR-SUP', head_plate: 'ب ب ٢', status: 'متاحة', approval: 'معتمد', supplier: 'SP-T1' });
H.ins('trucks', { code: 'TR-OWN', head_plate: 'ج ج ٣', status: 'متاحة', approval: 'معتمد', owner1: 'OW-T1' });

// ١) عربية بلا مورد ولا مالك ⇒ مرفوضة بسبب مكتوب
const e1 = tryIt(() => D.insert('operations', mk('OP-ORPHAN', { truck: 'TR-ORPHAN' }), 'ops1'));
H.ok('TRIP-OPERATOR · عربية بلا مشغّل ⇒ ٤٠٠', e1 && e1.status === 400 && e1.code === 'TRIP_NO_OPERATOR', e1 && e1.message);
H.ok('TRIP-OPERATOR · الرسالة بتقول السبب واللي يعمله', e1 && /مالهاش مورد ولا مالك/.test(e1.message) && /اربطها/.test(e1.message), e1 && e1.message.slice(0, 90));
H.ok('TRIP-OPERATOR · مفيش نقلة اتسجلت', !D.db.prepare("SELECT 1 FROM operations WHERE code='OP-ORPHAN'").get());

// ٢) عربية ليها مورد ⇒ عدّت
const e2 = tryIt(() => D.insert('operations', mk('OP-SUP', { truck: 'TR-SUP' }), 'ops1'));
H.ok('TRIP-OPERATOR · عربية ليها مورد ⇒ النقلة اتعملت', !e2 && !!D.db.prepare("SELECT 1 FROM operations WHERE code='OP-SUP'").get(), e2 && e2.message);

// ٣) عربية ليها مالك ⇒ عدّت
const e3 = tryIt(() => D.insert('operations', mk('OP-OWN', { truck: 'TR-OWN' }), 'ops1'));
H.ok('TRIP-OPERATOR · عربية ليها مالك ⇒ النقلة اتعملت', !e3 && !!D.db.prepare("SELECT 1 FROM operations WHERE code='OP-OWN'").get(), e3 && e3.message);

// ٤) عربية مش في الأسطول ⇒ مرفوضة
const e4 = tryIt(() => D.insert('operations', mk('OP-GHOST', { truck: 'TR-NOT-THERE' }), 'ops1'));
H.ok('TRIP-OPERATOR · عربية مش موجودة ⇒ ٤٠٠ TRIP_TRUCK_UNKNOWN', e4 && e4.status === 400 && e4.code === 'TRIP_TRUCK_UNKNOWN', e4 && e4.code);

// ٥) ربط مالك نشط بيكفي
H.ins('trucks', { code: 'TR-LINK', head_plate: 'د د ٤', status: 'متاحة', approval: 'معتمد' });
try { D.db.prepare("INSERT INTO truck_owner_links(truck,owner_party,status,created_at) VALUES('TR-LINK','OW-T1','نشط',?)").run(D.now()); } catch (e) { }
const e5 = tryIt(() => D.insert('operations', mk('OP-LINK', { truck: 'TR-LINK' }), 'ops1'));
H.ok('TRIP-OPERATOR · ربط مالك نشط بيكفي', !e5 && !!D.db.prepare("SELECT 1 FROM operations WHERE code='OP-LINK'").get(), e5 && e5.message);

// ٦) نقلة بلا عربية أصلًا ⇒ مرفوضة (كانت بتعدّي من غير أي فحص)
const e6 = tryIt(() => D.insert('operations', mk('OP-NOTRUCK'), 'ops1'));
H.ok('TRIP-OPERATOR · نقلة بلا عربية ⇒ ٤٠٠ TRIP_NO_TRUCK', e6 && e6.status === 400 && e6.code === 'TRIP_NO_TRUCK', e6 && e6.code);
H.ok('TRIP-OPERATOR · مفيش نقلة بلا عربية اتسجلت', !D.db.prepare("SELECT 1 FROM operations WHERE code='OP-NOTRUCK'").get());

H.done();
