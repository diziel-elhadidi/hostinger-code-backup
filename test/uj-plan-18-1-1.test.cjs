'use strict';
// UJ-PLAN-18.1.1 — ربط فحص تصاريح الخطة بوثائق العربية والسواق بعد الإسناد
// ٣١/١٢/٢٠٢٦ (تصليح تيست): TRIP-01 ضاف بوابة أوراق العميل على طلب الخطة (transportplans.js:425),
// فالحَمالة لازم تعمل عميل أوراقه مكتملة ومعتمدة في قاعدة التطبيق — وإلا الطلب بيترفض ٤٠٠ قبل ما التيست يبدأ.
// وكمان DATA_DIR كان مفتوح على القاعدة الافتراضية، فبقى مجلد تيست معزول.
const _path = require('node:path'), _fs = require('node:fs'), _os = require('node:os');
const _ROOT = _path.join(__dirname, '..');
const _DIR = _path.join(_os.homedir(), '.dz-test-plan18-' + process.pid);
_fs.rmSync(_DIR, { recursive: true, force: true }); _fs.mkdirSync(_DIR, { recursive: true });
process.env.DATA_DIR = _DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(_path.join(_ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(_path.join(_ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const _D = require(_path.join(_ROOT, 'db'));
try { _D.db.exec('ALTER TABLE parties ADD COLUMN client_class TEXT'); } catch (e) { }
_D.db.exec("INSERT INTO parties (code,name,type,phone,approval,status,client_class,created_at) VALUES ('CL01','عميل خطة ١٨','عميل مباشر','01000000018','معتمد','نشط','شركة','2026-12-31T00:00:00Z')");
// ملاحظة: من غير is_test — فلتر صفوف التيست شغال افتراضيًا فالصفوف المعلّمة كانت بتختفي من القراءة.
for (const _k of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) {
  _D.db.exec("INSERT INTO attachments (entity,ref_code,kind,name,stored,review,review_by,review_at) VALUES ('parties','CL01','" + _k + "','ملف','/tmp/d.pdf','معتمد','qa-ops','2026-12-31T00:00:00Z')");
}

const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();

// جداول العربية/السواق/النقلات (موجودة في النظام الحقيقي)
db.exec('CREATE TABLE IF NOT EXISTS trucks (code TEXT PRIMARY KEY, license_exp TEXT, insurance_exp TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS drivers (code TEXT PRIMARY KEY, license_exp TEXT)');
db.exec('CREATE TABLE IF NOT EXISTS operations (code TEXT PRIMARY KEY, offer TEXT, truck TEXT, driver TEXT, status TEXT)');

const a = p.create('CL01', PLAN, 'c');
ok(p.permitsOf('CL01', a.id).length === 0, 'خطة لسه ما استخدمتش → مفيش وثائق');

const r = p.order('CL01', a.id, {}, 'c');   // بيعمل طلب OF1
db.prepare('INSERT INTO trucks (code, license_exp, insurance_exp) VALUES (?,?,?)').run('TR1', '2026-12-01', '2027-06-01');
db.prepare('INSERT INTO drivers (code, license_exp) VALUES (?,?)').run('DR1', '2027-03-01');
db.prepare('INSERT INTO operations (code, offer, truck, driver, status) VALUES (?,?,?,?,?)').run('OP1', r.offer, 'TR1', 'DR1', 'تم التسليم');

const perms = p.permitsOf('CL01', a.id);
ok(perms.length === 3, 'بيقرا رخصة العربية + تأمينها + رخصة السواق', String(perms.length));
ok(perms.some(x => x.kind === 'truck_license' && x.exp === '2026-12-01'), 'تاريخ رخصة العربية من جدول trucks');
ok(perms.some(x => x.kind === 'driver_license' && x.exp === '2027-03-01'), 'تاريخ رخصة السواق من جدول drivers');

const risk = p.checkRisks('CL01', a.id, 'c');
const hit = risk.alerts.find(x => x.kind === 'تصريح' && /العربية\/السواق/.test(x.text));
ok(!!hit, 'الرخصة المنتهية عملت تنبيه تصريح');
ok(hit && /TR1/.test(hit.text), 'التنبيه بيسمّي العربية', hit && hit.text);
ok(hit && !/DR1/.test(hit.text), 'رخصة السواق السارية مش متسجلة كمانع');

// إصلاح الرخصة → مفيش تنبيه جديد
db.prepare('UPDATE trucks SET license_exp=? WHERE code=?').run('2027-12-01', 'TR1');
const risk2 = p.checkRisks('CL01', a.id, 'c');
ok(!risk2.alerts.some(x => x.kind === 'تصريح' && /العربية\/السواق/.test(x.text) && x.id !== (hit && hit.id)), 'بعد تجديد الرخصة مفيش تنبيه جديد');

// نقلة ملغاة مبتتحسبش
db.prepare('UPDATE operations SET status=? WHERE code=?').run('ملغاة', 'OP1');
ok(p.permitsOf('CL01', a.id).length === 0, 'النقلة الملغاة وثائقها مش بتتحسب');

finish();
