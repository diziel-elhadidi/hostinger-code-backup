'use strict';
// ============================================================================
// test/contract-pay-terms-defaults.test.js
// CONTRACT-PAY-TERMS-DEFAULTS — افتراضي نسب السداد في الجدول لازم يساوي اللي بيحسب فعليًا.
//
// العيب: `schemafix.js:102` بيعمل CREATE TABLE IF NOT EXISTS، فالجدول الموجود على برود
// فضل بالافتراضي القديم ١٠/٦٠/٣٠، وأي صف جديد من غير نسب صريحة بياخد ٦٠/٣٠
// بينما paysched/meta بيحسبوا ١٠/٥٠/٤٠.
//
// التيست بيطبّق الـmigration الحقيقي (ملف migrations/20261227-contract-pay-terms-defaults.sql)
// على قاعدة فيها صف قديم بنسب صريحة، وبعدين يقيس:
//   (أ) الفيكستشر موجود قبل الـmigration (عدّ صفوف)
//   (ب) الافتراضي قبل الـmigration = ١٠/٦٠/٣٠ (تأكيد إن العيب كان موجود)
//   (ج) صف جديد من غير نسب بعد الـmigration = ١٠/٥٠/٤٠
//   (د) صف بنسب صريحة بيفضل بنسبه
//   (هـ) الصف القديم اتحفظ بمعرّفه وقيمه
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('cpt-defaults');
const D = H.D;

const MIG = path.join(__dirname, '..', 'migrations', '20261227-contract-pay-terms-defaults.sql');
const cnt = (w) => D.db.prepare('SELECT COUNT(*) n FROM contract_pay_terms' + (w ? ' WHERE ' + w : '')).get().n;
const defaults = () => {
  const sql = String(D.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='contract_pay_terms'").get().sql || '');
  const g = (k) => { const m = sql.match(new RegExp(k + '\\s+REAL\\s+DEFAULT\\s+(\\d+)')); return m ? +m[1] : null; };
  return { deposit: g('deposit_pct'), after_load: g('after_load_pct'), before_unload: g('before_unload_pct') };
};
const rowByCode = (c) => D.db.prepare('SELECT * FROM contract_pay_terms WHERE code=?').get(c);

// صف قديم بنسب صريحة قبل الـmigration
D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,deposit_pct,after_load_pct,before_unload_pct,active,notes,created_at) VALUES('','OLD-1','قديم',30,40,30,1,'',?)").run(D.now());
const oldId = rowByCode('OLD-1').id;
H.ok(cnt("code='OLD-1'") === 1, '(أ) فيكستشر: الصف القديم موجود', cnt("code='OLD-1'"));

const before = defaults();
H.ok(before.deposit === 10 && before.after_load === 60 && before.before_unload === 30, '(ب) الافتراضي قبل الـmigration = ١٠/٦٠/٣٠', JSON.stringify(before));

// الـmigration بيتطبق لو موجود. التيست بيفشل على الأب لأن الافتراضي وقتها بيفضل ٦٠/٣٠ —
// مش لأن الملف ناقص. (حالة الملف بتتطبع للمعلومة بس، مش شرط نجاح.)
const hasMig = fs.existsSync(MIG);
console.log('migration file: ' + (hasMig ? MIG : 'غايب — الحالة القديمة'));
if (hasMig) D.db.exec(fs.readFileSync(MIG, 'utf8'));

const after = defaults();
H.ok(after.deposit === 10 && after.after_load === 50 && after.before_unload === 40, '(ج) الافتراضي بعد الـmigration = ١٠/٥٠/٤٠', JSON.stringify(after));

// صف جديد من غير نسب صريحة
D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,active,created_at) VALUES('','NEW-1','جديد',1,?)").run(D.now());
const nw = rowByCode('NEW-1');
H.ok(!!nw && +nw.deposit_pct === 10 && +nw.after_load_pct === 50 && +nw.before_unload_pct === 40, '(ج) صف جديد من غير نسب = ١٠/٥٠/٤٠', nw && JSON.stringify({ d: nw.deposit_pct, a: nw.after_load_pct, b: nw.before_unload_pct }));

// صف بنسب صريحة بيفضل بنسبه
D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,deposit_pct,after_load_pct,before_unload_pct,active,created_at) VALUES('','EXP-1','صريح',20,50,30,1,?)").run(D.now());
const ex = rowByCode('EXP-1');
H.ok(!!ex && +ex.deposit_pct === 20 && +ex.after_load_pct === 50 && +ex.before_unload_pct === 30, '(د) صف بنسب صريحة بيفضل بنسبه', ex && JSON.stringify({ d: ex.deposit_pct, a: ex.after_load_pct, b: ex.before_unload_pct }));

// الصف القديم اتحفظ
const oldRow = rowByCode('OLD-1');
H.ok(!!oldRow && oldRow.id === oldId && +oldRow.deposit_pct === 30 && +oldRow.after_load_pct === 40 && +oldRow.before_unload_pct === 30, '(هـ) الصف القديم اتحفظ بمعرّفه وقيمه', oldRow && JSON.stringify({ id: oldRow.id, was: oldId, d: oldRow.deposit_pct, a: oldRow.after_load_pct, b: oldRow.before_unload_pct }));
H.ok(cnt() === 3, '(هـ) عدد الصفوف بعد الـmigration = ٣ (مفيش صف ضاع أو اتكرر)', cnt());

H.done();
