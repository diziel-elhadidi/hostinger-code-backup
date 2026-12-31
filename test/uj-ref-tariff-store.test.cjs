'use strict';
// test/uj-ref-tariff-store.test.cjs — UJ-REF-TARIFF (التخزين)
// النطاق الاسترشادي بيتحفظ على الخطة (indicative_min · indicative_max) وقت التسعير والإنشاء والتعديل،
// بيترجع في قراءة الخطة، وبيتكمّل وقت الطلب لو الخطة قديمة. ولو مفيش تعريفة: القيمتين null مش صفر.
const { DatabaseSync } = require('node:sqlite');
const { boot, ok, finish, PLAN, TP, truckcap } = require('./ujplan-harness.cjs');

const { p, db } = boot();

const T = { from_place: 'الصالحية الجديدة', to_place: 'مسطرد', tons: 30, truck_type: 'تريلا فرش (سطحة)', cargo_type: 'جاف' };
const raw = (id) => db.prepare('SELECT indicative_min, indicative_max, est_price FROM transport_plans WHERE id=?').get(id);

// ١) الإنشاء على وجهة من التعريفة
const a = p.create('CL01', T, 't');
ok(a.est_price === 12500, 'سعر الخطة من التعريفة = 12,500', String(a.est_price));
ok(a.indicative_min === 10625, 'أدنى محفوظ = 10,625', String(a.indicative_min));
ok(a.indicative_max === 14375, 'أعلى محفوظ = 14,375', String(a.indicative_max));
const r1 = raw(a.id);
ok(r1.indicative_min === 10625 && r1.indicative_max === 14375, 'القيمتين متخزنين في الجدول فعلًا');

// ٢) القراءة التانية من نفس الجدول
const again = p.get('CL01', a.id);
ok(again.indicative_min === 10625 && again.indicative_max === 14375, 'النطاق رجع في القراءة التانية');
ok(again.est_price === 12500, 'السعر رجع في القراءة التانية');

// ٣) خطة برّه التعريفة → null مش صفر
const b = p.create('CL01', PLAN, 't');
ok(b.indicative_min === null && b.indicative_max === null, 'خطة بدون تعريفة → null في الرد', JSON.stringify([b.indicative_min, b.indicative_max]));
const r2 = raw(b.id);
ok(r2.indicative_min === null && r2.indicative_max === null, 'وفي الجدول null مش 0');
ok(b.est_price > 0, 'الخطة لسه بتتسعّر من المحرك', String(b.est_price));

// ٤) التعديل لوجهة من التعريفة
const u = p.update('CL01', b.id, T, 't');
ok(u.indicative_min === 10625 && u.indicative_max === 14375, 'التعديل حفظ النطاق');

// ٥) خطة قديمة (نطاقها null) → الطلب يكمّله من غير ما يغيّر السعر
db.prepare('UPDATE transport_plans SET indicative_min=NULL, indicative_max=NULL WHERE id=?').run(a.id);
// FIXTURE (٣١ ديسمبر): الطلب بقى بيتأكد إن العميل موجود بنوع حساب (reqquote.assertClientDocs)
let ADB = null; try { ADB = require(require('node:path').join(__dirname, '..', 'db')).db; } catch (e) { }
if (ADB) { try { ADB.prepare("INSERT INTO parties(code,name,type,status,client_class) VALUES('CL01','عميل تجريبي','عميل مباشر','نشط','شركة')").run(); } catch (e) { } }
// أوراق العميل المطلوبة (reqquote.assertClientDocs — قرار ٢٦ ديسمبر) لازم تكون مرفوعة ومعتمدة
if (ADB) for (const k of ['السجل التجاري', 'بطاقة ضريبية']) { try { ADB.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored,review) VALUES('parties','CL01',?,'x','x','معتمد')").run(k); } catch (e) { } }
try { require(require('node:path').join(__dirname, '..', 'db')).bump(); } catch (e) { }
const o = p.order('CL01', a.id, {}, 't');
ok(o.plan.indicative_min === 10625 && o.plan.indicative_max === 14375, 'الطلب كمّل النطاق الناقص');
ok(o.plan.est_price === 12500, 'السعر ما اتغيّرش وقت الطلب', String(o.plan.est_price));

// ٦) الميجريشن: جدول قديم مالوش العمودين → ALTER يضيفهم
const db2 = new DatabaseSync(':memory:');
db2.exec("CREATE TABLE transport_plans (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, name TEXT, from_place TEXT, to_place TEXT, tons REAL, status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)");
const p2 = TP.create({
  db: db2, now: () => '2026-12-20T09:00:00Z', settings: () => ({}), saveSetting: () => {}, audit: () => {},
  pricing: { get: () => ({ enabled: true }), quote: () => ({ price: 3000, per_ton: 100, km: 30 }), distance: () => ({ km: 30, exact: true }) },
  truckcap, insertOffer: () => 'OF1',
});
p2.ensure();
const cols = db2.prepare("SELECT name FROM pragma_table_info('transport_plans')").all().map((r) => r.name);
ok(cols.includes('indicative_min'), 'الميجريشن ضاف indicative_min على جدول قديم');
ok(cols.includes('indicative_max'), 'الميجريشن ضاف indicative_max على جدول قديم');
const q = p2.create('CL02', T, 't');
ok(q.indicative_min === 10625 && q.indicative_max === 14375, 'خطة على الجدول المرحَّل بتحفظ النطاق');

// ٧) الأعمدة القديمة ما اتلمستش
ok(cols.includes('est_price') && cols.includes('est_note') && cols.includes('share_token'), 'أعمدة est_* والـshare_token زي ما هي');

finish();
