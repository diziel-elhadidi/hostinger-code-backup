'use strict';
// needs: empty-db
// UJ-AQO-1 — المالك بيسجّل عربيته بنفسه: تسجيل ← مراجعة ← (الصور والربط موجودين في وحدات تانية).
const H = require('./_ujops');
const { D } = H.boot('ownertruck');
const t = H.harness();
const OT = require('../ownertruck');

// نفس اللي prepare الحقيقي بيرجّعه لأي عربية جديدة: الحقول + الحالة الافتراضية
const prepare = (e, input) => ({ out: Object.assign({ status: 'متاحة' }, input) });
const auditRows = [];
const audit = (user, action, entity, code, detail) => auditRows.push({ user, action, entity, code, detail });

// طرف مالك (OW-) + حساب بوابة مربوط بيه، وطرف عميل للمقارنة
const ownerParty = H.code(D.insert('parties', { code: 'OW-TEST1', name: 'مالك تجربة', type: 'مالك', phone: '01000000009', status: 'نشط' }, 'test'));
const clientParty = H.code(D.insert('parties', { name: 'عميل تجربة', type: 'عميل مباشر', phone: '01000000001', status: 'نشط' }, 'test'));
const ownerUser = { username: 'own1', name: 'مالك تجربة', role: 'portal', party: ownerParty, id: 9001 };
const clientUser = { username: 'cl1', name: 'عميل تجربة', role: 'portal', party: clientParty, id: 9002 };

console.log('== الحارس: مالك من الداتا بس ==');
let e1 = null;
try { OT.register({ u: clientUser, input: { head_plate: 'ABC 123', type: 'جامبو' }, prepare, audit }); } catch (e) { e1 = e; }
t.ok(!!e1 && e1.status === 403, 'حساب مش مالك = 403', e1 && (e1.status + ' ' + e1.message));

console.log('== التحقق من البيانات ==');
let e2 = null;
try { OT.register({ u: ownerUser, input: { head_plate: 'AB', type: 'جامبو' }, prepare, audit }); } catch (e) { e2 = e; }
t.ok(!!e2 && /لوحة/.test(e2.message), 'لوحة ناقصة مرفوضة', e2 && e2.message);
let e3 = null;
try { OT.register({ u: ownerUser, input: { head_plate: 'ABC 123', type: 'ستائر' }, prepare, audit }); } catch (e) { e3 = e; }
t.ok(!!e3 && /نوع/.test(e3.message), 'نوع جسم في خانة النوع مرفوض', e3 && e3.message);

console.log('== التسجيل ==');
const r = OT.register({ u: ownerUser, input: { head_plate: 'أ ب ج 1234', type: 'جامبو', brand: 'مرسيدس', tons: '20' }, prepare, audit });
t.ok(!!r.code, 'العربية اتسجلت بكود', r && r.code);
const row = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(r.code);
t.ok(!!row && row.supplier === ownerParty, 'العربية على طرف المالك', row && row.supplier);
t.ok(row && row.head_plate === require('../identity').canonPlate('أ ب ج 1234'), 'اللوحة اتخزنت بصيغة واحدة', row && row.head_plate);
t.ok(r.status === 'متاحة' && r.owner === ownerParty, 'العربية رجعت بحالتها ومالكها', JSON.stringify({ status: r.status, owner: r.owner }));

console.log('== الملكية والتدقيق ==');
const link = D.db.prepare("SELECT * FROM truck_owner_links WHERE truck=? AND owner_party=? AND status='نشط'").get(r.code, ownerParty);
t.ok(!!link, 'ربط الملكية اتسجل نشط (البوابة تعرف إنه مالك)', link && link.status);
t.ok(require('../ownerself').ownerSelf(ownerUser) === true, 'بعد التسجيل الحساب بقى مالك من الداتا');
t.ok(auditRows.some((a) => a.action === 'owner_truck_register' && a.code === r.code), 'التسجيل متسجل في التدقيق');

console.log('== مفيش ربط صامت ==');
let e4 = null;
try { OT.register({ u: ownerUser, input: { head_plate: 'أ ب ج 1234', type: 'جامبو' }, prepare, audit }); } catch (e) { e4 = e; }
t.ok(!!e4 && e4.status === 409, 'نفس اللوحة تاني = 409 بسبب مكتوب', e4 && (e4.status + ' ' + e4.message));

console.log('== مالك تاني مابياخدش عربية مش بتاعته ==');
// مالك B عنده عربية مسجلة بالفعل
const ownerB = H.code(D.insert('parties', { code: 'OW-TEST2', name: 'مالك تاني', type: 'مالك', phone: '01000000008', status: 'نشط' }, 'test'));
const userB = { username: 'own2', name: 'مالك تاني', role: 'portal', party: ownerB, id: 9003 };
const rb = OT.register({ u: userB, input: { head_plate: 'ب ت ث 777', type: 'جامبو' }, prepare, audit });
let eB = null;
try { OT.register({ u: ownerUser, input: { head_plate: 'ب ت ث 777', type: 'جامبو' }, prepare, audit }); } catch (e) { eB = e; }
t.ok(!!eB && eB.status === 409, 'مالك A مايقدرش يسجّل لوحة مالك B (409)', eB && (eB.status + ' ' + eB.message));
const truckB = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(rb.code);
t.ok(!!truckB && truckB.supplier === ownerB, 'عربية B فضلت على مالكها — مفيش نقل صامت', truckB && truckB.supplier);
const linkB = D.db.prepare("SELECT * FROM truck_owner_links WHERE truck=? AND status='نشط'").all(rb.code);
t.ok(linkB.length === 1 && linkB[0].owner_party === ownerB, 'مالك واحد بس مربوط بالعربية', JSON.stringify(linkB.map((x) => x.owner_party)));

console.log('== فشل ربط الملكية = رجوع كامل ==');
// نكسر جدول الربط عشان الكتابة تفشل فعلًا
D.db.exec('ALTER TABLE truck_owner_links RENAME TO truck_owner_links_off');
let eR = null;
try { OT.register({ u: userB, input: { head_plate: 'ج ح خ 888', type: 'جامبو' }, prepare, audit }); } catch (e) { eR = e; }
t.ok(!!eR && eR.status === 500, 'فشل ربط الملكية بيرمي 500', eR && (eR.status + ' ' + eR.message));
const leftOver = D.db.prepare('SELECT code FROM trucks WHERE head_plate=?').all(require('../identity').canonPlate('ج ح خ 888'));
t.ok(leftOver.length === 0, 'العربية ماتسابتش نص مسجلة (rollback فعلي)', JSON.stringify(leftOver));
D.db.exec('ALTER TABLE truck_owner_links_off RENAME TO truck_owner_links');

console.log('== المسار ==');
(async () => {
  const sent = [];
  const ctx = { p: ['portal', 'my-trucks'], method: 'POST', u: ownerUser, res: {}, send: (res, s, b) => sent.push([s, b]), readBody: async () => ({ head_plate: 'س ص ع 555', type: 'تريلا' }), prepare };
  const handled = await OT.route(ctx);
  t.ok(handled === true && sent[0] && sent[0][0] === 200 && !!sent[0][1].code, 'POST portal/my-trucks بيسجل ويرجّع 200 بالكود', JSON.stringify(sent[0] && sent[0][0]));
  const other = await OT.route({ p: ['portal', 'requests'], method: 'GET' });
  t.ok(other === false, 'المسارات التانية مش بتاعت الموديول (بيرجّع false)');
  t.done();
})();

