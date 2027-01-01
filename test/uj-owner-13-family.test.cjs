'use strict';
// UJ-OWNER-13 — صور الوحدة (عربية/مقطورة): البند الأساسي + 13-2 (المقطورة) + 13-3 (مين بيرفع)
//   + 13-6 (مين بيشوفها) + 13-7 (الربط بملف الوحدة وظهور النقص قبل الاعتماد).
//   (13-1 و13-4 ليهم تيستات موجودة: uj-owner-13-1-truck-photos · uj-owner-13-4)
//   node test/uj-owner-13-family.test.cjs
const N = require('./_named')('UJ-OWNER-13');
const H = require('./_evharness').boot('ujown13');
const TP = require('../truckphotos');
TP.ensure ? TP.ensure() : null;
const D = H.D;

H.ins('parties', { code: 'OW-13', name: 'مالك وحدة', type: 'مالك سيارة', status: 'نشط', approval: 'معتمد' });
H.ins('parties', { code: 'CL-13', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
H.ins('trucks', { code: 'TR-13', head_plate: 'ص و ١', type: 'نقلة', status: 'متاحة', owner1: 'OW-13', is_test: 0 });
H.ins('trailers', { code: 'TL-13', plate: 'م ق ١', owner1: 'OW-13', is_test: 0 });
D.bump && D.bump();

const staff = { id: 1, username: 'ops13', role: 'operations' };
const owner = { id: 2, username: 'ow13', role: 'portal', party: 'OW-13', perms: JSON.stringify({ fleet: true, owner: true }) };
const client = { id: 3, username: 'cl13', role: 'portal', party: 'CL-13', perms: JSON.stringify({ request: true }) };

// UJ-OWNER-13 — نفس الموديول بيخدم العربية والمقطورة، ولكل وحدة زواياها المطلوبة
N.ok(Array.isArray(TP.REQUIRED) && TP.REQUIRED.length >= 4, '13: الزوايا المطلوبة معرّفة للوحدة', TP.REQUIRED.join(','));
const gTruck = TP.gaps('TR-13', 'trucks') || {};
N.ok(gTruck.subject === 'trucks' && gTruck.percent === 0 && gTruck.complete === false, '13: الوحدة من غير صور = ٠٪ وناقصة', JSON.stringify(gTruck).slice(0, 160));

// UJ-OWNER-13-2 — المقطورة كموضوع مستقل
const gTrailer = TP.gaps('TL-13', 'trailers') || {};
N.ok(gTrailer.subject === 'trailers' && Array.isArray(gTrailer.missing_keys) && gTrailer.missing_keys.length > 0, '13-2: صور المقطورة بتتحسب لوحدها', JSON.stringify(gTrailer).slice(0, 160));
N.ok(String(gTrailer.plate || '').length > 0, '13-2: لوحة المقطورة ظاهرة في الحساب', gTrailer.plate);

// UJ-OWNER-13-3 — مين بيرفع
N.ok(TP.canUpload(staff, 'trucks', 'TR-13') === true, '13-3: ستاف ديزل بيرفع', 'staff');
N.ok(TP.canUpload(owner, 'trucks', 'TR-13') === true, '13-3: صاحب الوحدة (بصلاحية أسطول) بيرفع', 'owner');
N.ok(TP.canUpload(client, 'trucks', 'TR-13') === false, '13-3: عميل مالوش علاقة بالوحدة مايرفعش', 'client');

// UJ-OWNER-13-6 — مين بيشوفها
N.ok(TP.canSee(owner, 'trucks', 'TR-13') === true && TP.canSee(client, 'trucks', 'TR-13') === false, '13-6: الرؤية لصاحب الوحدة والستاف بس', JSON.stringify({ owner: TP.canSee(owner, 'trucks', 'TR-13'), client: TP.canSee(client, 'trucks', 'TR-13') }));

// UJ-OWNER-13-7 — الربط بملف الوحدة: بوابة الاعتماد بتقرا نفس النقص
const gate = TP.approvalGate('trucks', 'TR-13') || {};
N.ok(gate.subject === 'trucks' && gate.ok === false && /صور/.test(String(gate.why || '')), '13-7: بوابة الاعتماد بتمنع وحدة صورها ناقصة وتقول الناقص', String(gate.why).slice(0, 120));
N.ok(gate.truck === 'TR-13' && Array.isArray(gate.missing) && gate.missing.length > 0, '13-7: البوابة مربوطة بالوحدة بنفس كودها', JSON.stringify({ truck: gate.truck, missing: (gate.missing || []).length }));
N.done(null, { pass: 10 });
