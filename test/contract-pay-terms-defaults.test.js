'use strict';
// ============================================================================
// test/contract-pay-terms-defaults.test.js
// CONTRACT-PAY-TERMS-DEFAULTS — أعمدة نسب السداد في الجدول بلا أي افتراضي،
// والافتراضي الوحيد في النظام هو meta.DEFAULT_SETTINGS.
//
// العيب: الجدول على برود لسه `deposit_pct DEFAULT 10 · after_load_pct DEFAULT 60 · before_unload_pct DEFAULT 30`،
// و`schemafix.js:102` بيعمل CREATE TABLE IF NOT EXISTS فما بيغيّرش جدول موجود. أي صف جديد من غير نسب
// كان بياخد ٦٠/٣٠، واللي بيحسب فعليًا (paysched → meta) بيقول ٥٠/٤٠.
// القرار (محمد ٢٧ ديسمبر): مفيش DEFAULT على الأعمدة التلاتة — NULL = امشي على الإعدادات.
//
// القياسات:
//   (أ) الفيكستشر موجود قبل الـmigration (عدّ صفوف)
//   (ب) الحالة القديمة: الأعمدة عليها DEFAULT 10/60/30 (تأكيد إن العيب كان موجود)
//   (ج) بعد الـmigration: الأعمدة التلاتة **بلا DEFAULT** في تعريف الجدول
//   (د) صف جديد من غير نسب ⇒ الأعمدة NULL (مش ١٠/٦٠/٣٠ ولا ١٠/٥٠/٤٠)
//   (هـ) صف بنسب صريحة بيفضل بنسبه · الصف القديم اتحفظ بمعرّفه وقيمه
//   (و) الحساب الفعلي (paysched.pcts) = ١٠/٥٠/٤٠ من meta
//   (ز) تغيير meta ⇒ الصف اللي NULL بيتحرك معاه، والصف الصريح مايتغيّرش
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('cpt-defaults');
const D = H.D;

const MIG = path.join(__dirname, '..', 'migrations', '20261227-contract-pay-terms-defaults.sql');
const cnt = (w) => D.db.prepare('SELECT COUNT(*) n FROM contract_pay_terms' + (w ? ' WHERE ' + w : '')).get().n;
const tableSql = () => String(D.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='contract_pay_terms'").get().sql || '');
const defaultsOf = (sql) => {
  const g = (k) => { const m = sql.match(new RegExp(k + '\\s+REAL\\s+DEFAULT\\s+(\\d+)')); return m ? +m[1] : null; };
  return { deposit: g('deposit_pct'), after_load: g('after_load_pct'), before_unload: g('before_unload_pct') };
};
const rowByCode = (c) => D.db.prepare('SELECT * FROM contract_pay_terms WHERE code=?').get(c);
const pcts = () => { const p = require.resolve('../paysched'); delete require.cache[p]; return require('../paysched').pcts(); };

// صف قديم بنسب صريحة قبل الـmigration
D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,deposit_pct,after_load_pct,before_unload_pct,active,notes,created_at) VALUES('','OLD-1','قديم',30,40,30,1,'',?)").run(D.now());
const oldId = rowByCode('OLD-1').id;
H.ok(cnt("code='OLD-1'") === 1, '(أ) فيكستشر: الصف القديم موجود', cnt("code='OLD-1'"));

const before = defaultsOf(tableSql());
H.ok(before.deposit === 10 && before.after_load === 60 && before.before_unload === 30, '(ب) الحالة القديمة: DEFAULT ١٠/٦٠/٣٠', JSON.stringify(before));

const hasMig = fs.existsSync(MIG);
console.log('migration file: ' + (hasMig ? MIG : 'غايب — الحالة القديمة'));
if (hasMig) D.db.exec(fs.readFileSync(MIG, 'utf8'));

const after = defaultsOf(tableSql());
H.ok(after.deposit === null && after.after_load === null && after.before_unload === null, '(ج) بعد الـmigration: الأعمدة التلاتة بلا DEFAULT', JSON.stringify(after) + ' · ' + tableSql().slice(0, 300));

D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,active,created_at) VALUES('','NEW-1','جديد',1,?)").run(D.now());
const nw = rowByCode('NEW-1');
H.ok(!!nw && nw.deposit_pct === null && nw.after_load_pct === null && nw.before_unload_pct === null, '(د) صف جديد من غير نسب ⇒ NULL', nw && JSON.stringify({ d: nw.deposit_pct, a: nw.after_load_pct, b: nw.before_unload_pct }));

D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,deposit_pct,after_load_pct,before_unload_pct,active,created_at) VALUES('','EXP-1','صريح',20,50,30,1,?)").run(D.now());
const ex = rowByCode('EXP-1');
H.ok(!!ex && +ex.deposit_pct === 20 && +ex.after_load_pct === 50 && +ex.before_unload_pct === 30, '(هـ) صف بنسب صريحة بيفضل بنسبه', ex && JSON.stringify({ d: ex.deposit_pct, a: ex.after_load_pct, b: ex.before_unload_pct }));

const oldRow = rowByCode('OLD-1');
H.ok(!!oldRow && oldRow.id === oldId && +oldRow.deposit_pct === 30 && +oldRow.after_load_pct === 40 && +oldRow.before_unload_pct === 30, '(هـ) الصف القديم اتحفظ بمعرّفه وقيمه', oldRow && JSON.stringify({ id: oldRow.id, was: oldId, d: oldRow.deposit_pct, a: oldRow.after_load_pct, b: oldRow.before_unload_pct }));
H.ok(cnt() === 3, '(هـ) عدد الصفوف بعد الـmigration = ٣', cnt());

const p1 = pcts();
H.ok(p1[0] === 10 && p1[1] === 50 && p1[2] === 40, '(و) الحساب الفعلي = ١٠/٥٠/٤٠ من meta', JSON.stringify(p1));

// (ز) المصدر الوحيد وقت التشغيل هو الإعدادات (settings)، وmeta هي بذرة الافتراضي.
// تغيير الإعداد ⇒ الحساب بيتحرك، والصف NULL يفضل NULL، والصف الصريح مايتغيّرش.
// (ملاحظة مقاسة: تعديل meta.DEFAULT_SETTINGS في الذاكرة مش بيحرّك الحساب لو الإعدادات مليانة —
//  D.getSettings بيدمج الافتراضي وقت الإنشاء. فالتغيير الحقيقي بيمر من الإعدادات.)
D.setSetting('pay_sched_deposit', 25); D.setSetting('pay_sched_after_load', 50); D.setSetting('pay_sched_before_unload', 25);
const p2 = pcts();
H.ok(p2[0] === 25 && p2[1] === 50 && p2[2] === 25, '(ز) تغيير الإعداد ⇒ الحساب بيتحرك معاه', JSON.stringify(p2));
const nw2 = rowByCode('NEW-1'), ex2 = rowByCode('EXP-1');
H.ok(nw2.deposit_pct === null && +ex2.deposit_pct === 20, '(ز) الصف NULL فضل NULL والصف الصريح مااتغيّرش', JSON.stringify({ nullRow: nw2.deposit_pct, explicit: ex2.deposit_pct }));

// (ح)+(ط) سلوك الراوت الحقيقي: حفظ صحيح ⇒ pcts يتحرك · قيمة غلط ⇒ ٤٠٠ ومفيش حفظ
(async () => {
  const uid = H.user('u_own_cpt', 'admin', { is_owner: 1 });
  D.db.prepare("INSERT INTO owner_accounts(username) VALUES('u_own_cpt')").run();
  const cookie = H.sess(uid);
  const r1 = await H.call('PUT', '/api/settings', { cookie, body: { pay_sched: { deposit: 25, after_load: 50, before_unload: 25 } } });
  H.ok(r1.status === 200, '(ح) حفظ ٢٥/٥٠/٢٥ من الراوت بيرد ٢٠٠', r1.status + ' · ' + String(r1.body).slice(0, 160));
  const p3 = pcts();
  H.ok(p3[0] === 25 && p3[1] === 50 && p3[2] === 25, '(ح) الحساب بقى ٢٥/٥٠/٢٥', JSON.stringify(p3));
  const r2 = await H.call('PUT', '/api/settings', { cookie, body: { pay_sched: { deposit: 'عشرة', after_load: 50, before_unload: 40 } } });
  H.ok(r2.status === 400, '(ط) قيمة غلط ⇒ ٤٠٠ مش ٢٠٠', r2.status + ' · ' + String(r2.body).slice(0, 160));
  const p4 = pcts();
  H.ok(p4[0] === 25 && p4[1] === 50 && p4[2] === 25, '(ط) القيمة الغلط ماغيّرتش المحفوظ', JSON.stringify(p4));
  H.done();
})();
