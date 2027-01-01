'use strict';
// test/g4-RADAR-PLATE-HIDDEN-UNTIL-AGREED.test.js — لوحة العربية مستخبية عن العميل في الرادار
//   لحد «تم الاتفاق» (قرار محمد). الفحص بيشغّل radar.emptyTrucks الحقيقية على قاعدة مؤقتة.
//   السيناريو: عربية فاضية (نقلتها المسلّمة متفق عليها مع عميل واحد بس) → صاحب الاتفاق يشوف اللوحة، وغيره لأ.
const path = require('node:path');
const { ROOT, ok, done, tempDb } = require('./_g4');
const { D } = tempDb('radarplate');
const R = require(path.join(ROOT, 'radar'));
D.db.prepare('INSERT INTO trucks(code,head_plate,type,tons,status,supplier,owner1,agent) VALUES(?,?,?,?,?,?,?,?)').run('T-1', 'PLATE-123', 'جامبو', 20, 'متاحة', 'OWN-1', 'OWN-1', 'AG-1');
D.db.prepare('INSERT INTO truck_positions(truck,lat,lng,acc,speed,ts,source,driver,updated_at) VALUES(?,?,?,?,?,?,?,?,?)').run('T-1', 30.05, 31.25, 20, 0, Date.now(), 'driver_app', 'DRV-1', '');
D.db.prepare('INSERT INTO agents(code,name,status) VALUES(?,?,?)').run('AG-1', 'وكيل أول', 'نشط');
// نقلة مسلّمة (العربية فاضية تاني) متفق عليها مع CL-1
D.db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-1', 'CL-1', 'تم الاتفاق');
D.db.prepare('INSERT INTO operations(code,offer,truck,status) VALUES(?,?,?,?)').run('OP-1', 'OF-1', 'T-1', 'تم التسليم');
const one = (list) => (list || []).find((t) => t.truck === 'T-1') || null;

// (١) عميل لسه مااتفقش معاه: مفيش لوحة ولا مالك ولا وكيل ولا سواق
const before = one(R.emptyTrucks({ hideIdentity: true, party: 'CL-2' }));
ok(!!before, 'العربية ظاهرة للعميل في الرادار');
ok(before && !('plate' in before), 'RADAR-PLATE-HIDDEN-UNTIL-AGREED · مفيش لوحة قبل الاتفاق', before && Object.keys(before));
ok(before && !('owner' in before) && !('agent_name' in before), 'RADAR-PLATE-HIDDEN-UNTIL-AGREED · مفيش مالك/وكيل قبل الاتفاق');
ok(before && before.last && !('driver' in before.last), 'RADAR-PLATE-HIDDEN-UNTIL-AGREED · مفيش سواق قبل الاتفاق');

// (٢) العميل ما يقدرش يقلب الحجب من الريكوست
const o = R.clientOpts({ role: 'portal', party: 'CL-1' }, new URLSearchParams('hideIdentity=false&party=CL-9'));
ok(o.hideIdentity === true && o.party === 'CL-1', 'RADAR-PLATE-HIDDEN-UNTIL-AGREED · خيارات العميل من الجلسة مش من الريكوست', o);

// (٣) العميل اللي اتفق معاه: اللوحة تظهر
const after = one(R.emptyTrucks({ hideIdentity: true, party: 'CL-1' }));
ok(!!after && after.plate === 'PLATE-123', 'RADAR-PLATE-HIDDEN-UNTIL-AGREED · بعد الاتفاق اللوحة بتبان لصاحب الاتفاق', after && after.plate);
// (٤) رادار العمليات (مش عميل) زي ما هو — اللوحة موجودة
const ops = one(R.emptyTrucks({}));
ok(!!ops && ops.plate === 'PLATE-123', 'RADAR-PLATE-HIDDEN-UNTIL-AGREED · رادار العمليات لسه شايف اللوحة');
done('RADAR-PLATE-HIDDEN-UNTIL-AGREED');
