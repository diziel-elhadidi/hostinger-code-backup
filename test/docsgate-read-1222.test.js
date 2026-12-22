'use strict';
// test/docsgate-read-1222.test.js — 2026-12-22 (أمر main): بوابة المستندات بتقرا المرفق وحالة اعتماده، مش عمود متزامن.
//   الخمس فحوص في licgate.docsIssues: رخصة العربية · تأمين العربية · صورة وش السواق · السجل التجاري · تأمين السواق.
//   لكل فحص حالتين على الأقل: واحدة لازم تترفض وواحدة لازم تعدي، + حالة «مرفوع وغير معتمد = مش موجود» لكل فحص
//   بيمسك مرفق (عشان الثغرة ما ترجعش)، + حالة «العمود لوحده مش دليل» لصورة الوش.
//   التيست ده بيفشل على الكود اللي قبل الإصلاح (782c1593): كان بيقرا face_ref_doc/face_ref_approved وبس،
//   وكان بيعدّي مرفق العربية من غير ما يبص على review.
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, review TEXT)');
db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, insurance_doc_id INTEGER)');
db.exec('CREATE TABLE drivers (code TEXT PRIMARY KEY, face_ref_doc TEXT, face_ref_approved TEXT)');
db.exec('CREATE TABLE truck_doc_status (truck TEXT, kind TEXT, state TEXT, doc_id INTEGER)');
db.exec('CREATE TABLE truck_licences (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, status TEXT, version INTEGER)');
db.exec('CREATE TABLE documents (code TEXT PRIMARY KEY)');

const settings = { docs_gate_enforce: true };
const dbPath = require.resolve('../db');
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: {
    db, noTest: () => '', getSettings: () => settings,
    now: () => new Date().toISOString(), audit: () => {},
  },
};
const LG = require('../licgate');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m); } };
const fields = (t, d) => (LG.docsIssues(t || null, d || null) || []).map((i) => i.field);
const has = (t, d, f) => fields(t, d).indexOf(f) >= 0;
const wipe = () => { for (const tb of ['attachments', 'trucks', 'drivers', 'truck_doc_status', 'truck_licences', 'documents']) db.exec('DELETE FROM ' + tb); };
const att = (entity, code, kind, review) => db.prepare('INSERT INTO attachments(entity,ref_code,kind,review) VALUES(?,?,?,?)').run(entity, code, kind, review == null ? null : review);
const truck = (code, insDoc) => db.prepare('INSERT INTO trucks(code,insurance_doc_id) VALUES(?,?)').run(code, insDoc == null ? null : insDoc);
const driver = (code, doc, appr) => db.prepare('INSERT INTO drivers(code,face_ref_doc,face_ref_approved) VALUES(?,?,?)').run(code, doc == null ? null : doc, appr == null ? null : appr);

// ===== ٠) البوابة مقفولة = مفيش أي فحص، حتى لو كل المستندات ناقصة =====
wipe();
settings.docs_gate_enforce = false;
truck('TR-OFF', null); driver('DR-OFF', null, null);
ok(fields('TR-OFF', 'DR-OFF').length === 0, 'البوابة مقفولة (docs_gate_enforce=false) = صفر منع، النقلة بتعدي');
settings.docs_gate_enforce = true;

// ===== ١) رخصة العربية — مرفق معتمد على العربية =====
wipe();
truck('TR-L', null);
ok(has('TR-L', null, 'doc_license'), 'رخصة عربية: مفيش مرفق خالص = مرفوضة (doc_license)');
att('trucks', 'TR-L', 'رخصة عربية', '');
ok(has('TR-L', null, 'doc_license'), 'رخصة عربية: مرفق مرفوع وحالته فاضية (مش معتمد) = مرفوضة — الثغرة مقفولة');
att('trucks', 'TR-L', 'رخصة عربية', 'مرفوض');
ok(has('TR-L', null, 'doc_license'), 'رخصة عربية: مرفق مرفوض = مرفوضة');
db.prepare("UPDATE attachments SET review='معتمد' WHERE entity='trucks' AND ref_code='TR-L'").run();
ok(!has('TR-L', null, 'doc_license'), 'رخصة عربية: مرفق معتمد = بتعدي');
wipe();
truck('TR-L2', null);
att('trucks', 'TR-L2', 'رخصة عربية — وش', 'معتمد');
ok(!has('TR-L2', null, 'doc_license'), 'رخصة عربية: اعتماد «رخصة عربية — وش» من ملف العربية = بتعدي كمان');
wipe();
truck('TR-L3', null);
db.prepare("INSERT INTO truck_licences(truck,status,version) VALUES('TR-L3','approved',1)").run();
ok(!has('TR-L3', null, 'doc_license'), 'رخصة عربية: رخصة معتمدة من شاشة الرخصة (truck_licences) = بتعدي');

// ===== ٢) تأمين العربية — مرفق معتمد أو الوثيقة المربوطة معتمدة =====
wipe();
truck('TR-I', null);
ok(has('TR-I', null, 'doc_insurance'), 'تأمين العربية: مفيش مرفق = مرفوض');
att('trucks', 'TR-I', 'التأمين', '');
ok(has('TR-I', null, 'doc_insurance'), 'تأمين العربية: مرفق غير معتمد = مرفوض — الثغرة مقفولة');
db.prepare("UPDATE attachments SET review='معتمد' WHERE entity='trucks' AND ref_code='TR-I'").run();
ok(!has('TR-I', null, 'doc_insurance'), 'تأمين العربية: مرفق معتمد = بتعدي');
wipe();
truck('TR-I2', null);
att('trucks', 'TR-I2', 'التأمين', 'مرفوض');
const badId = db.prepare("SELECT id FROM attachments WHERE ref_code='TR-I2'").get().id;
db.prepare("UPDATE trucks SET insurance_doc_id=? WHERE code='TR-I2'").run(badId);
ok(has('TR-I2', null, 'doc_insurance'), 'تأمين العربية: الوثيقة المربوطة (insurance_doc_id) مرفوضة = مرفوض');
db.prepare("UPDATE attachments SET review='معتمد' WHERE id=?").run(badId);
ok(!has('TR-I2', null, 'doc_insurance'), 'تأمين العربية: الوثيقة المربوطة معتمدة = بتعدي');
wipe();
truck('TR-I3', null);
att('trucks', 'TR-I3', 'التأمين', 'معتمد');
db.prepare("INSERT INTO truck_doc_status(truck,kind,state,doc_id) VALUES('TR-I3','التأمين','approved',(SELECT id FROM attachments WHERE ref_code='TR-I3'))").run();
db.prepare("UPDATE attachments SET review='' WHERE ref_code='TR-I3'").run();
ok(!has('TR-I3', null, 'doc_insurance'), 'تأمين العربية: اعتماد ملف العربية (truck_doc_status) مربوط بمرفق موجود = بتعدي');

// ===== ٣) صورة وش السواق — المرفق المعتمد هو المصدر، العمود مش دليل =====
wipe();
driver('DR-F1', null, null);
att('drivers', 'DR-F1', 'صورة وجه', 'معتمد');
ok(!has(null, 'DR-F1', 'doc_face'), 'صورة الوش: مرفق معتمد من غير أي عمود مسجّل = بتعدي (ده بالظبط الـ٩٠ سواق)');
wipe();
driver('DR-F2', 'DOC-01841', 'حساب الاعتماد — Instinct — 2026-12-21');
ok(has(null, 'DR-F2', 'doc_face'), 'صورة الوش: العمود مسجّل ومفيش مرفق وراه = مرفوض (العمود لوحده مش دليل)');
wipe();
driver('DR-F3', null, null);
att('drivers', 'DR-F3', 'صورة وجه', '');
ok(has(null, 'DR-F3', 'doc_face'), 'صورة الوش: مرفق مرفوع وغير معتمد = مرفوض');
db.prepare("UPDATE attachments SET review='معتمد' WHERE ref_code='DR-F3'").run();
ok(!has(null, 'DR-F3', 'doc_face'), 'صورة الوش: نفس المرفق بعد الاعتماد = بتعدي');
wipe();
driver('DR-F4', null, null);
att('drivers', 'DR-F4', 'وش', 'معتمد');
ok(!has(null, 'DR-F4', 'doc_face'), 'صورة الوش: النوع «وش» المعتمد بيتقري زي «صورة وجه»');

// ===== ٣-ب) صورة الوش من مستودع المستندات (مسار شاشة اعتماد الصور): المرجع لازم يتحل لصف موجود =====
wipe();
driver('DR-D1', 'DOC-01841', 'حساب الاعتماد — Instinct — 2026-12-21');
ok(has(null, 'DR-D1', 'doc_face'), 'صورة الوش: رقم مستند مش موجود في مستودع المستندات = مرفوض');
db.prepare("INSERT INTO documents(code) VALUES('DOC-01841')").run();
ok(!has(null, 'DR-D1', 'doc_face'), 'صورة الوش: رقم مستند موجود في المستودع + اعتماد مسجّل = بتعدي');
db.prepare("UPDATE drivers SET face_ref_approved='' WHERE code='DR-D1'").run();
ok(has(null, 'DR-D1', 'doc_face'), 'صورة الوش: المستند موجود من غير اعتماد مسجّل = مرفوض');

// ===== ٣-ج) تطبيع نوع المستند: «التأمين» = «تأمين» =====
wipe();
driver('DR-N1', null, null);
att('drivers', 'DR-N1', 'التأمين', 'معتمد');
ok(!has(null, 'DR-N1', 'doc_insurance'), 'تأمين السواق: النوع «التأمين» بيتقري زي «تأمين»');
wipe();
truck('TR-N1', null);
att('trucks', 'TR-N1', 'تأمين', 'معتمد');
ok(!has('TR-N1', null, 'doc_insurance'), 'تأمين العربية: النوع «تأمين» بيتقري زي «التأمين»');

// ===== ٤) السجل التجاري / البطاقة — مرفق معتمد =====
wipe();
driver('DR-R', null, null);
ok(has(null, 'DR-R', 'doc_registry'), 'السجل التجاري: مفيش مرفق = مرفوض');
att('drivers', 'DR-R', 'بطاقة / سجل تجاري', '');
ok(has(null, 'DR-R', 'doc_registry'), 'السجل التجاري: مرفق غير معتمد = مرفوض');
db.prepare("UPDATE attachments SET review='معتمد' WHERE ref_code='DR-R'").run();
ok(!has(null, 'DR-R', 'doc_registry'), 'السجل التجاري: مرفق معتمد = بتعدي');

// ===== ٥) تأمين السواق — مرفق معتمد =====
wipe();
driver('DR-I', null, null);
ok(has(null, 'DR-I', 'doc_insurance'), 'تأمين السواق: مفيش مرفق = مرفوض');
att('drivers', 'DR-I', 'تأمين', '');
ok(has(null, 'DR-I', 'doc_insurance'), 'تأمين السواق: مرفق غير معتمد = مرفوض');
db.prepare("UPDATE attachments SET review='معتمد' WHERE ref_code='DR-I'").run();
ok(!has(null, 'DR-I', 'doc_insurance'), 'تأمين السواق: مرفق معتمد = بتعدي');

// ===== ٦) كله معتمد = صفر منع، وسواق/عربية مش موجودين = مرفوضين =====
wipe();
truck('TR-OK', null); driver('DR-OK', null, null);
att('trucks', 'TR-OK', 'رخصة عربية', 'معتمد');
att('trucks', 'TR-OK', 'التأمين', 'معتمد');
att('drivers', 'DR-OK', 'صورة وجه', 'معتمد');
att('drivers', 'DR-OK', 'بطاقة / سجل تجاري', 'معتمد');
att('drivers', 'DR-OK', 'تأمين', 'معتمد');
ok(fields('TR-OK', 'DR-OK').length === 0, 'الخمس مستندات معتمدة = صفر منع');
ok(has('TR-NOWHERE', null, 'doc_license') && has('TR-NOWHERE', null, 'doc_insurance'), 'عربية مش موجودة = مرفوضة');
ok(has(null, 'DR-NOWHERE', 'doc_face'), 'سواق مش موجود = مرفوض');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
