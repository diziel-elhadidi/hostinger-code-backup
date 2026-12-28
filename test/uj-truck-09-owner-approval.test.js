'use strict';
// UJ-TRUCK-09 — موافقة المالك: النقلة على عربية طرف تالت مش بتبدأ غير بموافقة المالك وقبول السواق.
const { D, ok, done } = require('./_g3bdb');
const OA = require('../opsaccept');
D.db.prepare("INSERT INTO parties(code,name,type,phone,approval,status,created_at) VALUES(?,?,?,?,?,?,?)").run('CD-G3BOWN', 'مالك العربية', 'مورد', '01000000561', 'معتمد', 'نشط', D.now());
D.db.prepare("INSERT INTO trucks(code,owner1,status,created_at) VALUES(?,?,?,?)").run('TRK-G3B', 'CD-G3BOWN', 'نشط', D.now());
const base = { truck: 'TRK-G3B', status: 'جديد', price_mode: 'بانتظار', owner_ok: null, driver_ok: null };
ok(OA.stateOf(null) === 'accepted', 'مفيش نقلة = مقبول (مش تعطيل)', OA.stateOf(null));
ok(OA.stateOf(Object.assign({}, base)) === 'pending_owner', 'عربية طرف تالت من غير موافقة المالك → مستنية المالك', OA.stateOf(base));
ok(OA.stateOf(Object.assign({}, base, { owner_ok: 'لا' })) === 'rejected_owner', 'المالك رفض → مرفوضة', OA.stateOf(Object.assign({}, base, { owner_ok: 'لا' })));
ok(OA.stateOf(Object.assign({}, base, { owner_ok: 'نعم' })) === 'pending_driver', 'المالك وافق → مستنية قبول السواق', OA.stateOf(Object.assign({}, base, { owner_ok: 'نعم' })));
ok(OA.stateOf(Object.assign({}, base, { owner_ok: 'نعم', driver_ok: 'نعم' })) === 'accepted', 'المالك والسواق وافقوا → مقبولة', OA.stateOf(Object.assign({}, base, { owner_ok: 'نعم', driver_ok: 'نعم' })));
ok(OA.stateOf(Object.assign({}, base, { owner_ok: 'نعم', driver_ok: 'لا' })) === 'rejected_driver', 'السواق رفض → مرفوضة', OA.stateOf(Object.assign({}, base, { owner_ok: 'نعم', driver_ok: 'لا' })));
done('uj-truck-09');
